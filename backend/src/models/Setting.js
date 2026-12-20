import { Schema, model } from 'mongoose';

// A single document (key: "app") holding the values administrators can tune.
const settingSchema = new Schema(
  {
    key: { type: String, unique: true, default: 'app' },
    confirmationsToResolve: { type: Number, min: 1, default: 3 },
    disputesToReopen: { type: Number, min: 1, default: 2 },
    escalationEnabled: { type: Boolean, default: true },
    escalationGraceHours: { type: Number, min: 0, default: 24 },
    priorityHighScore: { type: Number, min: 1, max: 100, default: 55 },
    priorityCriticalScore: { type: Number, min: 1, max: 100, default: 75 },
  },
  { timestamps: true },
);

export const Setting = model('Setting', settingSchema);

export const getSettings = () =>
  Setting.findOneAndUpdate({ key: 'app' }, { $setOnInsert: { key: 'app' } }, { upsert: true, new: true, setDefaultsOnInsert: true });
