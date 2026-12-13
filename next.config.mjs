/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    outputFileTracingIncludes: {
      "/**": ["./prisma/servers-31k.json.gz"],
    },
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "assets.discord.com",
      },
      {
        protocol: "https",
        hostname: "api.dicebear.com",
      },
      {
        protocol: "https",
        hostname: "discordserverlink.com",
      },
      {
        protocol: "https",
        hostname: "cdn3.emoji.gg",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/tools/pfp-viewer",
        destination: "/tools/discord-pfp-viewer",
        permanent: true,
      },
      {
        source: "/tools/discord-pfp",
        destination: "/tools/discord-pfp-viewer",
        permanent: true,
      },
      {
        source: "/best-anime-discord-server-links",
        destination: "/blog/best-anime-discord-server-links",
        permanent: true,
      },
      {
        source: "/youtube-discord-server-links",
        destination: "/blog/youtube-discord-server-links",
        permanent: true,
      },
      {
        source: "/basketball-zero-discord-server-link",
        destination: "/blog/basketball-zero-discord-server-link",
        permanent: true,
      },
      {
        source: "/fortnite-discord-server-link",
        destination: "/blog/fortnite-discord-server-link",
        permanent: true,
      },
      {
        source: "/nepal-discord-server-link",
        destination: "/blog/nepal-discord-server-link",
        permanent: true,
      },
      {
        source: "/best-discord-bots-list",
        destination: "/blog/best-discord-bots-list",
        permanent: true,
      },
      {
        source: "/ai-discord-server-links",
        destination: "/blog/ai-discord-server-links",
        permanent: true,
      },
      {
        source: "/ask2dm-discord-servers",
        destination: "/blog/ask2dm-discord-servers",
        permanent: true,
      },
      {
        source: "/jujutsu-infinite-discord-server-link",
        destination: "/blog/jujutsu-infinite-discord-server-link",
        permanent: true,
      },
      {
        source: "/discord-invite-checker-downloader",
        destination: "/blog/discord-invite-checker-downloader",
        permanent: true,
      },
      {
        source: "/discord-pfp-viewer-grabber-profile-picture",
        destination: "/blog/discord-pfp-viewer-grabber-profile-picture",
        permanent: true,
      },
      {
        source: "/best-advertising-discord-servers",
        destination: "/blog/best-advertising-discord-servers",
        permanent: true,
      },
      {
        source: "/call-of-duty-discord-server",
        destination: "/blog/call-of-duty-discord-server",
        permanent: true,
      },
      {
        source: "/among-us-discord-server",
        destination: "/blog/among-us-discord-server",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com https://adservice.google.com https://partner.googleadservices.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "img-src 'self' data: blob: https:",
              "font-src 'self' data: https://fonts.gstatic.com",
              "connect-src 'self' https://challenges.cloudflare.com https://pagead2.googlesyndication.com https://www.google-analytics.com https://analytics.google.com https://discord.com https://japi.rest",
              "frame-src 'self' https://challenges.cloudflare.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com https://www.youtube.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
