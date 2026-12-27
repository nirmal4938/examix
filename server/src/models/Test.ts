import { Schema, model, models, InferSchemaType } from "mongoose";

const questionSchema = new Schema(
  {
    question: { type: String, required: true },
    options: { type: [String], default: [] },
    correctAnswer: { type: String, required: true },
    explanation: { type: String, required: true },
    userAnswer: { type: String }
  },
  { _id: false }
);

const testSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true, index: true },
    title: { type: String, required: true },
    questions: { type: [questionSchema], default: [] },
    score: { type: Number, min: 0 },
    completedAt: { type: Date }
  },
  { timestamps: true }
);

export type TestRecord = InferSchemaType<typeof testSchema>;
export const Test = models.Test || model("Test", testSchema);
