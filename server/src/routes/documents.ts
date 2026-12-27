import crypto from "node:crypto";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { DocumentModel } from "../models";
import { enqueueDocument } from "../queue/documentQueue";
import { storage } from "../storage/storage";

const allowedMimeTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg"
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
  fileFilter: (_request, file, callback) => {
    callback(null, allowedMimeTypes.has(file.mimetype));
  }
});

const router = Router();

router.get("/", requireAuth, async (request: AuthRequest, response, next) => {
  try {
    const documents = await DocumentModel.find({ userId: request.auth!.userId })
      .select("_id fileName mimeType status pageCount createdAt")
      .sort({ createdAt: -1 })
      .lean();
    response.json({
      documents: documents.map((document) => ({
        id: String(document._id),
        fileName: document.fileName,
        mimeType: document.mimeType,
        status: document.status,
        pageCount: document.pageCount,
        createdAt: document.createdAt
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireAuth, upload.array("files", 10), async (request: AuthRequest, response, next) => {
  try {
    const files = (request.files as Express.Multer.File[]) ?? [];
    if (!files.length) {
      response.status(400).json({ error: { message: "No supported files uploaded" } });
      return;
    }

    const created = [];
    for (const file of files) {
      if (!allowedMimeTypes.has(file.mimetype)) {
        response.status(400).json({ error: { message: `Unsupported file type: ${file.mimetype}` } });
        return;
      }
      const fileHash = crypto.createHash("sha256").update(file.buffer).digest("hex");
      const duplicate = await DocumentModel.findOne({ userId: request.auth!.userId, fileHash });
      if (duplicate) {
        created.push({ id: String(duplicate._id), duplicate: true, status: duplicate.status });
        continue;
      }

      const key = `${request.auth!.userId}/${fileHash}${path.extname(file.originalname) || ""}`;
      const storageUrl = await storage.put(key, file.buffer, file.mimetype);
      const document = await DocumentModel.create({
        userId: request.auth!.userId,
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileHash,
        storageUrl,
        status: "queued"
      });
      await enqueueDocument({
        documentId: String(document._id),
        userId: request.auth!.userId,
        storageUrl,
        mimeType: file.mimetype,
        fileName: file.originalname
      });
      created.push({ id: String(document._id), duplicate: false, status: "queued" });
    }
    response.status(202).json({ documents: created });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", requireAuth, async (request: AuthRequest, response, next) => {
  try {
    const document = await DocumentModel.findOne({ _id: request.params.id, userId: request.auth!.userId });
    if (!document) {
      response.status(404).json({ error: { message: "Document not found" } });
      return;
    }
    response.json(document);
  } catch (error) {
    next(error);
  }
});

export default router;
