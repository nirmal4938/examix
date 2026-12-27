import { Schema, model, models, InferSchemaType } from "mongoose";

export const documentStatuses = ["queued", "processing", "ready", "failed"] as const;

const documentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileHash: { type: String, required: true },
    storageUrl: { type: String, required: true },
    status: { type: String, enum: documentStatuses, default: "queued", index: true },
    extractedText: { type: String, default: "" },
    pageCount: { type: Number, default: 0, min: 0 },
    error: { type: String }
  },
  { timestamps: true }
);

documentSchema.index({ userId: 1, fileHash: 1 }, { unique: true });

export type DocumentRecord = InferSchemaType<typeof documentSchema>;
export const DocumentModel = models.Document || model("Document", documentSchema);
