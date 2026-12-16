import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({
  children,
  className,
  as: As = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
}) {
  return <As className={cn("card-pad", className)}>{children}</As>;
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow ? (
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted dark:text-night-muted">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-sub max-w-2xl">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Badge({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <span className={cn("chip bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted", className)}>{children}</span>;
}

export function StatusPill({ status, className }: { status: string; className?: string }) {
  const tone = statusToneLocal(status);
  return <span className={cn("chip", tone, className)}>{status.replace(/_/g, " ")}</span>;
}

function statusToneLocal(status: string) {
  switch (status) {
    case "won":
    case "interested":
    case "completed":
    case "connected":
    case "approved":
    case "done":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300";
    case "lost":
    case "failed":
    case "error":
    case "rejected":
    case "do_not_contact":
      return "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300";
    case "running":
    case "pending":
    case "queued":
    case "awaiting_approval":
    case "negotiation":
    case "blocked":
      return "bg-chwix-soft text-ink dark:bg-chwix/20 dark:text-chwix";
    default:
      return "bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted";
  }
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="card-pad">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
        {label}
      </p>
      <p className="mt-1 font-display text-3xl">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted dark:text-night-muted">{hint}</p> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon ? <div className="mb-3 text-chwix-deep">{icon}</div> : null}
      <p className="font-display text-lg">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-sm text-muted dark:text-night-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn" | "error" | "success";
  title?: string;
  children: ReactNode;
}) {
  const tones = {
    info: "border-line bg-white/60 dark:border-night-line dark:bg-white/[0.03]",
    warn: "border-chwix/60 bg-chwix-soft/70 dark:border-chwix/40 dark:bg-chwix/10",
    error:
      "border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
    success:
      "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
  } as const;
  return (
    <div className={cn("rounded-2xl border px-4 py-3 text-sm", tones[tone])}>
      {title ? <p className="mb-1 font-semibold">{title}</p> : null}
      <div className="text-[13px] leading-6">{children}</div>
    </div>
  );
}

export function SectionTitle({ children, href }: { children: ReactNode; href?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
        {children}
      </h2>
      {href ? (
        <Link href={href} className="text-xs text-muted underline-offset-2 hover:underline dark:text-night-muted">
          View all
        </Link>
      ) : null}
    </div>
  );
}

export function Bar({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
      <div className="h-full rounded-full bg-chwix transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
