import { Worker } from "bullmq";
import type { Server as SocketServer } from "socket.io";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import WordExtractor from "word-extractor";
import { recognize } from "tesseract.js";
import crypto from "node:crypto";
import { env } from "../config/env";
import { DocumentModel, DocumentChunk } from "../models";
import { storage } from "../storage/storage";
import type { DocumentJobData } from "./documentQueue";

let socketServer: SocketServer | undefined;

export function setDocumentWorkerSocketServer(io: SocketServer): void {
  socketServer = io;
}

function publish(documentId: string, status: string, progress: number, message?: string): void {
  socketServer?.to(`document:${documentId}`).emit("document:status", { documentId, status, progress, message });
}

function chunkText(text: string, chunkSize = 1200, overlap = 150): Array<{ text: string; pageNumber: number }> {
  const chunks: Array<{ text: string; pageNumber: number }> = [];
  let index = 0;
  let pageNumber = 1;
  while (index < text.length) {
    chunks.push({ text: text.slice(index, index + chunkSize).trim(), pageNumber });
    index += chunkSize - overlap;
    pageNumber += 1;
  }
  return chunks.filter((chunk) => chunk.text.length > 0);
}

function fallbackEmbedding(text: string, dimensions = 64): number[] {
  const embedding = new Array<number>(dimensions).fill(0);
  for (const token of text.toLowerCase().match(/\p{L}[\p{L}\p{N}]*/gu) ?? []) {
    const digest = crypto.createHash("sha256").update(token).digest();
    for (let i = 0; i < dimensions; i++) embedding[i] += digest[i % digest.length] / 255;
  }
  const norm = Math.sqrt(embedding.reduce((sum, value) => sum + value * value, 0)) || 1;
  return embedding.map((value) => value / norm);
}

export const documentWorker = new Worker<DocumentJobData>(
  "document-processing",
  async (job) => {
    const { documentId, userId, storageUrl, mimeType } = job.data;
    await DocumentModel.updateOne({ _id: documentId }, { status: "processing" });
    publish(documentId, "processing", 10, "Extracting document text");

    const buffer = await storage.get(storageUrl);
    let extractedText = "";
    let pageCount = 1;

    if (mimeType === "application/pdf") {
      const parser = new PDFParse({ data: buffer });
      const textResult = await parser.getText();
      const info = await parser.getInfo();
      extractedText = textResult.text;
      pageCount = info.total ?? textResult.pages?.length ?? 1;
      await parser.destroy();
    } else if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const result = await mammoth.extractRawText({ buffer });
      extractedText = result.value;
    } else if (mimeType === "application/msword") {
      const extractor = new WordExtractor();
      const document = await extractor.extract(buffer);
      extractedText = document.getBody();
    } else if (mimeType.startsWith("image/")) {
      const result = await recognize(buffer, "eng");
      extractedText = result.data.text;
    } else {
      throw new Error(`Unsupported MIME type: ${mimeType}`);
    }

    if (!extractedText.trim()) throw new Error("No text could be extracted");
    publish(documentId, "processing", 65, "Chunking and embedding");

    await DocumentChunk.deleteMany({ documentId });
    const chunks = chunkText(extractedText);
    await DocumentChunk.insertMany(
      chunks.map((chunk) => ({
        documentId,
        userId,
        chunkText: chunk.text,
        pageNumber: chunk.pageNumber,
        embedding: fallbackEmbedding(chunk.text)
      }))
    );
    await DocumentModel.updateOne(
      { _id: documentId },
      { status: "ready", extractedText, pageCount }
    );
    publish(documentId, "ready", 100, "Document ready");
  },
  {
    connection: { url: env.REDIS_URL },
    concurrency: 2
  }
);

documentWorker.on("failed", async (job, error) => {
  if (!job) return;
  await DocumentModel.updateOne({ _id: job.data.documentId }, { status: "failed", error: error.message });
  publish(job.data.documentId, "failed", 100, error.message);
});
