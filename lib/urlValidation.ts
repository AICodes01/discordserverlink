/**
 * URL Validation & Protocol Sanitization Utilities
 * Prevents javascript:/data: Stored XSS and Open Redirect vulnerabilities.
 */

export function normalizeSafeHttpUrl(
  rawUrl: string | null | undefined,
  allowHttp = false
): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const allowedProtocols = allowHttp ? ["https:", "http:"] : ["https:"];
    if (!allowedProtocols.includes(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeDiscordInviteUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let candidate = rawUrl.trim();
  if (!candidate) return null;

  // Support bare discord.gg/code or discord.com/invite/code
  if (/^(www\.)?(discord\.gg|discord\.com\/invite)\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return null;

    const host = parsed.hostname.toLowerCase();
    if (host === "discord.gg" || host === "www.discord.gg") {
      if (!/^\/[A-Za-z0-9-_]{2,64}\/?$/.test(parsed.pathname)) {
        return null;
      }
      const code = parsed.pathname.replace(/^\/|\/$/g, "");
      return `https://discord.gg/${code}`;
    }

    if (
      host === "discord.com" ||
      host === "www.discord.com" ||
      host === "discordapp.com"
    ) {
      if (!/^\/invite\/[A-Za-z0-9-_]{2,64}\/?$/.test(parsed.pathname)) {
        return null;
      }
      const code = parsed.pathname.replace(/^\/invite\/|\/$/g, "");
      return `https://discord.com/invite/${code}`;
    }

    return null;
  } catch {
    return null;
  }
}

export function isValidDiscordWebhookUrl(
  rawUrl: string | null | undefined
): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host !== "discord.com" &&
      host !== "canary.discord.com" &&
      host !== "ptb.discord.com"
    ) {
      return false;
    }
    if (parsed.pathname.includes("..")) return false;
    return /^\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_-]{20,}$/.test(
      parsed.pathname
    );
  } catch {
    return false;
  }
}

export function safeHref(
  rawUrl: string | null | undefined,
  fallback = "#"
): string {
  return normalizeSafeHttpUrl(rawUrl, true) || fallback;
}
