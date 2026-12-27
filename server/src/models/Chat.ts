import { Schema, model, models, InferSchemaType } from "mongoose";

const chatSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document" },
    title: { type: String, required: true, trim: true }
  },
  { timestamps: true }
);

export type ChatRecord = InferSchemaType<typeof chatSchema>;
export const Chat = models.Chat || model("Chat", chatSchema);
