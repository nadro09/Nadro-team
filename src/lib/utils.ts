import clsx, { type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function formatDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)}`;
}

export function timeAgo(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const diff = Date.now() - d.getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return d.toISOString().slice(0, 10);
}

export function money(value: number) {
  return `$${value.toFixed(value < 0.1 ? 4 : 2)}`;
}

export const LEAD_STATUSES = [
  "new",
  "researched",
  "ready_to_contact",
  "contacted",
  "follow_up_due",
  "replied",
  "interested",
  "meeting_booked",
  "proposal_sent",
  "negotiation",
  "won",
  "lost",
  "do_not_contact",
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABEL: Record<string, string> = {
  new: "New lead",
  researched: "Researched",
  ready_to_contact: "Ready to contact",
  contacted: "Contacted",
  follow_up_due: "Follow-up due",
  replied: "Replied",
  interested: "Interested",
  meeting_booked: "Meeting booked",
  proposal_sent: "Proposal sent",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
  do_not_contact: "Do not contact",
};

export const PIPELINE_STAGES = LEAD_STATUSES.filter(
  (s) => !["do_not_contact", "lost"].includes(s),
);

export function statusTone(status: string) {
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
      return "bg-chwix-soft text-ink dark:bg-chwix/20 dark:text-chwix";
    default:
      return "bg-black/5 text-muted dark:bg-white/10 dark:text-night-muted";
  }
}

export function titleCase(value: string) {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
