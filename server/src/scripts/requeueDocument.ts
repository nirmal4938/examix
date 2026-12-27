import mongoose from "mongoose";
import { connectDatabase } from "../config/database";
import { DocumentModel } from "../models";
import { enqueueDocument } from "../queue/documentQueue";

async function main(): Promise<void> {
  const documentId = process.argv[2];
  if (!documentId) throw new Error("Usage: npm run requeue-document --workspace server -- <documentId>");

  await connectDatabase();
  const document = await DocumentModel.findById(documentId);
  if (!document) throw new Error(`Document ${documentId} was not found`);

  await DocumentModel.updateOne(
    { _id: document._id },
    { status: "queued", extractedText: "", pageCount: 0, $unset: { error: 1 } }
  );
  await enqueueDocument({
    documentId: String(document._id),
    userId: String(document.userId),
    storageUrl: document.storageUrl,
    mimeType: document.mimeType,
    fileName: document.fileName
  });

  console.log(`Requeued document ${documentId}`);
  await mongoose.disconnect();
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
