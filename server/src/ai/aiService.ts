import { env } from "../config/env";

export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIService {
  streamChat(messages: AIMessage[]): AsyncIterable<string>;
  generateJson(messages: AIMessage[]): Promise<unknown>;
  generateText(messages: AIMessage[]): Promise<string>;
}

async function* openAIStream(response: Response): AsyncIterable<string> {
  if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("AI provider returned no stream");
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") return;
      try {
        const payload = JSON.parse(data);
        const content = payload.choices?.[0]?.delta?.content;
        if (typeof content === "string") yield content;
      } catch {
        // Ignore provider keep-alive/non-JSON events.
      }
    }
  }
}

class OpenAIService implements AIService {
  constructor(private readonly apiKey: string) {}

  private request(messages: AIMessage[], stream: boolean, json = false): Promise<Response> {
    return fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.AI_MODEL,
        messages,
        stream,
        ...(json ? { response_format: { type: "json_object" } } : {})
      })
    });
  }

  async *streamChat(messages: AIMessage[]): AsyncIterable<string> {
    yield* openAIStream(await this.request(messages, true));
  }

  async generateJson(messages: AIMessage[]): Promise<unknown> {
    const response = await this.request(messages, false, true);
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    return JSON.parse(payload.choices?.[0]?.message?.content ?? "{}");
  }

  async generateText(messages: AIMessage[]): Promise<string> {
    const response = await this.request(messages, false);
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    return payload.choices?.[0]?.message?.content ?? "";
  }
}

async function* geminiStream(response: Response): AsyncIterable<string> {
  if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("AI provider returned no stream");
  const decoder = new TextDecoder();
  let buffer = "";
  const processPayload = function* (payloadText: string): Generator<string> {
    if (!payloadText || payloadText === "[DONE]") return;
    try {
      const payload = JSON.parse(payloadText);
      const parts = payload.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          if (typeof part.text === "string") yield part.text;
        }
      }
    } catch {
      // Ignore malformed/incomplete provider events.
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? "" : (lines.pop() ?? "");

    let dataLines: string[] = [];
    for (const line of [...lines, ...(done ? [""] : [])]) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      } else if (!line.trim() && dataLines.length) {
        for (const text of processPayload(dataLines.join("\n"))) yield text;
        dataLines = [];
      }
    }
    if (done && dataLines.length) {
      for (const text of processPayload(dataLines.join("\n"))) yield text;
    }
    if (done) break;
  }
}

class GeminiService implements AIService {
  constructor(private readonly apiKey: string) {}

  private convertMessages(messages: AIMessage[]) {
    const system = messages.find((message) => message.role === "system")?.content;
    const contents = messages
      .filter((message) => message.role !== "system")
      .map((message) => ({ role: message.role === "assistant" ? "model" : "user", parts: [{ text: message.content }] }));
    return { systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents };
  }

  private async request(messages: AIMessage[], stream: boolean, json = false): Promise<Response> {
    const method = stream ? "streamGenerateContent?alt=sse" : "generateContent";
    return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:${method}`, {
      method: "POST",
      headers: { "x-goog-api-key": this.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        ...this.convertMessages(messages),
        ...(json ? { generationConfig: { responseMimeType: "application/json" } } : {})
      })
    });
  }

  async *streamChat(messages: AIMessage[]): AsyncIterable<string> {
    yield* geminiStream(await this.request(messages, true));
  }

  async generateJson(messages: AIMessage[]): Promise<unknown> {
    const response = await this.request(messages, false, true);
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    return JSON.parse(payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}");
  }

  async generateText(messages: AIMessage[]): Promise<string> {
    const response = await this.request(messages, false);
    if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
    const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    return payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  }
}

export function createAIService(): AIService {
  if (!env.AI_API_KEY) throw new Error("AI_API_KEY is required");
  return env.AI_PROVIDER === "gemini"
    ? new GeminiService(env.AI_API_KEY)
    : new OpenAIService(env.AI_API_KEY);
}

export const aiService = env.AI_API_KEY ? createAIService() : undefined;
