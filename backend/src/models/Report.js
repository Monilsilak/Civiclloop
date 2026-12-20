import { Schema, model } from 'mongoose';

// A flag raised against inappropriate or fraudulent content.
const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['Complaint', 'Comment'], required: true },
    target: { type: Schema.Types.ObjectId, required: true, refPath: 'targetType' },
    reason: { type: String, required: true, maxlength: 1000 },
    status: { type: String, enum: ['OPEN', 'DISMISSED', 'ACTIONED'], default: 'OPEN' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

reportSchema.index({ reporter: 1, targetType: 1, target: 1 }, { unique: true });
reportSchema.index({ status: 1, createdAt: -1 });

export const Report = model('Report', reportSchema);
