import { Schema, model } from 'mongoose';

const areaSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    boundary: {
      type: { type: String, enum: ['Polygon'] },
      coordinates: { type: [[[Number]]], default: undefined },
    },
    managers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

areaSchema.index({ name: 1, city: 1 }, { unique: true });
areaSchema.index({ boundary: '2dsphere' });

export const Area = model('Area', areaSchema);
