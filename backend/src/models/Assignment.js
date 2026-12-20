import { Schema, model } from 'mongoose';

const assignmentSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
    worker: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    status: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING',
    },
    rejectionReason: { type: String, maxlength: 1000 },
    notes: [{ body: { type: String, maxlength: 2000 }, at: { type: Date, default: Date.now } }],
    beforeImages: [{ url: String, storageKey: String, alt: String, _id: false }],
    afterImages: [{ url: String, storageKey: String, alt: String, _id: false }],
    resolutionDescription: { type: String, maxlength: 5000 },
    completedAt: Date,
  },
  { timestamps: true },
);

assignmentSchema.index({ worker: 1, status: 1, createdAt: -1 });

export const Assignment = model('Assignment', assignmentSchema);
