"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Check, Loader2, Search, UserPlus } from "lucide-react";

type Match = {
  companyId: string;
  leadId: string | null;
  name: string;
  website: string;
  phone: string;
  status: string | null;
  lastContactedAt: string | null;
  reason: string;
  confidence: number;
};

export function AddLeadForm() {
  const router = useRouter();
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [verdict, setVerdict] = useState<"new" | "duplicate" | "ambiguous" | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [message, setMessage] = useState("");
  const [override, setOverride] = useState(false);

  function readForm(form: HTMLFormElement) {
    const data = new FormData(form);
    return {
      name: String(data.get("name") ?? "").trim(),
      website: String(data.get("website") ?? "").trim(),
      phone: String(data.get("phone") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
      country: String(data.get("country") ?? "").trim(),
      city: String(data.get("city") ?? "").trim(),
      industry: String(data.get("industry") ?? "").trim(),
      contactName: String(data.get("contactName") ?? "").trim(),
    };
  }

  async function check(form: HTMLFormElement) {
    const payload = readForm(form);
    if (!payload.name) {
      setMessage("A company name is required to check for duplicates.");
      return;
    }
    setBusy("check");
    setMessage("");
    const res = await fetch("/api/leads/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setMessage(json.error ?? "Check failed.");
      return;
    }
    setVerdict(json.verdict);
    setMatches(json.matches ?? []);
    setMessage(
      json.verdict === "new"
        ? "No existing record — safe to save."
        : json.verdict === "duplicate"
          ? "Already in the CRM. It will not be saved again."
          : "Possible match — review before saving.",
    );
  }

  async function save(form: HTMLFormElement) {
    const payload = readForm(form);
    setBusy("save");
    setMessage("");
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, source: "manual", allowDuplicate: override }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setMessage(json.error ?? "Could not save the lead.");
      return;
    }
    if (json.created) {
      router.push(`/crm/leads/${json.leadId}`);
      return;
    }
    setVerdict(json.verdict);
    setMatches(json.matches ?? []);
    setMessage(
      json.verdict === "duplicate"
        ? "This company is already in the CRM — opening the existing record instead of duplicating it."
        : "Possible duplicate — tick the override box if you are sure it is a different company.",
    );
    if (json.verdict === "duplicate" && json.leadId) {
      router.push(`/crm/leads/${json.leadId}`);
    }
  }

  return (
    <form
      className="card-pad space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(e.currentTarget);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="name">
            Company name *
          </label>
          <input id="name" name="name" required className="input" placeholder="Al Noor Dental Clinic" />
        </div>
        <div>
          <label className="label" htmlFor="website">
            Website
          </label>
          <input id="website" name="website" className="input" placeholder="https://clinic.com" />
        </div>
        <div>
          <label className="label" htmlFor="phone">
            Phone
          </label>
          <input id="phone" name="phone" className="input" placeholder="+966 11 000 0000" />
        </div>
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input id="email" name="email" type="email" className="input" placeholder="hello@clinic.com" />
        </div>
        <div>
          <label className="label" htmlFor="contactName">
            Decision maker (if public)
          </label>
          <input id="contactName" name="contactName" className="input" placeholder="Dr. Sara" />
        </div>
        <div>
          <label className="label" htmlFor="country">
            Country
          </label>
          <input id="country" name="country" className="input" placeholder="Saudi Arabia" />
        </div>
        <div>
          <label className="label" htmlFor="city">
            City
          </label>
          <input id="city" name="city" className="input" placeholder="Riyadh" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="industry">
            Industry
          </label>
          <input id="industry" name="industry" className="input" placeholder="dental" />
        </div>
      </div>

      {matches.length > 0 && (
        <div className="rounded-xl border border-chwix/60 bg-chwix-soft/60 p-3 dark:border-chwix/30 dark:bg-chwix/10">
          <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold">
            <AlertTriangle className="h-3.5 w-3.5" /> {message}
          </p>
          <ul className="space-y-1">
            {matches.map((m) => (
              <li key={m.companyId} className="text-[12px]">
                {m.leadId ? (
                  <Link href={`/crm/leads/${m.leadId}`} className="underline underline-offset-2">
                    {m.name}
                  </Link>
                ) : (
                  m.name
                )}{" "}
                — {m.reason} · confidence {Math.round(m.confidence * 100)}%
                {m.status ? ` · status ${m.status.replace(/_/g, " ")}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!matches.length && message && (
        <p className="flex items-center gap-1.5 text-[12px] text-muted dark:text-night-muted">
          {verdict === "new" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : null}
          {message}
        </p>
      )}

      {verdict === "ambiguous" && (
        <label className="flex items-center gap-2 text-[12px] text-muted dark:text-night-muted">
          <input
            type="checkbox"
            checked={override}
            onChange={(e) => setOverride(e.target.checked)}
            className="h-3.5 w-3.5"
          />
          I reviewed the matches — this is a different company, save it anyway.
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={(e) => check(e.currentTarget.form!)}
          disabled={busy !== null}
          className="btn-ghost"
        >
          {busy === "check" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Check duplicates
        </button>
        <button type="submit" disabled={busy !== null} className="btn-primary">
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
          Save lead
        </button>
      </div>
    </form>
  );
}
