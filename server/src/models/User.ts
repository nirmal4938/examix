import { Schema, model, models, InferSchemaType } from "mongoose";

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    refreshTokenHash: { type: String, select: false },
    dailyAiQuota: { type: Number, required: true, default: 10000, min: 0 },
    dailyAiUsed: { type: Number, required: true, default: 0, min: 0 },
    quotaResetAt: { type: Date, required: true, default: () => new Date() }
  },
  { timestamps: true }
);

export type UserDocument = InferSchemaType<typeof userSchema>;
export const User = models.User || model("User", userSchema);
