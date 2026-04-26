import { getRedis } from "../config/redis";

const DEFAULT_TTL = parseInt(process.env.CACHE_TTL_SECONDS || "3600", 10);

export const cacheGet = async <T>(key: string): Promise<T | null> => {
  const client = getRedis();
  if (!client) return null;
  try {
    const raw = await client.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (err) {
    console.warn("[cache] get failed:", (err as Error).message);
    return null;
  }
};

export const cacheSet = async (
  key: string,
  value: unknown,
  ttl: number = DEFAULT_TTL
): Promise<void> => {
  const client = getRedis();
  if (!client) return;
  try {
    await client.set(key, JSON.stringify(value), { EX: ttl });
  } catch (err) {
    console.warn("[cache] set failed:", (err as Error).message);
  }
};

export const cacheDel = async (...keys: string[]): Promise<void> => {
  const client = getRedis();
  if (!client || keys.length === 0) return;
  try {
    await client.del(keys);
  } catch (err) {
    console.warn("[cache] del failed:", (err as Error).message);
  }
};

// SCAN-based pattern delete — safe for production (KEYS blocks the server).
export const cacheDelPattern = async (pattern: string): Promise<void> => {
  const client = getRedis();
  if (!client) return;
  try {
    for await (const key of client.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      await client.del(key);
    }
  } catch (err) {
    console.warn("[cache] scan-del failed:", (err as Error).message);
  }
};
