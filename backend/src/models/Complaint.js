import { Schema, model } from 'mongoose';
import { PRIORITIES, STATUSES } from '../utils/constants.js';

const imageSchema = new Schema(
  {
    url: { type: String, required: true },
    storageKey: { type: String, required: true },
    alt: { type: String, default: '' },
  },
  { _id: false },
);

const complaintSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    subcategory: { type: String, required: true, trim: true },
    images: { type: [imageSchema], default: [] },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
        validate: {
          validator: (v) => v.length === 2 && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90,
          message: 'coordinates must be [longitude, latitude]',
        },
      },
    },
    address: { type: String, required: true, trim: true, maxlength: 500 },
    landmark: { type: String, trim: true, maxlength: 250, default: '' },
    area: { type: Schema.Types.ObjectId, ref: 'Area' },
    occurredAt: { type: Date, required: true },
    supportingInfo: { type: String, maxlength: 2000, default: '' },
    status: { type: String, enum: STATUSES, default: 'REPORTED' },
    priority: {
      level: { type: String, enum: PRIORITIES, default: 'MEDIUM' },
      score: { type: Number, default: 0 },
      reasons: { type: [String], default: [] },
    },
    supporters: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    followers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    duplicateOf: { type: Schema.Types.ObjectId, ref: 'Complaint' },
    // Client-generated key: an offline retry with the same key cannot create a second complaint.
    idempotencyKey: { type: String },
    dueAt: Date,
    resolvedAt: Date,
    isHidden: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

complaintSchema.index({ location: '2dsphere' });
complaintSchema.index({ status: 1, category: 1, createdAt: -1 });
complaintSchema.index({ area: 1, status: 1 });
complaintSchema.index({ dueAt: 1, status: 1 });
complaintSchema.index(
  { reporter: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const Complaint = model('Complaint', complaintSchema);
