import { FormEvent, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { io } from "socket.io-client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft, BookOpen, Bot, Check, FileText, Image, Layers3, LogOut,
  Paperclip, Plus, ScanLine, Send, Sparkles, UploadCloud, WandSparkles
} from "lucide-react";

const API = import.meta.env.VITE_API_URL
  ?? (import.meta.env.PROD ? window.location.origin : "http://localhost:4000");

type Screen = "welcome" | "auth" | "upload" | "dashboard";
type UploadItem = { name: string; progress: number; status: "uploading" | "done" | "error"; id?: string };

async function api(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem("examix_access");
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...(options.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    credentials: "include"
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error?.message ?? "Request failed");
  }
  return response.status === 204 ? null : response.json();
}

function Brand() {
  return (
    <div className="flex items-center gap-2">
      <div className="emerald-gradient grid h-9 w-9 place-items-center rounded-xl shadow-[0_0_24px_rgba(16,185,129,.25)]">
        <Bot size={20} className="text-[#07110c]" />
      </div>
      <span className="text-xl font-bold tracking-tight">Examix</span>
    </div>
  );
}

function Onboarding({ onAuth }: { onAuth: () => void }) {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pb-8 pt-5">
      <Brand />
      <section className="mt-14">
        <div className="relative overflow-hidden rounded-[2rem] border border-emerald-400/15 bg-[#0f1a14] p-6">
          <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-emerald-500/15 blur-3xl" />
          <div className="relative grid h-44 place-items-center">
            <div className="emerald-gradient grid h-28 w-28 place-items-center rounded-full shadow-[0_0_60px_rgba(16,185,129,.28)]">
              <BookOpen size={54} className="text-[#07110c]" />
            </div>
          </div>
        </div>
        <h1 className="mt-8 text-4xl font-bold leading-[1.05]">Exam Bot<br /><span className="text-emerald-400">AI Study Assistant</span></h1>
        <p className="mt-4 max-w-sm text-base leading-7 text-slate-400">
          Upload study material, understand it faster, and turn every document into confident answers.
        </p>
      </section>
      <div className="mt-auto space-y-3 pt-8">
        <button onClick={onAuth} className="emerald-gradient h-14 w-full rounded-full font-semibold text-[#07110c]">Sign up</button>
        <button onClick={onAuth} className="h-14 w-full rounded-full border border-slate-600/70 bg-transparent font-semibold">Log in</button>
      </div>
    </main>
  );
}

function AuthScreen({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      api(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    onSuccess: (data) => {
      localStorage.setItem("examix_access", data.accessToken);
      onDone();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Authentication failed")
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    mutation.mutate({ email: String(form.get("email")), password: String(form.get("password")) });
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 py-5">
      <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-full glass"><ArrowLeft size={20} /></button>
      <Brand />
      <div className="mt-16">
        <h1 className="text-4xl font-bold">{mode === "signup" ? "Create account" : "Welcome back"}</h1>
        <p className="mt-3 text-slate-400">Start learning with your documents.</p>
      </div>
      <form onSubmit={submit} className="mt-10 space-y-4">
        <input name="email" type="email" required placeholder="Email address" className="h-14 w-full rounded-2xl border border-slate-700/70 bg-[#0f1a14] px-5 outline-none focus:border-emerald-400" />
        <input name="password" type="password" required minLength={8} placeholder="Password" className="h-14 w-full rounded-2xl border border-slate-700/70 bg-[#0f1a14] px-5 outline-none focus:border-emerald-400" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button disabled={mutation.isPending} className="emerald-gradient h-14 w-full rounded-full font-semibold text-[#07110c] disabled:opacity-60">
          {mutation.isPending ? "Please wait..." : mode === "signup" ? "Sign up" : "Log in"}
        </button>
      </form>
      <button onClick={() => setMode(mode === "signup" ? "login" : "signup")} className="mt-5 text-sm text-emerald-400">
        {mode === "signup" ? "Already have an account? Log in" : "New here? Create an account"}
      </button>
    </main>
  );
}

function UploadScreen({
  onDone,
  onBack,
  onDocumentReady
}: {
  onDone: () => void;
  onBack: () => void;
  onDocumentReady: (documentId: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);

  function uploadFiles(files: File[]) {
    const accepted = files.filter((file) => ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/png", "image/jpeg"].includes(file.type) && file.size <= 25 * 1024 * 1024);
    setItems((current) => [...current, ...accepted.map((file) => ({ name: file.name, progress: 0, status: "uploading" as const }))]);
    accepted.forEach((file, index) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("files", file);
      xhr.open("POST", `${API}/api/documents`);
      const token = localStorage.getItem("examix_access");
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        const progress = Math.round(event.loaded / event.total * 100);
        setItems((current) => current.map((item, i) => i === items.length + index ? { ...item, progress } : item));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const result = JSON.parse(xhr.responseText) as { documents?: Array<{ id?: string }> };
            const documentId = result.documents?.[0]?.id;
            setItems((current) => current.map((item, i) => i === items.length + index
              ? { ...item, id: documentId, status: "done", progress: 100 }
              : item));
            if (documentId) onDocumentReady(documentId);
          } catch {
            setItems((current) => current.map((item, i) => i === items.length + index
              ? { ...item, status: "error", progress: 100 }
              : item));
          }
        } else {
          setItems((current) => current.map((item, i) => i === items.length + index
            ? { ...item, status: "error", progress: 100 }
            : item));
        }
      };
      xhr.send(form);
    });
  }

  return (
    <main className="mx-auto min-h-[100dvh] max-w-md px-5 py-5">
      <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-full glass"><ArrowLeft size={20} /></button>
      <h1 className="mt-8 text-3xl font-bold">Add study material</h1>
      <p className="mt-2 text-slate-400">PDF, DOC/DOCX or PNG/JPG up to 25 MB.</p>
      <div className="mt-6 grid grid-cols-4 gap-2">
        {[["PDF","red"],["DOC","blue"],["DOCX","emerald"],["IMG","violet"]].map(([label,color]) => (
          <div key={label} className="glass rounded-2xl py-4 text-center">
            <FileText size={22} className={`mx-auto text-${color}-400`} /><span className="mt-2 block text-xs">{label}</span>
          </div>
        ))}
      </div>
      <div
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); uploadFiles(Array.from(event.dataTransfer.files)); }}
        onClick={() => inputRef.current?.click()}
        className={`mt-5 grid cursor-pointer place-items-center rounded-[2rem] border-2 border-dashed py-14 text-center transition ${dragging ? "border-emerald-400 bg-emerald-400/10" : "border-slate-700 bg-[#0f1a14]"}`}
      >
        <UploadCloud size={38} className="text-emerald-400" />
        <p className="mt-3 font-semibold">Tap or drop files</p>
        <p className="mt-1 text-sm text-slate-500">Multiple files supported</p>
        <input ref={inputRef} type="file" multiple accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" className="hidden" onChange={(event) => uploadFiles(Array.from(event.target.files ?? []))} />
      </div>
      <div className="mt-5 space-y-3">
        {items.map((item, index) => (
          <div key={`${item.name}-${index}`} className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-3"><span className="truncate text-sm">{item.name}</span>{item.status === "done" ? <Check size={18} className="text-emerald-400" /> : <span className="text-xs text-slate-400">{item.progress}%</span>}</div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${item.progress}%` }} /></div>
          </div>
        ))}
      </div>
      {items.some((item) => item.status === "done") && <button onClick={onDone} className="emerald-gradient mt-6 h-14 w-full rounded-full font-semibold text-[#07110c]">Continue to dashboard</button>}
    </main>
  );
}

function QuizModal({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const questions = [
    { question: "Which process converts light energy into chemical energy?", options: ["Respiration", "Photosynthesis", "Fermentation", "Osmosis"], answer: "Photosynthesis" },
    { question: "The chlorophyll in plants is primarily located in?", options: ["Roots", "Stems", "Chloroplasts", "Xylem"], answer: "Chloroplasts" }
  ];
  const [answers, setAnswers] = useState<string[]>([]);

  function choose(answer: string) {
    const next = [...answers];
    next[step] = answer;
    setAnswers(next);
  }

  return (
    <div className="fixed inset-0 z-50 grid items-end bg-black/70 backdrop-blur-sm md:place-items-center">
      <section className="safe-bottom w-full max-w-md rounded-t-[2rem] bg-[#0f1a14] p-5 md:rounded-[2rem]">
        <div className="mx-auto mb-5 h-1 w-12 rounded-full bg-slate-600" />
        {step < questions.length ? (
          <>
            <div className="flex items-center justify-between"><span className="text-sm text-emerald-400">Question {step + 1} of {questions.length}</span><button onClick={onClose} className="text-slate-400">Close</button></div>
            <h2 className="mt-5 text-xl font-bold">{questions[step].question}</h2>
            <div className="mt-5 space-y-3">
              {questions[step].options.map((option) => (
                <button key={option} onClick={() => choose(option)} className={`w-full rounded-2xl border p-4 text-left ${answers[step] === option ? "border-emerald-400 bg-emerald-400/10" : "border-slate-700 bg-[#09110d]"}`}>{option}</button>
              ))}
            </div>
            <button onClick={() => setStep(step + 1)} disabled={!answers[step]} className="emerald-gradient mt-5 h-13 w-full rounded-full font-semibold text-[#07110c] disabled:opacity-40">Continue</button>
          </>
        ) : (
          <div className="text-center">
            <div className="emerald-gradient mx-auto grid h-20 w-20 place-items-center rounded-full"><Sparkles size={34} className="text-[#07110c]" /></div>
            <h2 className="mt-5 text-2xl font-bold">Quiz complete</h2>
            <p className="mt-2 text-slate-400">{answers.filter((answer, i) => answer === questions[i].answer).length}/{questions.length} correct</p>
            <button onClick={onClose} className="emerald-gradient mt-6 h-13 w-full rounded-full font-semibold text-[#07110c]">Done</button>
          </div>
        )}
      </section>
    </div>
  );
}

function Dashboard({
  onUpload,
  onLogout,
  activeDocumentId,
  onDocumentSelected
}: {
  onUpload: () => void;
  onLogout: () => void;
  activeDocumentId: string;
  onDocumentSelected: (documentId: string) => void;
}) {
  const [quiz, setQuiz] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [documentStatus, setDocumentStatus] = useState("");
  const [chatId, setChatId] = useState<string>();
  const [assistantMessage, setAssistantMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const [documents, setDocuments] = useState<Array<{ id: string; fileName: string; status: string }>>([]);

  useEffect(() => {
    api("/api/documents")
      .then((result: { documents: Array<{ id: string; fileName: string; status: string }> }) => {
        setDocuments(result.documents);
        if (!activeDocumentId) {
          const readyDocument = result.documents.find((document) => document.status === "ready");
          if (readyDocument) onDocumentSelected(readyDocument.id);
        }
      })
      .catch(() => setDocuments([]));
  }, []);

  useEffect(() => {
    if (!activeDocumentId) {
      setDocumentStatus("");
      return;
    }

    api(`/api/documents/${activeDocumentId}`)
      .then((document) => setDocumentStatus(document.status ?? ""))
      .catch(() => setDocumentStatus("failed"));

    const socket = io(API);
    socket.on("connect", () => socket.emit("document:subscribe", activeDocumentId));
    socket.on("document:status", (event: { documentId: string; status: string; progress: number; message?: string }) => {
      if (event.documentId !== activeDocumentId) return;
      setDocumentStatus(event.status);
      setStatus(`${event.status} · ${event.progress}%${event.message ? ` · ${event.message}` : ""}`);
    });
    return () => { socket.disconnect(); };
  }, [activeDocumentId]);

  async function sendMessage() {
    if (!message.trim() || !activeDocumentId || isSending) return;
    if (documentStatus !== "ready") {
      setChatError("Document is not ready yet.");
      return;
    }

    const token = localStorage.getItem("examix_access");
    if (!token) {
      setChatError("Please log in again.");
      return;
    }

    const userMessage = message;
    setMessage("");
    setAssistantMessage("");
    setChatError("");
    setIsSending(true);

    try {
      let accessToken = token;
      let response = await fetch(`${API}/api/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        credentials: "include",
        body: JSON.stringify({
          documentId: activeDocumentId,
          chatId,
          message: userMessage
        })
      });

      if (response.status === 401) {
        const refreshResponse = await fetch(`${API}/api/auth/refresh`, {
          method: "POST",
          credentials: "include"
        });
        if (!refreshResponse.ok) throw new Error("Session expired. Please log in again.");
        const refreshed = await refreshResponse.json() as { accessToken: string };
        accessToken = refreshed.accessToken;
        localStorage.setItem("examix_access", accessToken);
        response = await fetch(`${API}/api/ai/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`
          },
          credentials: "include",
          body: JSON.stringify({
            documentId: activeDocumentId,
            chatId,
            message: userMessage
          })
        });
      }

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Chat request failed");
      }
      if (!response.body) throw new Error("Streaming response unavailable");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";

        for (const block of blocks) {
          const lines = block.split("\n");
          const eventLine = lines.find((line) => line.startsWith("event: "));
          const data = lines
            .filter((line) => line.startsWith("data: "))
            .map((line) => line.slice(6))
            .join("\n");
          const event = eventLine?.slice(7);
          if (!event || !data) continue;

          if (event === "meta") {
            const meta = JSON.parse(data) as { chatId: string };
            setChatId(meta.chatId);
          } else if (event === "delta") {
            const delta = JSON.parse(data) as { content: string };
            setAssistantMessage((current) => current + delta.content);
          } else if (event === "error") {
            const errorEvent = JSON.parse(data) as { message?: string };
            setChatError(errorEvent.message ?? "AI request failed");
          }
        }
      }
    } catch (error) {
      setMessage(userMessage);
      setChatError(error instanceof Error ? error.message : "Chat request failed");
    } finally {
      setIsSending(false);
    }
  }

  const actions = [
    { label: "Scan", icon: ScanLine, color: "text-emerald-400", action: onUpload },
    { label: "Analyze", icon: WandSparkles, color: "text-cyan-400", action: () => undefined },
    { label: "Convert", icon: Layers3, color: "text-violet-400", action: () => undefined },
    { label: "Make Test", icon: Sparkles, color: "text-amber-300", action: () => setQuiz(true) }
  ];

  return (
    <main className="mx-auto min-h-[100dvh] max-w-md px-5 pb-28 pt-5">
      <header className="flex items-center justify-between">
        <Brand />
        <button onClick={onLogout} aria-label="Log out" className="grid h-10 w-10 place-items-center rounded-full glass"><LogOut size={18} /></button>
      </header>
      <section className="mt-9">
        <p className="text-sm text-emerald-400">Your study space</p>
        <h1 className="mt-2 text-3xl font-bold leading-tight">Welcome!<br />How can I help you today?</h1>
      </section>
      {documents.length > 0 && (
        <label className="glass mt-5 block rounded-2xl p-3">
          <span className="mb-2 block text-xs text-slate-400">Active document</span>
          <select
            value={activeDocumentId}
            onChange={(event) => onDocumentSelected(event.target.value)}
            className="w-full bg-transparent outline-none"
          >
            <option value="" className="bg-[#0f1a14]" disabled>Select a document</option>
            {documents.map((document) => (
              <option key={document.id} value={document.id} className="bg-[#0f1a14]">
                {document.fileName} ({document.status})
              </option>
            ))}
          </select>
        </label>
      )}
      <section className="mt-7 grid grid-cols-2 gap-3">
        {actions.map(({ label, icon: Icon, color, action }) => (
          <button key={label} onClick={action} className="glass flex min-h-36 flex-col items-start justify-between rounded-[1.75rem] p-5 text-left transition active:scale-[.98]">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/5"><Icon size={23} className={color} /></div>
            <span className="font-semibold">{label}</span>
          </button>
        ))}
      </section>
      {status && <div className="mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-300">{status}</div>}
      {!activeDocumentId && <div className="mt-4 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-sm text-amber-300">Upload a document to enable study chat.</div>}
      {activeDocumentId && documentStatus !== "ready" && <div className="mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-300">Document status: {documentStatus || "loading"}...</div>}
      {assistantMessage && (
        <section className="glass examix-markdown mt-5 rounded-2xl p-4">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{assistantMessage}</ReactMarkdown>
        </section>
      )}
      {chatError && <p className="mt-3 text-sm text-red-400">{chatError}</p>}
      <section className="mt-8">
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Recent chats</h2><button onClick={onUpload} className="text-sm text-emerald-400">View all</button></div>
        <button onClick={onUpload} className="glass mt-3 flex w-full items-center gap-3 rounded-2xl p-4 text-left">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-400/10"><FileText size={20} className="text-emerald-400" /></div>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">Start a document chat</p><p className="mt-1 text-xs text-slate-500">Upload material to begin</p></div>
          <Plus size={18} className="text-slate-400" />
        </button>
      </section>
      {quiz && <QuizModal onClose={() => setQuiz(false)} />}
      <div className="safe-bottom fixed bottom-0 left-1/2 w-full max-w-md -translate-x-1/2 bg-gradient-to-t from-[#070d0a] via-[#070d0a] to-transparent px-5 pt-8">
        <div className="glass flex items-center gap-2 rounded-full p-2">
          <button onClick={onUpload} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/5"><Paperclip size={19} /></button>
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void sendMessage(); }}
            placeholder="Ask about your studies..."
            className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
          />
          <button
            onClick={() => void sendMessage()}
            disabled={isSending || !message.trim() || !activeDocumentId || documentStatus !== "ready"}
            aria-label="Send message"
            className="emerald-gradient grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
          >
            <Send size={18} className="text-[#07110c]" />
          </button>
        </div>
      </div>
    </main>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => localStorage.getItem("examix_access") ? "dashboard" : "welcome");
  const [activeDocumentId, setActiveDocumentId] = useState(() => localStorage.getItem("examix_active_document") ?? "");

  function selectDocument(documentId: string) {
    localStorage.setItem("examix_active_document", documentId);
    setActiveDocumentId(documentId);
  }

  function logout() {
    localStorage.removeItem("examix_access");
    localStorage.removeItem("examix_active_document");
    setActiveDocumentId("");
    setScreen("welcome");
  }

  if (screen === "welcome") return <Onboarding onAuth={() => setScreen("auth")} />;
  if (screen === "auth") return <AuthScreen onDone={() => setScreen("upload")} onBack={() => setScreen("welcome")} />;
  if (screen === "upload") return (
    <UploadScreen
      onDone={() => setScreen("dashboard")}
      onBack={() => setScreen("dashboard")}
      onDocumentReady={selectDocument}
    />
  );
  return (
    <Dashboard
      onUpload={() => setScreen("upload")}
      onLogout={logout}
      activeDocumentId={activeDocumentId}
      onDocumentSelected={selectDocument}
    />
  );
}
