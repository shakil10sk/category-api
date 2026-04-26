import { Schema, model, Document, Types } from "mongoose";

export interface ICategory extends Document {
  _id: Types.ObjectId;
  name: string;
  parentId: Types.ObjectId | null;
  isActive: boolean;
  level: number;
  ancestors: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, unique: true, trim: true },
    parentId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    isActive: { type: Boolean, default: true },
    level: { type: Number, required: true, min: 1 },
    ancestors: { type: [Schema.Types.ObjectId], default: [] },
  },
  { timestamps: true }
);

categorySchema.index({ parentId: 1, isActive: 1 });
categorySchema.index({ ancestors: 1 });
categorySchema.index({ level: 1 });

export const Category = model<ICategory>("Category", categorySchema);
