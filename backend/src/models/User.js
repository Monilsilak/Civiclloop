import { Schema, model } from 'mongoose';
import { ROLES } from '../utils/constants.js';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.RESIDENT, index: true },
    area: { type: Schema.Types.ObjectId, ref: 'Area' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    isActive: { type: Boolean, default: true },
    emailVerifiedAt: Date,
    emailVerifyTokenHash: { type: String, select: false },
    emailVerifyExpires: { type: Date, select: false },
    resetTokenHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
    // Incremented to invalidate every access token already issued to this user.
    tokenVersion: { type: Number, default: 0 },
    notificationPrefs: {
      email: { type: Boolean, default: false },
      statusChanges: { type: Boolean, default: true },
      comments: { type: Boolean, default: true },
    },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Explicit allow-list: new private fields stay private by default.
userSchema.methods.toPrivateProfile = function () {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    isActive: this.isActive,
    emailVerified: Boolean(this.emailVerifiedAt),
    notificationPrefs: this.notificationPrefs,
    createdAt: this.createdAt,
  };
};

export const User = model('User', userSchema);
