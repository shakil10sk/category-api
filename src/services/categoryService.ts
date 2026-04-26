import { Types } from "mongoose";
import { Category, ICategory } from "../models/Category";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../utils/errors";
import {
  cacheDel,
  cacheDelPattern,
  cacheGet,
  cacheSet,
} from "./cacheService";

const MAX_DEPTH = parseInt(process.env.MAX_CATEGORY_DEPTH || "4", 10);

const TREE_KEY = "categories:all";
const CAT_KEY = (id: string) => `category:${id}`;
const SEARCH_PREFIX = "search:";

type BreadcrumbNode = { id: string; name: string; level: number };

const toPlain = (c: ICategory) => ({
  id: c._id.toString(),
  name: c.name,
  parentId: c.parentId ? c.parentId.toString() : null,
  isActive: c.isActive,
  level: c.level,
  ancestors: c.ancestors.map((a) => a.toString()),
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

const invalidateAll = async () => {
  await cacheDel(TREE_KEY);
  await cacheDelPattern(`${SEARCH_PREFIX}*`);
  await cacheDelPattern("category:*");
};

export const createCategory = async (
  name: string,
  parentId: string | null
) => {
  if (!name || typeof name !== "string") {
    throw new ValidationError("name is required");
  }

  let level = 1;
  let ancestors: Types.ObjectId[] = [];
  let parentObjectId: Types.ObjectId | null = null;

  if (parentId) {
    if (!Types.ObjectId.isValid(parentId)) {
      throw new ValidationError("Invalid parentId");
    }
    const parent = await Category.findById(parentId);
    if (!parent) throw new NotFoundError("Parent category not found");

    if (MAX_DEPTH > 0 && parent.level >= MAX_DEPTH) {
      throw new ValidationError(
        `Maximum nesting depth of ${MAX_DEPTH} levels exceeded`
      );
    }

    level = parent.level + 1;
    ancestors = [...parent.ancestors, parent._id];
    parentObjectId = parent._id;
  }

  try {
    const doc = await Category.create({
      name: name.trim(),
      parentId: parentObjectId,
      level,
      ancestors,
    });
    await invalidateAll();
    return toPlain(doc);
  } catch (err: any) {
    if (err && err.code === 11000) {
      throw new ConflictError(`Category name '${name}' already exists`);
    }
    throw err;
  }
};

export const getCategoryById = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new ValidationError("Invalid id");

  const cacheKey = CAT_KEY(id);
  const cached = await cacheGet<any>(cacheKey);
  if (cached) return cached;

  const category = await Category.findById(id);
  if (!category) throw new NotFoundError("Category not found");

  const ancestorDocs = category.ancestors.length
    ? await Category.find({ _id: { $in: category.ancestors } }).sort({ level: 1 })
    : [];

  const breadcrumb: BreadcrumbNode[] = [...ancestorDocs, category].map((c) => ({
    id: c._id.toString(),
    name: c.name,
    level: c.level,
  }));

  const parent = ancestorDocs.length
    ? {
        id: ancestorDocs[ancestorDocs.length - 1]._id.toString(),
        name: ancestorDocs[ancestorDocs.length - 1].name,
      }
    : null;

  const result = { ...toPlain(category), breadcrumb, parent };
  await cacheSet(cacheKey, result);
  return result;
};

export const getAllCategories = async () => {
  const cached = await cacheGet<any>(TREE_KEY);
  if (cached) return cached;

  const all = await Category.find().sort({ level: 1, name: 1 }).lean();

  type TreeNode = {
    id: string;
    name: string;
    parentId: string | null;
    isActive: boolean;
    level: number;
    children: TreeNode[];
  };

  const byId = new Map<string, TreeNode>();
  all.forEach((c) => {
    byId.set(c._id.toString(), {
      id: c._id.toString(),
      name: c.name,
      parentId: c.parentId ? c.parentId.toString() : null,
      isActive: c.isActive,
      level: c.level,
      children: [],
    });
  });

  const tree: TreeNode[] = [];
  all.forEach((c) => {
    const node = byId.get(c._id.toString())!;
    if (c.parentId) {
      const parent = byId.get(c.parentId.toString());
      if (parent) parent.children.push(node);
      else tree.push(node);
    } else {
      tree.push(node);
    }
  });

  await cacheSet(TREE_KEY, tree);
  return tree;
};

export const searchCategories = async (query: string) => {
  if (!query || query.trim().length === 0) {
    throw new ValidationError("Query is required");
  }
  const q = query.trim();
  const cacheKey = `${SEARCH_PREFIX}${q.toLowerCase()}`;

  const cached = await cacheGet<any>(cacheKey);
  if (cached) return cached;

  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = await Category.find({
    name: { $regex: escaped, $options: "i" },
  }).limit(50);

  const ancestorIds = new Set<string>();
  matches.forEach((m) =>
    m.ancestors.forEach((a) => ancestorIds.add(a.toString()))
  );

  const ancestorDocs = ancestorIds.size
    ? await Category.find({ _id: { $in: Array.from(ancestorIds) } })
    : [];
  const ancestorMap = new Map(
    ancestorDocs.map((a) => [a._id.toString(), a] as const)
  );

  const results = matches.map((m) => {
    const chain: BreadcrumbNode[] = m.ancestors
      .map((a) => {
        const anc = ancestorMap.get(a.toString());
        return anc
          ? { id: anc._id.toString(), name: anc.name, level: anc.level }
          : null;
      })
      .filter((x): x is BreadcrumbNode => x !== null);

    const breadcrumb: BreadcrumbNode[] = [
      ...chain,
      { id: m._id.toString(), name: m.name, level: m.level },
    ];
    const parent = chain.length ? chain[chain.length - 1] : null;

    return { ...toPlain(m), breadcrumb, parent };
  });

  await cacheSet(cacheKey, results, 300);
  return results;
};

export const updateCategory = async (
  id: string,
  updates: { name?: string; parentId?: string | null }
) => {
  if (!Types.ObjectId.isValid(id)) throw new ValidationError("Invalid id");

  const category = await Category.findById(id);
  if (!category) throw new NotFoundError("Category not found");

  if (updates.name !== undefined) {
    category.name = updates.name.trim();
  }

  if (updates.parentId !== undefined) {
    const newParentId = updates.parentId;
    if (newParentId === id) {
      throw new ValidationError("Category cannot be its own parent");
    }

    let newLevel = 1;
    let newAncestors: Types.ObjectId[] = [];
    let newParentObjectId: Types.ObjectId | null = null;

    if (newParentId) {
      if (!Types.ObjectId.isValid(newParentId)) {
        throw new ValidationError("Invalid parentId");
      }
      const parent = await Category.findById(newParentId);
      if (!parent) throw new NotFoundError("Parent category not found");

      if (parent.ancestors.some((a) => a.toString() === id)) {
        throw new ValidationError(
          "Cannot move category under its own descendant"
        );
      }

      newLevel = parent.level + 1;
      newAncestors = [...parent.ancestors, parent._id];
      newParentObjectId = parent._id;
    }

    const levelDiff = newLevel - category.level;

    if (MAX_DEPTH > 0) {
      const descendants = await Category.find({ ancestors: category._id });
      const deepest = descendants.reduce(
        (max, d) => Math.max(max, d.level),
        category.level
      );
      if (deepest + levelDiff > MAX_DEPTH) {
        throw new ValidationError(
          `Move would exceed maximum depth of ${MAX_DEPTH}`
        );
      }
    }

    category.parentId = newParentObjectId;
    category.level = newLevel;
    category.ancestors = newAncestors;

    // Rewrite descendants: replace the portion up to (and including) the
    // moved category's old position with the new ancestors path.
    const descendants = await Category.find({ ancestors: category._id });
    const ops = descendants.map((d) => {
      const idx = d.ancestors.findIndex((a) => a.toString() === id);
      const after = d.ancestors.slice(idx + 1);
      const rebuilt = [...newAncestors, category._id, ...after];
      return {
        updateOne: {
          filter: { _id: d._id },
          update: { $set: { ancestors: rebuilt, level: rebuilt.length + 1 } },
        },
      };
    });
    if (ops.length) await Category.bulkWrite(ops);
  }

  try {
    await category.save();
  } catch (err: any) {
    if (err && err.code === 11000) {
      throw new ConflictError("Category name already exists");
    }
    throw err;
  }

  await invalidateAll();
  return toPlain(category);
};

export const deleteCategory = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new ValidationError("Invalid id");

  const category = await Category.findById(id);
  if (!category) throw new NotFoundError("Category not found");

  const hasChildren = await Category.exists({ parentId: category._id });
  if (hasChildren) {
    throw new ConflictError(
      "Cannot delete a category that has children. Delete or reassign the children first."
    );
  }

  await category.deleteOne();
  await invalidateAll();
  return { id };
};

export const deactivateCategory = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new ValidationError("Invalid id");

  const category = await Category.findById(id);
  if (!category) throw new NotFoundError("Category not found");

  const result = await Category.updateMany(
    { $or: [{ _id: category._id }, { ancestors: category._id }] },
    { $set: { isActive: false } }
  );

  await invalidateAll();
  return { deactivatedCount: result.modifiedCount };
};

export const activateCategory = async (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new ValidationError("Invalid id");

  const category = await Category.findById(id);
  if (!category) throw new NotFoundError("Category not found");

  if (category.ancestors.length) {
    const inactiveAncestor = await Category.exists({
      _id: { $in: category.ancestors },
      isActive: false,
    });
    if (inactiveAncestor) {
      throw new ConflictError(
        "Cannot activate category while an ancestor is inactive"
      );
    }
  }

  category.isActive = true;
  await category.save();
  await invalidateAll();
  return toPlain(category);
};
