import { Queue } from "bullmq";
import { env } from "../config/env";

export interface DocumentJobData {
  documentId: string;
  userId: string;
  storageUrl: string;
  mimeType: string;
  fileName: string;
}

export const documentQueue = new Queue<DocumentJobData>("document-processing", {
  connection: { url: env.REDIS_URL }
});

export function enqueueDocument(data: DocumentJobData): Promise<unknown> {
  return documentQueue.add("process-document", data, {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500
  });
}
