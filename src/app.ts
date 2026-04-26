import "dotenv/config";
import express, { Express } from "express";
import swaggerUi from "swagger-ui-express";
import { connectDB, disconnectDB } from "./config/db";
import { connectRedis, disconnectRedis } from "./config/redis";
import categoryRoutes from "./routes/categoryRoutes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { openapiSpec } from "./openapi";

export const createApp = (): Express => {
  const app = express();
  app.use(express.json());

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapiSpec));
  app.get("/", (_req, res) => res.redirect("/docs"));
  app.use("/api/v1/categories", categoryRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

const start = async () => {
  const PORT = parseInt(process.env.PORT || "4000", 10);
  const MONGO =
    process.env.MONGODB_URI || "mongodb://localhost:27017/category_db";
  const REDIS = process.env.REDIS_URL || "redis://localhost:6379";

  await connectDB(MONGO);
  await connectRedis(REDIS);

  const app = createApp();
  const server = app.listen(PORT, () =>
    console.log(`[server] listening on http://localhost:${PORT}`)
  );

  const shutdown = async () => {
    console.log("\n[server] shutting down");
    server.close();
    await disconnectRedis();
    await disconnectDB();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
};

if (require.main === module) {
  start().catch((err) => {
    console.error("[fatal]", err);
    process.exit(1);
  });
}
