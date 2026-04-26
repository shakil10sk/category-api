import { Request, Response, NextFunction } from "express";
import { validationResult, ValidationChain } from "express-validator";

export const runValidation = (chains: ValidationChain[]) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    for (const chain of chains) await chain.run(req);
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }
    next();
  };
};
