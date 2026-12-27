import http from "node:http";
import { Server as SocketServer } from "socket.io";
import { env } from "./config/env";
import { connectDatabase } from "./config/database";
import { createApp } from "./app";
import { setDocumentWorkerSocketServer } from "./queue/documentWorker";

async function start() {
  await connectDatabase();
  const app = createApp();
  const server = http.createServer(app);
  const io = new SocketServer(server, {
    cors: { origin: env.CLIENT_URL, credentials: true }
  });
  io.on("connection", (socket) => {
    socket.on("document:subscribe", (documentId: string) => {
      socket.join(`document:${documentId}`);
    });
  });
  setDocumentWorkerSocketServer(io);

  server.listen(env.PORT, () => {
    console.log(`Examix server listening on port ${env.PORT}`);
  });
}

start().catch((error) => {
  console.error("Failed to start Examix server", error);
  process.exit(1);
});
