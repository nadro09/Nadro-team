"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, Send, Sparkles } from "lucide-react";
import { LEAD_STATUS_LABEL, LEAD_STATUSES } from "@/lib/utils";

export function LeadActions({
  leadId,
  status,
  doNotContact,
  aiConfigured,
}: {
  leadId: string;
  status: string;
  doNotContact: boolean;
  aiConfigured: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [draft, setDraft] = useState<{ subject?: string; body?: string } | null>(null);
  const [busy, setBusy] = useState<"status" | "draft" | "send" | "dnc" | null>(null);
  const [message, setMessage] = useState("");

  async function patch(body: Record<string, unknown>, label: typeof busy) {
    setBusy(label);
    setMessage("");
    const res = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setMessage(json.error ?? "Update failed.");
      return;
    }
    router.refresh();
  }

  async function makeDraft() {
    setBusy("draft");
    setMessage("");
    const res = await fetch(`/api/leads/${leadId}/draft`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "email" }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setMessage(json.error ?? "Draft failed.");
      return;
    }
    setDraft({ subject: json.subject, body: json.body });
  }

  async function requestSend() {
    if (!draft?.body) return;
    setBusy("send");
    setMessage("");
    const res = await fetch(`/api/leads/${leadId}/request-send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "email", subject: draft.subject ?? "", content: draft.body }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setMessage(json.error ?? "Could not request approval.");
      return;
    }
    setMessage(
      json.channelConnected
        ? "Approval requested. Once approved it will be sent on the connected channel."
        : "Approval requested. No email channel is connected yet, so approving stores it as an approved draft instead of sending.",
    );
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={current}
          onChange={(e) => {
            const next = e.target.value;
            setCurrent(next);
            patch({ status: next }, "status");
          }}
          className="input h-9 w-auto py-1 text-[13px]"
          aria-label="Lead status"
        >
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEAD_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {busy === "status" && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" />}

        <button
          onClick={makeDraft}
          disabled={!aiConfigured || busy !== null}
          className="btn-ghost"
          title={aiConfigured ? "Draft a message with the model" : "Connect an AI provider first"}
        >
          {busy === "draft" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Draft message
        </button>

        {!doNotContact && (
          <button
            onClick={() => patch({ doNotContact: true }, "dnc")}
            disabled={busy !== null}
            className="btn-quiet"
          >
            <Ban className="h-3.5 w-3.5" /> Do not contact
          </button>
        )}
        {doNotContact && (
          <span className="chip bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
            Blocked from outreach
          </span>
        )}
      </div>

      {message && <p className="text-[12px] text-muted dark:text-night-muted">{message}</p>}

      {draft && (
        <div className="rounded-xl border border-line p-3 dark:border-night-line">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
            Draft (not sent)
          </p>
          <input
            value={draft.subject ?? ""}
            onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
            className="input mb-2"
            placeholder="Subject"
          />
          <textarea
            value={draft.body ?? ""}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            rows={7}
            className="input"
          />
          <div className="mt-2 flex items-center gap-2">
            <button onClick={requestSend} disabled={busy !== null || doNotContact} className="btn-primary">
              {busy === "send" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Request approval to send
            </button>
            <span className="text-[11px] text-muted dark:text-night-muted">
              Nothing is sent without an approval.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
