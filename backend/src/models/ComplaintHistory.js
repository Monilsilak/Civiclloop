import { Schema, model } from 'mongoose';

const historySchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null }, // null = automated (escalation job)
    explanation: { type: String, maxlength: 2000, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

historySchema.index({ complaint: 1, createdAt: 1 });

export const ComplaintHistory = model('ComplaintHistory', historySchema);
