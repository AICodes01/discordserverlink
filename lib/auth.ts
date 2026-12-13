import { NextAuthOptions } from "next-auth";
import DiscordProvider from "next-auth/providers/discord";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { custom } from "openid-client";
import { verifyTurnstileToken } from "@/lib/turnstile";
import {
  clearLoginAttempts,
  getClientIpFromHeaders,
  getLoginAttemptStatus,
  recordFailedLoginAttempt,
} from "@/lib/rateLimit";

// Increase openid-client timeout from default 3500ms to 20000ms (20s)
// to prevent "outgoing request timed out after 3500ms" OAuthCallback errors on high-latency connections
custom.setHttpOptionsDefaults({
  timeout: 20000,
});

const discordClientId = process.env.DISCORD_CLIENT_ID?.trim() || "";
const discordClientSecret = process.env.DISCORD_CLIENT_SECRET?.trim() || "";
const hasDiscordConfig = Boolean(
  discordClientId &&
    discordClientSecret &&
    discordClientId !== "YOUR_DISCORD_CLIENT_ID"
);

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
const hasGoogleConfig = Boolean(
  googleClientId &&
    googleClientSecret &&
    googleClientId !== "YOUR_GOOGLE_CLIENT_ID"
);

function getConfiguredAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    ...(hasDiscordConfig
      ? [
          DiscordProvider({
            clientId: discordClientId,
            clientSecret: discordClientSecret,
            authorization: {
              params: {
                scope: "identify email guilds",
              },
            },
            httpOptions: {
              timeout: 20000,
            },
          }),
        ]
      : []),
    ...(hasGoogleConfig
      ? [
          GoogleProvider({
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            authorization: {
              params: {
                prompt: "consent",
                access_type: "offline",
                response_type: "code",
              },
            },
            httpOptions: {
              timeout: 20000,
            },
          }),
        ]
      : []),
    CredentialsProvider({
      id: "credentials",
      name: "Admin Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        turnstileToken: { label: "Verification", type: "text" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Invalid email or password");
        }

        const email = credentials.email.toLowerCase().trim();
        const inputPassword = credentials.password;
        const ip = getClientIpFromHeaders(req?.headers);

        // Enforce strict 2-attempt limit BEFORE verifying credentials
        const attemptStatus = getLoginAttemptStatus(ip, email);
        if (attemptStatus.blocked) {
          throw new Error(
            `Too many failed login attempts (limit: 2). Login locked for ${attemptStatus.retryAfterMinutes} minute(s).`
          );
        }

        // Verify Cloudflare Turnstile bot challenge
        const turnstileCheck = await verifyTurnstileToken(
          credentials.turnstileToken,
          ip !== "unknown" ? ip : undefined
        );
        if (!turnstileCheck.success) {
          throw new Error(
            "Cloudflare verification failed. Please complete the security check."
          );
        }

        const user = await prisma.user.findUnique({
          where: { email },
        });

        const adminEmails = getConfiguredAdminEmails();
        const isAllowedRole =
          user?.role === "ADMIN" ||
          user?.role === "MODERATOR" ||
          adminEmails.includes(email);

        if (!user || !user.password || user.banned || !isAllowedRole) {
          const recorded = recordFailedLoginAttempt(ip, email);
          await prisma.auditLog
            .create({
              data: {
                action: "ADMIN_LOGIN_FAILED",
                targetType: "Auth",
                targetId: email,
                ipAddress: ip,
                details: JSON.stringify({
                  reason: user?.banned ? "banned" : "invalid_user_or_role",
                  blocked: recorded.blocked,
                }),
              },
            })
            .catch(() => {});

          if (recorded.blocked) {
            throw new Error(
              "Invalid credentials. Maximum 2 login attempts reached. Login locked for 15 minutes."
            );
          }
          throw new Error(
            `Invalid email or password. ${recorded.remainingAttempts} attempt remaining before lockout.`
          );
        }

        const isPasswordValid = await bcrypt.compare(
          inputPassword,
          user.password
        );

        if (!isPasswordValid) {
          const recorded = recordFailedLoginAttempt(ip, email);
          await prisma.auditLog
            .create({
              data: {
                userId: user.id,
                action: "ADMIN_LOGIN_FAILED",
                targetType: "Auth",
                targetId: email,
                ipAddress: ip,
                details: JSON.stringify({
                  reason: "wrong_password",
                  blocked: recorded.blocked,
                }),
              },
            })
            .catch(() => {});

          if (recorded.blocked) {
            throw new Error(
              "Invalid credentials. Maximum 2 login attempts reached. Login locked for 15 minutes."
            );
          }
          throw new Error(
            `Invalid email or password. ${recorded.remainingAttempts} attempt remaining before lockout.`
          );
        }

        // Success: reset failed attempt counters
        clearLoginAttempts(ip, email);

        const resolvedRole = adminEmails.includes(email) ? "ADMIN" : user.role;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: resolvedRole,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      try {
        const adminEmails = getConfiguredAdminEmails();

        if (account?.provider === "discord" && profile) {
          const discordProfile = profile as any;
          const discordId = discordProfile.id;
          const email = (
            discordProfile.email || `${discordId}@discord.user`
          )
            .toLowerCase()
            .trim();
          const format = discordProfile.avatar?.startsWith("a_")
            ? "gif"
            : "png";
          const avatar = discordProfile.avatar
            ? `https://cdn.discordapp.com/avatars/${discordId}/${discordProfile.avatar}.${format}`
            : null;

          const accessToken = account.access_token || null;

          const existing = await prisma.user.findFirst({
            where: {
              OR: [{ discordId }, { email }],
            },
          });

          if (existing?.banned) {
            return false;
          }

          let dbUser;
          if (!existing) {
            dbUser = await prisma.user.create({
              data: {
                discordId,
                email,
                name: discordProfile.global_name || discordProfile.username,
                username: discordProfile.username,
                discriminator: discordProfile.discriminator || "0",
                image: avatar,
                role: adminEmails.includes(email) ? "ADMIN" : "USER",
                discordAccessToken: accessToken,
              },
            });
          } else {
            dbUser = await prisma.user.update({
              where: { id: existing.id },
              data: {
                discordId,
                image: avatar || existing.image,
                name:
                  discordProfile.global_name ||
                  discordProfile.username ||
                  existing.name,
                discordAccessToken: accessToken || existing.discordAccessToken,
              },
            });
          }

          user.id = dbUser.id;
          (user as any).role = dbUser.role;
          (user as any).discordId = dbUser.discordId;
        } else if (account?.provider === "google" && profile) {
          const googleProfile = profile as any;
          const email = (googleProfile.email || user.email || "")
            .toLowerCase()
            .trim();
          const avatar = googleProfile.picture || user.image || null;

          const existing = await prisma.user.findUnique({
            where: { email },
          });

          if (existing?.banned) {
            return false;
          }

          let dbUser;
          if (!existing) {
            dbUser = await prisma.user.create({
              data: {
                email,
                name: googleProfile.name || user.name || "Google User",
                image: avatar,
                role: adminEmails.includes(email) ? "ADMIN" : "USER",
              },
            });
          } else {
            dbUser = await prisma.user.update({
              where: { id: existing.id },
              data: {
                image: existing.image || avatar,
                name: existing.name || googleProfile.name || user.name,
              },
            });
          }

          user.id = dbUser.id;
          (user as any).role = dbUser.role;
          (user as any).discordId = dbUser.discordId;
        }
      } catch (authError) {
        console.error("Sign-in error:", authError);
        return false;
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (account?.access_token && account?.provider === "discord") {
        token.accessToken = account.access_token;
      }
      if (user) {
        token.id = user.id;
        token.role = (user as any).role || "USER";
        token.discordId = (user as any).discordId || null;
      }

      const emailLower = (token.email || "").toLowerCase().trim();
      const adminEmails = getConfiguredAdminEmails();

      if (token.id || token.email) {
        try {
          const dbUser = await prisma.user.findFirst({
            where: {
              OR: [
                ...(token.id ? [{ id: token.id as string }] : []),
                ...(token.email ? [{ email: token.email as string }] : []),
              ],
            },
            select: {
              id: true,
              role: true,
              banned: true,
              discordId: true,
              discordAccessToken: true,
            },
          });

          if (dbUser) {
            token.id = dbUser.id;
            token.role = adminEmails.includes(emailLower)
              ? "ADMIN"
              : dbUser.role;
            token.banned = dbUser.banned;
            token.discordId = dbUser.discordId;
            token.hasDiscord = Boolean(
              dbUser.discordId || dbUser.discordAccessToken
            );
            if (dbUser.discordAccessToken && !token.accessToken) {
              token.accessToken = dbUser.discordAccessToken;
            }
          }
        } catch (dbErr) {
          console.warn("JWT callback database sync warning:", dbErr);
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id as string;
        (session.user as any).role = token.banned ? "BANNED" : (token.role as string);
        (session.user as any).banned = Boolean(token.banned);
        (session.user as any).accessToken = token.accessToken as string;
        (session.user as any).discordId = token.discordId as string | null;
        (session.user as any).hasDiscord = Boolean(
          token.hasDiscord || token.discordId || token.accessToken
        );
      }
      return session;
    },
  },
};
