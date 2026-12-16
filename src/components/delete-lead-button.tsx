"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";

export function DeleteLeadButton({ leadId, name }: { leadId: string; name: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "Could not delete the lead.");
      return;
    }
    router.push("/crm");
    router.refresh();
  }

  if (!confirming) {
    return (
      <button onClick={() => setConfirming(true)} className="btn-quiet text-[12px]">
        <Trash2 className="h-3.5 w-3.5" /> Delete lead
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <span className="text-muted dark:text-night-muted">Delete {name} and its history?</span>
      <button onClick={remove} disabled={busy} className="btn-danger">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
        Confirm delete
      </button>
      <button onClick={() => setConfirming(false)} className="btn-quiet">
        Cancel
      </button>
      {error && <span className="text-red-600 dark:text-red-300">{error}</span>}
    </div>
  );
}
