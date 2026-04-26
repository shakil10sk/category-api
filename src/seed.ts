import "dotenv/config";
import { connectDB, disconnectDB } from "./config/db";
import { Category } from "./models/Category";
import { createCategory } from "./services/categoryService";

const SEED_CHAINS: Array<Array<string>> = [
  ["Electronics", "Accessories", "Wearable Accessories", "Smart Watch"],
  ["Electronics", "Appliances", "Home Appliances", "Television"],
];

const seed = async () => {
  const MONGO =
    process.env.MONGODB_URI || "mongodb://localhost:27017/category_db";
  await connectDB(MONGO);

  console.log("[seed] clearing existing categories…");
  await Category.deleteMany({});

  for (const chain of SEED_CHAINS) {
    let parentId: string | null = null;
    for (const name of chain) {
      const existing = await Category.findOne({ name });
      if (existing) {
        parentId = existing._id.toString();
        continue;
      }
      const created = await createCategory(name, parentId);
      console.log(`[seed] created L${created.level}  ${name}`);
      parentId = created.id;
    }
  }

  console.log("[seed] done.");
  await disconnectDB();
  process.exit(0);
};

seed().catch((err) => {
  console.error("[seed] failed:", err);
  process.exit(1);
});
