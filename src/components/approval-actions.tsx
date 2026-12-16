"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";

export function ApprovalActions({ id, disabled }: { id: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [message, setMessage] = useState("");

  async function decide(decision: "approve" | "reject") {
    setBusy(decision);
    setMessage("");
    const res = await fetch(`/api/approvals/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setMessage(json.error ?? "Could not record the decision.");
      return;
    }
    setMessage(json.outcome ?? "Decision recorded.");
    router.refresh();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => decide("approve")}
          disabled={disabled || busy !== null}
          className="btn-primary"
        >
          {busy === "approve" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Approve
        </button>
        <button
          onClick={() => decide("reject")}
          disabled={disabled || busy !== null}
          className="btn-danger"
        >
          {busy === "reject" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
          Reject
        </button>
      </div>
      {message && <p className="mt-2 text-[11px] text-muted dark:text-night-muted">{message}</p>}
    </div>
  );
}
