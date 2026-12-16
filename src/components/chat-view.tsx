"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  Bot,
  Check,
  Cpu,
  FolderKanban,
  Globe,
  Loader2,
  Mic,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import { Markdown } from "@/components/markdown";
import { cn, timeAgo } from "@/lib/utils";

type ChatMsg = {
  id: string;
  role: string;
  content: string;
  createdAt: string;
  meta?: { toolTrace?: { name: string; summary: string; ok: boolean }[] } | null;
};

type TraceItem = { name: string; summary: string; ok: boolean };

const SUGGESTIONS = [
  "Research dental clinics in Riyadh and tell me which ones have a weak digital presence.",
  "List leads we contacted more than 7 days ago that never replied.",
  "Draft a first outreach message for the highest-scoring lead.",
  "Summarise our pipeline conversion by stage this month.",
];

export function ChatView({
  conversationId,
  initialMessages,
  projectId,
  projectName,
  projects,
  models,
  aiConfigured,
}: {
  conversationId: string | null;
  initialMessages: ChatMsg[];
  projectId: string | null;
  projectName: string | null;
  projects: { id: string; name: string }[];
  models: { value: string; label: string }[];
  aiConfigured: boolean;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>(initialMessages);
  const [convId, setConvId] = useState<string | null>(conversationId);
  const [input, setInput] = useState("");
  const [model, setModel] = useState(models[0]?.value ?? "default");
  const [agentMode, setAgentMode] = useState(true);
  const [webSearch, setWebSearch] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [trace, setTrace] = useState<TraceItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<{ id: string; name: string }[]>([]);
  const [project, setProject] = useState(projectId ?? "");
  const [listening, setListening] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, stage, trace]);

  async function upload(file: File) {
    const body = new FormData();
    body.append("file", file);
    if (project) body.append("projectId", project);
    const res = await fetch("/api/files", { method: "POST", body });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Upload failed.");
      return;
    }
    setAttachments((prev) => [...prev, { id: json.file.id, name: json.file.name }]);
  }

  function startVoice() {
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice input is not available in this browser.");
      return;
    }
    const rec = new Ctor();
    rec.lang = document.documentElement.lang === "ar" ? "ar-SA" : "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript ?? "";
      setInput((prev) => (prev ? `${prev} ${text}` : text));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function send() {
    const text = input.trim();
    if (!text || streaming) return;
    setError(null);
    const attachmentNote = attachments.length
      ? `\n\n${attachments
          .map((a) => `[Attached file: ${a.name} — file id ${a.id}. Use read_file to open it.]`)
          .join("\n")}`
      : "";
    const fullText = `${text}${attachmentNote}`;

    const userMsg: ChatMsg = {
      id: `local-${Date.now()}`,
      role: "user",
      content: fullText,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setAttachments([]);
    setStreaming(true);
    setTrace([]);
    setStage("Thinking");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: convId,
          projectId: project || null,
          message: fullText,
          model,
          agentMode,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? "The assistant could not start.");
        setStreaming(false);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          let event: Record<string, unknown>;
          try {
            event = JSON.parse(line);
          } catch {
            continue;
          }
          if (event.type === "conversation") {
            const id = String(event.id);
            setConvId(id);
            window.history.replaceState(null, "", `/chat/${id}`);
          } else if (event.type === "status") {
            setStage(String(event.label));
          } else if (event.type === "tool") {
            setTrace((prev) => [
              ...prev,
              { name: String(event.name), summary: String(event.summary), ok: Boolean(event.ok) },
            ]);
          } else if (event.type === "assistant") {
            setStage(null);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                content: String(event.content),
                createdAt: new Date().toISOString(),
                meta: { toolTrace: [] },
              },
            ]);
          } else if (event.type === "error") {
            setStage(null);
            setError(String(event.message));
          }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError("The connection dropped. Try again.");
      }
    } finally {
      setStreaming(false);
      setStage(null);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
    setStage(null);
  }

  const empty = messages.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 dark:border-night-line">
        <span className="truncate text-[13px] font-medium">
          {projectName ? (
            <span className="inline-flex items-center gap-1.5">
              <FolderKanban className="h-3.5 w-3.5 text-chwix-deep" />
              {projectName}
            </span>
          ) : (
            "CHWIX AI"
          )}
        </span>
        <span className="ms-auto flex items-center gap-1.5">
          <select
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className="input h-8 w-auto max-w-[160px] py-1 text-[12px]"
            aria-label="Project"
          >
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="input h-8 w-auto max-w-[180px] py-1 text-[12px]"
            aria-label="Model"
          >
            {models.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => setAgentMode((v) => !v)}
            className={cn(
              "btn gap-1.5 px-2.5 py-1 text-[12px]",
              agentMode
                ? "bg-chwix text-ink hover:bg-chwix-deep"
                : "border border-line text-muted dark:border-night-line dark:text-night-muted",
            )}
            title="Agent mode lets CHWIX call tools"
          >
            <Bot className="h-3.5 w-3.5" />
            {agentMode ? "Agent" : "Chat"}
          </button>
        </span>
      </div>

      {!aiConfigured && (
        <div className="border-b border-chwix/40 bg-chwix-soft/70 px-4 py-2 text-[12px] text-ink dark:bg-chwix/10 dark:text-chwix">
          No AI provider connected — messages will not be answered.{" "}
          <Link href="/models" className="font-semibold underline underline-offset-2">
            Connect a model
          </Link>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto w-full max-w-3xl">
          {empty ? (
            <div className="pt-10">
              <div className="mb-1 flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-chwix font-display text-lg font-bold text-ink">
                  C
                </span>
                <h2 className="font-display text-2xl">What should CHWIX run today?</h2>
              </div>
              <p className="mb-6 text-sm text-muted dark:text-night-muted">
                Research, qualify, draft and report — every step is logged and anything
                outbound waits for your approval.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setInput(s);
                      areaRef.current?.focus();
                    }}
                    className="card px-4 py-3 text-start text-[13px] leading-6 text-muted transition hover:border-chwix hover:text-ink dark:text-night-muted dark:hover:text-night-ink"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-ee-md bg-ink px-4 py-2.5 text-[14px] leading-6 text-white dark:bg-white/10 dark:text-night-ink">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="flex gap-3">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-chwix text-[12px] font-bold text-ink">
                      C
                    </span>
                    <div className="min-w-0 flex-1">
                      {m.meta?.toolTrace && m.meta.toolTrace.length > 0 && (
                        <div className="mb-2 space-y-1">
                          {m.meta.toolTrace.map((t, i) => (
                            <div
                              key={i}
                              className="flex items-start gap-1.5 text-[11px] text-muted dark:text-night-muted"
                            >
                              <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                              <span>
                                <span className="font-mono">{t.name}</span> — {t.summary}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <Markdown text={m.content} />
                      <p className="mt-1 text-[10px] text-muted/70 dark:text-night-muted/70">
                        {timeAgo(m.createdAt)}
                      </p>
                    </div>
                  </div>
                ),
              )}

              {streaming && (
                <div className="flex gap-3">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-chwix text-[12px] font-bold text-ink">
                    C
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[13px] text-muted dark:text-night-muted">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {stage ?? "Working"}
                      <span className="caret">…</span>
                    </p>
                    {trace.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {trace.map((t, i) => (
                          <div
                            key={i}
                            className="flex items-start gap-1.5 text-[11px] text-muted dark:text-night-muted"
                          >
                            {t.ok ? (
                              <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                            ) : (
                              <X className="mt-0.5 h-3 w-3 shrink-0 text-red-500" />
                            )}
                            <span>
                              <span className="font-mono">{t.name}</span> — {t.summary}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-line bg-ivory/80 px-4 py-3 dark:border-night-line dark:bg-night-bg/80">
        <div className="mx-auto w-full max-w-3xl">
          {error && (
            <p className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((a) => (
                <span key={a.id} className="chip bg-black/5 dark:bg-white/10">
                  <Paperclip className="h-3 w-3" />
                  {a.name}
                  <button
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                    aria-label="Remove attachment"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="card flex items-end gap-1 p-2">
            <button
              onClick={() => fileRef.current?.click()}
              className="btn-quiet shrink-0 p-2"
              title="Attach a file"
              aria-label="Attach a file"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload(file);
                e.target.value = "";
              }}
            />
            <textarea
              ref={areaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={1}
              placeholder="Ask CHWIX to research, plan, or run a task…"
              className="max-h-40 min-h-[38px] flex-1 resize-none bg-transparent px-1 py-2 text-[14px] outline-none placeholder:text-muted/70 dark:placeholder:text-night-muted/70"
            />
            <button
              onClick={() => setWebSearch((v) => !v)}
              className={cn(
                "btn-quiet shrink-0 p-2",
                webSearch && "bg-chwix-soft text-ink dark:bg-chwix/20 dark:text-chwix",
              )}
              title="Ask the agent to search the web"
            >
              <Globe className="h-4 w-4" />
            </button>
            <button
              onClick={startVoice}
              className={cn("btn-quiet shrink-0 p-2", listening && "text-chwix-deep")}
              title="Voice input"
            >
              <Mic className="h-4 w-4" />
            </button>
            {streaming ? (
              <button onClick={stop} className="btn shrink-0 bg-ink p-2 text-white dark:bg-white/10">
                <Square className="h-4 w-4" />
              </button>
            ) : (
              <button
                onClick={send}
                disabled={!input.trim()}
                className="btn shrink-0 bg-chwix p-2 text-ink hover:bg-chwix-deep disabled:opacity-40"
                aria-label="Send"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-[10px] text-muted dark:text-night-muted">
            <Cpu className="h-3 w-3" />
            {agentMode ? "Agent mode: tools are enabled and every step is logged." : "Chat mode: no tools are called."}
            {webSearch && " Web search requested."}
          </p>
        </div>
      </div>
    </div>
  );
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  onresult: ((event: { results?: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
