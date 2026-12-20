import { Schema, model } from 'mongoose';

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, default: '' },
    teams: [{ name: { type: String, required: true }, members: [{ type: Schema.Types.ObjectId, ref: 'User' }] }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Department = model('Department', departmentSchema);
