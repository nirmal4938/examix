import cors from "cors";
import express from "express";
import helmet from "helmet";
import path from "node:path";
import fs from "node:fs";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import authRoutes from "./routes/auth";
import documentRoutes from "./routes/documents";
import aiRoutes from "./routes/ai";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || origin === env.CLIENT_URL) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin not allowed"));
    },
    credentials: true
  }));
  app.use(express.json({ limit: "1mb" }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 100,
      standardHeaders: "draft-8",
      legacyHeaders: false
    })
  );

  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/documents", documentRoutes);
  app.use("/api/ai", aiRoutes);

  if (process.env.NODE_ENV === "production") {
    const clientDirectory = path.resolve(process.cwd(), "client/dist");
    if (fs.existsSync(clientDirectory)) {
      app.use(express.static(clientDirectory));
      app.use((_request, response, next) => {
        const accept = _request.headers.accept ?? "";
        const isAsset = path.extname(_request.path) !== "";
        const isApiOrSocket =
          _request.path.startsWith("/api") || _request.path.startsWith("/socket.io");
        if (
          _request.method === "GET" &&
          accept.includes("text/html") &&
          !isAsset &&
          !isApiOrSocket
        ) {
          response.sendFile(path.join(clientDirectory, "index.html"));
          return;
        }
        next();
      });
    }
  }
  app.use(errorHandler);
  return app;
}
