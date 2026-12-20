import { Schema, model } from 'mongoose';

const commentSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parent: { type: Schema.Types.ObjectId, ref: 'Comment', default: null },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    isHidden: { type: Boolean, default: false },
  },
  { timestamps: true },
);

commentSchema.index({ complaint: 1, createdAt: 1 });

export const Comment = model('Comment', commentSchema);
