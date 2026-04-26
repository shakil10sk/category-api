import { Router, Request, Response, NextFunction } from "express";
import { body, param, query } from "express-validator";
import { runValidation } from "../middleware/validate";
import * as service from "../services/categoryService";

const router = Router();

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

router.post(
  "/",
  runValidation([
    body("name").isString().trim().notEmpty().withMessage("name is required"),
    body("parentId")
      .optional({ nullable: true })
      .isString()
      .withMessage("parentId must be a string or null"),
  ]),
  wrap(async (req, res) => {
    const data = await service.createCategory(
      req.body.name,
      req.body.parentId ?? null
    );
    res.status(201).json({ success: true, data });
  })
);

router.get(
  "/",
  wrap(async (_req, res) => {
    const data = await service.getAllCategories();
    res.json({ success: true, data });
  })
);

router.get(
  "/search",
  runValidation([
    query("q").isString().trim().notEmpty().withMessage("q is required"),
  ]),
  wrap(async (req, res) => {
    const data = await service.searchCategories(req.query.q as string);
    res.json({ success: true, data });
  })
);

router.get(
  "/:id",
  runValidation([param("id").isMongoId().withMessage("Invalid id")]),
  wrap(async (req, res) => {
    const data = await service.getCategoryById(req.params.id);
    res.json({ success: true, data });
  })
);

router.put(
  "/:id",
  runValidation([
    param("id").isMongoId().withMessage("Invalid id"),
    body("name").optional().isString().trim().notEmpty(),
    body("parentId").optional({ nullable: true }).isString(),
  ]),
  wrap(async (req, res) => {
    const data = await service.updateCategory(req.params.id, req.body);
    res.json({ success: true, data });
  })
);

router.delete(
  "/:id",
  runValidation([param("id").isMongoId().withMessage("Invalid id")]),
  wrap(async (req, res) => {
    const data = await service.deleteCategory(req.params.id);
    res.json({ success: true, data });
  })
);

router.patch(
  "/:id/deactivate",
  runValidation([param("id").isMongoId().withMessage("Invalid id")]),
  wrap(async (req, res) => {
    const data = await service.deactivateCategory(req.params.id);
    const n = data.deactivatedCount;
    res.json({
      success: true,
      message: `${n} categor${n === 1 ? "y" : "ies"} deactivated`,
      data,
    });
  })
);

router.patch(
  "/:id/activate",
  runValidation([param("id").isMongoId().withMessage("Invalid id")]),
  wrap(async (req, res) => {
    const data = await service.activateCategory(req.params.id);
    res.json({ success: true, data });
  })
);

export default router;
