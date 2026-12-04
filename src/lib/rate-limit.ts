import "server-only";

type Entry = { count: number; resetAt: number };
const store = new Map<string, Entry>();

export function rateLimit(key: string, limit = 10, windowMs = 60_000) {
  const now = Date.now();
  const item = store.get(key);
  if (!item || item.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  item.count += 1;
  return { allowed: item.count <= limit, retryAfter: Math.ceil((item.resetAt - now) / 1000) };
}
