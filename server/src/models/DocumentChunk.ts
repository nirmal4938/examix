import { Schema, model, models, InferSchemaType } from "mongoose";

const documentChunkSchema = new Schema(
  {
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    chunkText: { type: String, required: true },
    pageNumber: { type: Number, required: true, min: 1 },
    embedding: { type: [Number], required: true }
  },
  { timestamps: true }
);

export type DocumentChunkRecord = InferSchemaType<typeof documentChunkSchema>;
export const DocumentChunk = models.DocumentChunk || model("DocumentChunk", documentChunkSchema);
