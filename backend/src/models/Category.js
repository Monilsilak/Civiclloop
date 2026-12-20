import { Schema, model } from 'mongoose';

const categorySchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    subcategories: { type: [String], default: [] },
    icon: { type: String, default: 'map-pin' },
    safetyWeight: { type: Number, min: 0, max: 10, default: 3 },
    slaHours: { type: Number, min: 1, default: 168 },
    photoRequiredForResolution: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Category = model('Category', categorySchema);
