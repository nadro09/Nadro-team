"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Play } from "lucide-react";

const AGENTS = [
  { key: "main", label: "Main Agent — plans and delegates" },
  { key: "research", label: "Market Research Agent" },
  { key: "leadgen", label: "Lead Generation Agent" },
  { key: "sales", label: "Sales Agent" },
  { key: "comms", label: "Communication Agent" },
  { key: "analytics", label: "Analytics Agent" },
  { key: "proposal", label: "Proposal Agent" },
  { key: "creative", label: "Creative Agent" },
];

export function NewTaskForm({
  projects,
  aiConfigured,
}: {
  projects: { id: string; name: string }[];
  aiConfigured: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: form.get("title"),
        goal: form.get("goal"),
        agentKey: form.get("agentKey"),
        projectId: form.get("projectId") || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Could not create the task.");
      setBusy(false);
      return;
    }
    router.push(`/tasks/${json.task.id}`);
  }

  return (
    <form onSubmit={submit} className="card-pad space-y-3">
      <div>
        <label className="label" htmlFor="title">
          Task title
        </label>
        <input id="title" name="title" required className="input" placeholder="Research 20 dental clinics in Doha" />
      </div>
      <div>
        <label className="label" htmlFor="goal">
          Goal for the agent
        </label>
        <textarea
          id="goal"
          name="goal"
          required
          rows={3}
          className="input"
          placeholder="Find clinics with outdated websites, check them against the CRM, and save the qualified ones with their source URLs."
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="agentKey">
            Agent
          </label>
          <select id="agentKey" name="agentKey" className="input" defaultValue="main">
            {AGENTS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="projectId">
            Project
          </label>
          <select id="projectId" name="projectId" className="input" defaultValue="">
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && <p className="text-[12px] text-red-600 dark:text-red-300">{error}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy || !aiConfigured} className="btn-primary">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          Run task
        </button>
        {!aiConfigured && (
          <span className="text-[12px] text-muted dark:text-night-muted">
            No AI provider connected — the planner cannot run.
          </span>
        )}
      </div>
    </form>
  );
}
