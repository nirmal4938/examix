import { Router } from "express";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { aiService, type AIMessage } from "../ai/aiService";
import { cosineSimilarity, fallbackEmbedding } from "../ai/retrieval";
import { requireAuth, type AuthRequest } from "../middleware/auth";
import { Chat, DocumentChunk, DocumentModel, Message, Test } from "../models";

const router = Router();
router.use(requireAuth);

function requireAI() {
  if (!aiService) throw Object.assign(new Error("AI_API_KEY is required"), { status: 503 });
  return aiService;
}

router.post("/chat", async (request: AuthRequest, response, next) => {
  try {
    const input = z.object({
      documentId: z.string(),
      chatId: z.string().optional(),
      message: z.string().min(1).max(8000)
    }).parse(request.body);
    const document = await DocumentModel.findOne({ _id: input.documentId, userId: request.auth!.userId });
    if (!document || document.status !== "ready") {
      response.status(404).json({ error: { message: "Ready document not found" } });
      return;
    }

    let chat = input.chatId
      ? await Chat.findOne({ _id: input.chatId, userId: request.auth!.userId })
      : null;
    if (!chat) {
      chat = await Chat.create({ userId: request.auth!.userId, documentId: document._id, title: input.message.slice(0, 80) });
    }
    await Message.create({ chatId: chat._id, userId: request.auth!.userId, documentId: document._id, role: "user", content: input.message });

    const queryEmbedding = fallbackEmbedding(input.message);
    const chunks = await DocumentChunk.find({ documentId: document._id, userId: request.auth!.userId }).lean();
    const retrieved = chunks
      .map((chunk) => ({ chunk, score: cosineSimilarity(queryEmbedding, chunk.embedding) }))
      .sort((left, right) => right.score - left.score)
      .slice(0, 6);
    const context = retrieved.map((item, index) =>
      `[Source ${index + 1}, page ${item.chunk.pageNumber}] ${item.chunk.chunkText}`
    ).join("\n\n");
    const citations = retrieved.map((item) => ({
      pageNumber: item.chunk.pageNumber,
      snippet: item.chunk.chunkText.slice(0, 240)
    }));

    response.status(200);
    response.setHeader("Content-Type", "text/event-stream");
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("Connection", "keep-alive");
    response.flushHeaders();
    response.write(`event: meta\ndata: ${JSON.stringify({ chatId: String(chat._id), citations })}\n\n`);

    const messages: AIMessage[] = [
      {
        role: "system",
        content: `You are an expert study assistant. Answer only from the provided document context.

Formatting requirements:
- Start with a 2-3 sentence executive summary.
- Use clear Markdown H2/H3 headings.
- Use bullets for concepts and a compact Markdown table when comparisons are useful.
- Keep paragraphs short.
- Preserve important terms and formulas.
- Cite related claims using [page N] immediately after the claim.
- End with "Key takeaways" and 3 suggested revision questions.
- If context is insufficient, state exactly what information is missing.
- Do not invent sources or add information outside the supplied context.

Do not wrap the full response in a code fence.`
      },
      { role: "user", content: `Document context:\n${context}\n\nQuestion: ${input.message}` }
    ];
    let answer = "";
    for await (const content of requireAI().streamChat(messages)) {
      answer += content;
      response.write(`event: delta\ndata: ${JSON.stringify({ content })}\n\n`);
    }
    if (!answer.trim()) {
      throw new Error("AI provider returned no text");
    }
    await Message.create({ chatId: chat._id, userId: request.auth!.userId, documentId: document._id, role: "assistant", content: answer, citations });
    response.write("event: done\ndata: {}\n\n");
    response.end();
  } catch (error) {
    if (response.headersSent) {
      const message = error instanceof Error ? error.message : "AI request failed";
      response.write(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
      response.end();
      return;
    }
    next(error);
  }
});

const testSchema = z.object({
  title: z.string(),
  questions: z.array(z.object({
    question: z.string(),
    options: z.array(z.string()).min(2),
    correctAnswer: z.string(),
    explanation: z.string()
  })).min(1)
});

router.post("/test/generate", async (request: AuthRequest, response, next) => {
  try {
    const input = z.object({
      documentId: z.string(),
      count: z.number().int().min(1).max(30).default(10),
      type: z.enum(["mcq", "mixed"]).default("mcq")
    }).parse(request.body);
    const document = await DocumentModel.findOne({ _id: input.documentId, userId: request.auth!.userId });
    if (!document) {
      response.status(404).json({ error: { message: "Document not found" } });
      return;
    }
    const generated = await requireAI().generateJson([
      { role: "system", content: "Generate strict JSON only. No markdown. correctAnswer must exactly match one options item." },
      { role: "user", content: `Create ${input.count} ${input.type} questions from:\n${document.extractedText.slice(0, 30000)}\nReturn {"title":"...","questions":[{"question":"...","options":["..."],"correctAnswer":"...","explanation":"..."}]}` }
    ]);
    const testData = testSchema.parse(generated);
    const test = await Test.create({
      userId: request.auth!.userId,
      documentId: document._id,
      title: testData.title,
      questions: testData.questions
    });
    response.status(201).json(test);
  } catch (error) {
    next(error);
  }
});

router.post("/analyze", async (request: AuthRequest, response, next) => {
  try {
    const input = z.object({ documentId: z.string() }).parse(request.body);
    const document = await DocumentModel.findOne({ _id: input.documentId, userId: request.auth!.userId });
    if (!document) {
      response.status(404).json({ error: { message: "Document not found" } });
      return;
    }
    const text = await requireAI().generateText([
      { role: "system", content: "Create a structured Markdown study guide with overview, key concepts, summaries, and review questions." },
      { role: "user", content: document.extractedText.slice(0, 30000) }
    ]);
    response.json({ markdown: text });
  } catch (error) {
    next(error);
  }
});

router.post("/convert", async (request: AuthRequest, response, next) => {
  try {
    const input = z.object({
      documentId: z.string(),
      format: z.enum(["markdown", "pdf"])
    }).parse(request.body);
    const document = await DocumentModel.findOne({ _id: input.documentId, userId: request.auth!.userId });
    if (!document) {
      response.status(404).json({ error: { message: "Document not found" } });
      return;
    }
    const markdown = await requireAI().generateText([
      { role: "system", content: "Convert source content into clean, well-formatted Markdown only." },
      { role: "user", content: document.extractedText.slice(0, 30000) }
    ]);
    if (input.format === "markdown") {
      response.type("text/markdown").send(markdown);
      return;
    }
    response.type("application/pdf");
    response.setHeader("Content-Disposition", `attachment; filename="${document.fileName}.pdf"`);
    const pdf = new PDFDocument({ margin: 50 });
    pdf.pipe(response);
    pdf.fontSize(18).text(document.fileName, { underline: true });
    pdf.moveDown();
    pdf.fontSize(11).text(markdown);
    pdf.end();
  } catch (error) {
    next(error);
  }
});

export default router;
