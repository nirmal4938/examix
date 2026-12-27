import { Schema, model, models, InferSchemaType } from "mongoose";

const citationSchema = new Schema(
  {
    pageNumber: { type: Number, required: true },
    snippet: { type: String, required: true }
  },
  { _id: false }
);

const messageSchema = new Schema(
  {
    chatId: { type: Schema.Types.ObjectId, ref: "Chat", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document" },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    citations: { type: [citationSchema], default: [] }
  },
  { timestamps: true }
);

export type MessageRecord = InferSchemaType<typeof messageSchema>;
export const Message = models.Message || model("Message", messageSchema);
