import { Schema, model } from 'mongoose';

const notificationSchema = new Schema(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint' },
    message: { type: String, required: true, maxlength: 500 },
    readAt: { type: Date, default: null },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });

export const Notification = model('Notification', notificationSchema);
