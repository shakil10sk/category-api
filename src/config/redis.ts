import { createClient, RedisClientType } from "redis";

let client: RedisClientType | null = null;
let isReady = false;

export const connectRedis = async (url: string): Promise<void> => {
  client = createClient({ url });

  client.on("error", (err) => {
    if (isReady) console.warn("[redis] error:", err.message);
    isReady = false;
  });
  client.on("ready", () => {
    isReady = true;
    console.log("[redis] connected");
  });
  client.on("end", () => {
    isReady = false;
  });

  try {
    await client.connect();
  } catch {
    console.warn("[redis] connect failed — running without cache");
  }
};

export const getRedis = (): RedisClientType | null => (isReady ? client : null);

export const disconnectRedis = async (): Promise<void> => {
  if (client && isReady) {
    try {
      await client.quit();
    } catch {
      /* ignore */
    }
  }
};
