# Examix

Production-grade MERN AI study assistant. Phase 1 provides the monorepo foundation,
Docker infrastructure, server skeleton, environment validation, database connection,
and Mongoose schemas.

## Start infrastructure

```powershell
docker compose up -d
```

Copy `.env.example` to `.env`, set strong JWT secrets, then install and start:

```powershell
npm install
npm run dev
```

## Phase 2

The server now includes JWT access authentication, rotating HttpOnly refresh sessions,
local or S3-compatible storage adapters, validated multi-file uploads, SHA-256
deduplication, and BullMQ document processing. Uploads accept PDF, DOC/DOCX, and
PNG/JPG files up to 25 MB each (maximum 10 files).

Authentication endpoints are under `/api/auth`; document upload/status endpoints are
under `/api/documents`. Worker progress is emitted on the `document:status` Socket.io
room `document:<documentId>`.

## Phase 3

The server includes provider-agnostic OpenAI/Gemini adapters, cosine-similarity RAG
retrieval, SSE RAG chat with citations, strict JSON test generation, document
analysis, Markdown conversion, and PDF conversion. Set `AI_PROVIDER`, `AI_API_KEY`,
and the corresponding model environment variables before using `/api/ai/*`.

## Phase 4

The React PWA provides the onboarding/auth flow, drag-and-drop document upload,
dark emerald mobile dashboard, 2×2 study action grid, real-time document status,
bottom chat bar, PWA manifest/service worker, and an interactive quiz modal.

Run the client with `npm run dev --workspace client` (default `http://localhost:5173`).
Set `VITE_API_URL` to the server origin if it differs from `http://localhost:4000`.

## Phase 1 layout

```text
examix/
├── client/
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── app.ts
│   │   └── index.ts
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── docker-compose.yml
├── package.json
└── .env.example
```
