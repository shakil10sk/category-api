import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import * as service from "../src/services/categoryService";
import { Category } from "../src/models/Category";

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Category.deleteMany({});
});

describe("Category Service", () => {
  test("creates a root category", async () => {
    const c = await service.createCategory("Electronics", null);
    expect(c.level).toBe(1);
    expect(c.parentId).toBeNull();
    expect(c.ancestors).toEqual([]);
  });

  test("builds a 4-level chain (Electronics > Accessories > Wearable > Smart Watch)", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    const c = await service.createCategory("Wearable Accessories", b.id);
    const d = await service.createCategory("Smart Watch", c.id);
    expect(d.level).toBe(4);
    expect(d.ancestors).toEqual([a.id, b.id, c.id]);
  });

  test("rejects a 5th level when MAX_DEPTH=4", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    const c = await service.createCategory("Wearable", b.id);
    const d = await service.createCategory("Smart Watch", c.id);
    await expect(
      service.createCategory("Apple Watch", d.id)
    ).rejects.toThrow(/Maximum nesting depth/);
  });

  test("rejects duplicate names", async () => {
    await service.createCategory("Electronics", null);
    await expect(service.createCategory("Electronics", null)).rejects.toThrow(
      /already exists/
    );
  });

  test("cascade deactivates all descendants in ONE operation", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    const c = await service.createCategory("Wearable", b.id);
    await service.createCategory("Smart Watch", c.id);

    const result = await service.deactivateCategory(a.id);
    expect(result.deactivatedCount).toBe(4);

    const all = await Category.find();
    expect(all.every((cat) => cat.isActive === false)).toBe(true);
  });

  test("returns full breadcrumb on getById", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    const c = await service.createCategory("Wearable", b.id);

    const result = await service.getCategoryById(c.id);
    expect(result.breadcrumb).toHaveLength(3);
    expect(result.breadcrumb[0].name).toBe("Electronics");
    expect(result.breadcrumb[1].name).toBe("Accessories");
    expect(result.breadcrumb[2].name).toBe("Wearable");
    expect(result.parent?.name).toBe("Accessories");
  });

  test("search returns matches with their parent chain", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    await service.createCategory("Smart Watch", b.id);

    const results = await service.searchCategories("smart");
    expect(results.length).toBe(1);
    expect(results[0].name).toBe("Smart Watch");
    expect(results[0].breadcrumb).toHaveLength(3);
    expect(results[0].parent?.name).toBe("Accessories");
  });

  test("blocks delete of a category with children", async () => {
    const a = await service.createCategory("Electronics", null);
    await service.createCategory("Accessories", a.id);
    await expect(service.deleteCategory(a.id)).rejects.toThrow(/children/);
  });

  test("blocks activate when an ancestor is inactive", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    await service.deactivateCategory(a.id);
    await expect(service.activateCategory(b.id)).rejects.toThrow(
      /ancestor is inactive/
    );
  });

  test("moving a subtree rewrites ancestors + level on all descendants", async () => {
    const root1 = await service.createCategory("Electronics", null);
    const root2 = await service.createCategory("Fashion", null);
    const child = await service.createCategory("Accessories", root1.id);
    const grandchild = await service.createCategory("Belts", child.id);

    await service.updateCategory(child.id, { parentId: root2.id });

    const updatedChild = await Category.findById(child.id);
    expect(updatedChild!.level).toBe(2);
    expect(updatedChild!.ancestors.map((a) => a.toString())).toEqual([root2.id]);

    const updatedGrandchild = await Category.findById(grandchild.id);
    expect(updatedGrandchild!.level).toBe(3);
    expect(updatedGrandchild!.ancestors.map((a) => a.toString())).toEqual([
      root2.id,
      child.id,
    ]);
  });

  test("prevents a category from becoming its own parent or descendant's child", async () => {
    const a = await service.createCategory("A", null);
    const b = await service.createCategory("B", a.id);
    await expect(
      service.updateCategory(a.id, { parentId: b.id })
    ).rejects.toThrow(/descendant/);
    await expect(
      service.updateCategory(a.id, { parentId: a.id })
    ).rejects.toThrow(/own parent/);
  });

  test("getAllCategories returns a nested tree", async () => {
    const a = await service.createCategory("Electronics", null);
    const b = await service.createCategory("Accessories", a.id);
    await service.createCategory("Smart Watch", b.id);

    const tree = await service.getAllCategories();
    expect(tree).toHaveLength(1);
    expect(tree[0].name).toBe("Electronics");
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children[0].name).toBe("Accessories");
    expect(tree[0].children[0].children[0].name).toBe("Smart Watch");
  });
});
