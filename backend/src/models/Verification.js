import { Schema, model } from 'mongoose';

const verificationSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
    assignment: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    decision: { type: String, enum: ['CONFIRM', 'DISPUTE'], required: true },
    comment: { type: String, maxlength: 2000, default: '' },
  },
  { timestamps: true },
);

// One vote per user per resolution attempt; a reopened complaint gets a new assignment.
verificationSchema.index({ assignment: 1, user: 1 }, { unique: true });
verificationSchema.index({ complaint: 1, createdAt: -1 });

export const Verification = model('Verification', verificationSchema);
