"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, RotateCcw, Square, Loader2 } from "lucide-react";
import { StatusPill } from "@/components/ui";
import { cn, formatDateTime, titleCase } from "@/lib/utils";
import { Markdown } from "@/components/markdown";

export type WorkspaceTask = {
  id: string;
  title: string;
  goal: string;
  agentKey: string;
  status: string;
  progress: number;
  result: string;
  error: string;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceStep = {
  id: string;
  idx: number;
  title: string;
  tool: string;
  status: string;
  log: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type WorkspaceRun = {
  id: string;
  agentKey: string;
  model: string;
  status: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  startedAt: string;
  error: string;
};

export function TaskWorkspace({
  initialTask,
  initialSteps,
  initialRuns,
}: {
  initialTask: WorkspaceTask;
  initialSteps: WorkspaceStep[];
  initialRuns: WorkspaceRun[];
}) {
  const router = useRouter();
  const [task, setTask] = useState(initialTask);
  const [steps, setSteps] = useState(initialSteps);
  const [runs, setRuns] = useState(initialRuns);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const live = ["running", "queued", "paused"].includes(task.status);

  useEffect(() => {
    if (!live) {
      if (timer.current) clearInterval(timer.current);
      return;
    }
    timer.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/tasks/${task.id}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        setTask(json.task);
        setSteps(json.steps);
        setRuns(json.runs);
        if (!["running", "queued", "paused"].includes(json.task.status)) {
          if (timer.current) clearInterval(timer.current);
          router.refresh();
        }
      } catch {
        /* keep polling */
      }
    }, 2500);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [live, task.id, router]);

  async function act(action: "pause" | "resume" | "stop" | "retry") {
    setBusy(true);
    try {
      await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const res = await fetch(`/api/tasks/${task.id}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setTask(json.task);
        setSteps(json.steps);
        setRuns(json.runs);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="card-pad">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2">
              <StatusPill status={task.status} />
              <span className="chip bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted">
                {task.agentKey}
              </span>
            </div>
            <h2 className="font-display text-xl">{task.title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted dark:text-night-muted">{task.goal}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {task.status === "running" && (
              <button onClick={() => act("pause")} disabled={busy} className="btn-ghost">
                <Pause className="h-3.5 w-3.5" /> Pause
              </button>
            )}
            {(task.status === "paused" || task.status === "failed") && (
              <button onClick={() => act("resume")} disabled={busy} className="btn-primary">
                <Play className="h-3.5 w-3.5" /> Resume
              </button>
            )}
            {["failed", "completed"].includes(task.status) && (
              <button onClick={() => act("retry")} disabled={busy} className="btn-ghost">
                <RotateCcw className="h-3.5 w-3.5" /> Retry failed steps
              </button>
            )}
            {live && (
              <button onClick={() => act("stop")} disabled={busy} className="btn-danger">
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
            )}
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-[11px] text-muted dark:text-night-muted">
            <span>Progress</span>
            <span>{task.progress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
            <div className="h-full rounded-full bg-chwix transition-all" style={{ width: `${task.progress}%` }} />
          </div>
        </div>

        {task.error && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {task.error}
          </p>
        )}
        {task.status === "running" && (
          <p className="mt-3 flex items-center gap-2 text-[12px] text-muted dark:text-night-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> The agent is executing steps — this page
            refreshes itself.
          </p>
        )}
      </div>

      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted dark:text-night-muted">
          Execution log
        </h3>
        <div className="space-y-2">
          {steps.length === 0 && (
            <p className="card px-4 py-6 text-sm text-muted dark:text-night-muted">
              No steps yet. The planner writes them as soon as the run starts.
            </p>
          )}
          {steps.map((step) => (
            <div key={step.id} className="card px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-black/5 text-[10px] font-semibold dark:bg-white/10">
                  {step.idx}
                </span>
                <span className="text-[13px] font-medium">{step.title}</span>
                <span className="font-mono text-[10px] text-muted dark:text-night-muted">
                  {step.tool}
                </span>
                <StatusPill status={step.status} className="ms-auto" />
              </div>
              {step.log && (
                <p
                  className={cn(
                    "mt-1.5 whitespace-pre-wrap ps-7 text-[12px] leading-5",
                    step.status === "failed"
                      ? "text-red-600 dark:text-red-300"
                      : "text-muted dark:text-night-muted",
                  )}
                >
                  {step.log}
                </p>
              )}
              {step.finishedAt && (
                <p className="mt-1 ps-7 text-[10px] text-muted/70 dark:text-night-muted/70">
                  finished {formatDateTime(step.finishedAt)}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {task.result && (
        <section>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted dark:text-night-muted">
            Final report
          </h3>
          <div className="card-pad">
            <Markdown text={task.result} />
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted dark:text-night-muted">
          Runs
        </h3>
        <div className="table-wrap">
          <table className="table-base">
            <thead>
              <tr>
                <th>Agent</th>
                <th>Model</th>
                <th>Status</th>
                <th>Tokens</th>
                <th>Cost</th>
                <th>Started</th>
              </tr>
            </thead>
            <tbody>
              {runs.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-muted dark:text-night-muted">
                    No run recorded yet.
                  </td>
                </tr>
              )}
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>{titleCase(run.agentKey)}</td>
                  <td className="font-mono text-[11px]">{run.model || "—"}</td>
                  <td>
                    <StatusPill status={run.status} />
                  </td>
                  <td>
                    {run.tokensIn}/{run.tokensOut}
                  </td>
                  <td>${run.costUsd.toFixed(4)}</td>
                  <td className="whitespace-nowrap text-[12px]">{formatDateTime(run.startedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
