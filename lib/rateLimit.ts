/**
 * In-memory Rate Limiter & Brute-Force Login Lockout Utility
 * Stored on globalThis so state persists across Next.js route invocations within the Node server.
 */

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as unknown as {
  __rateLimitStore?: Map<string, RateLimitEntry>;
};

const store =
  globalForRateLimit.__rateLimitStore ?? new Map<string, RateLimitEntry>();
globalForRateLimit.__rateLimitStore = store;

function cleanupExpired() {
  if (store.size > 5000) {
    const now = Date.now();
    for (const [key, entry] of Array.from(store.entries())) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  cleanupExpired();
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  store.set(key, existing);

  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

// Strict Admin Login Try Limit: Maximum 2 failed tries before temporary lockout
export const MAX_ADMIN_LOGIN_ATTEMPTS = 2;
const ADMIN_LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export function getLoginAttemptStatus(
  ip: string,
  email: string
): { blocked: boolean; remainingAttempts: number; retryAfterMinutes: number } {
  cleanupExpired();
  const now = Date.now();
  const ipKey = `admin_login:ip:${ip}`;
  const emailKey = `admin_login:email:${email.toLowerCase().trim()}`;

  const ipEntry = store.get(ipKey);
  const emailEntry = store.get(emailKey);

  const ipCount = ipEntry && ipEntry.resetAt > now ? ipEntry.count : 0;
  const emailCount = emailEntry && emailEntry.resetAt > now ? emailEntry.count : 0;

  const maxCount = Math.max(ipCount, emailCount);
  if (maxCount >= MAX_ADMIN_LOGIN_ATTEMPTS) {
    const longestReset = Math.max(
      ipEntry && ipEntry.resetAt > now ? ipEntry.resetAt : 0,
      emailEntry && emailEntry.resetAt > now ? emailEntry.resetAt : 0
    );
    const retryAfterMinutes = Math.max(1, Math.ceil((longestReset - now) / 60000));
    return {
      blocked: true,
      remainingAttempts: 0,
      retryAfterMinutes,
    };
  }

  return {
    blocked: false,
    remainingAttempts: MAX_ADMIN_LOGIN_ATTEMPTS - maxCount,
    retryAfterMinutes: 0,
  };
}

export function recordFailedLoginAttempt(
  ip: string,
  email: string
): { blocked: boolean; remainingAttempts: number } {
  const now = Date.now();
  const ipKey = `admin_login:ip:${ip}`;
  const emailKey = `admin_login:email:${email.toLowerCase().trim()}`;

  let maxCount = 0;
  for (const key of [ipKey, emailKey]) {
    const existing = store.get(key);
    const nextCount =
      existing && existing.resetAt > now ? existing.count + 1 : 1;
    store.set(key, {
      count: nextCount,
      resetAt: now + ADMIN_LOCKOUT_WINDOW_MS,
    });
    if (nextCount > maxCount) maxCount = nextCount;
  }

  return {
    blocked: maxCount >= MAX_ADMIN_LOGIN_ATTEMPTS,
    remainingAttempts: Math.max(0, MAX_ADMIN_LOGIN_ATTEMPTS - maxCount),
  };
}

export function clearLoginAttempts(ip: string, email: string): void {
  store.delete(`admin_login:ip:${ip}`);
  store.delete(`admin_login:email:${email.toLowerCase().trim()}`);
}

export function getClientIpFromHeaders(
  headers: Headers | Record<string, string | string[] | undefined> | undefined
): string {
  if (!headers) return "unknown";
  const getHeader = (name: string): string | undefined => {
    if (typeof (headers as Headers).get === "function") {
      return (headers as Headers).get(name) || undefined;
    }
    const record = headers as Record<string, string | string[] | undefined>;
    const val = record[name] ?? record[name.toLowerCase()];
    return Array.isArray(val) ? val[0] : val;
  };

  return (
    getHeader("cf-connecting-ip")?.trim() ||
    getHeader("x-forwarded-for")?.split(",")[0]?.trim() ||
    getHeader("x-real-ip")?.trim() ||
    "unknown"
  );
}
