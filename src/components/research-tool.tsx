"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Check, ExternalLink, Loader2, Radar, Save } from "lucide-react";

type Analysis = {
  ok: boolean;
  error?: string;
  url?: string;
  title?: string;
  description?: string;
  emails?: string[];
  phones?: string[];
  socials?: Record<string, string>;
  https?: boolean;
  hasViewport?: boolean;
  hasBooking?: boolean;
  copyrightYear?: number | null;
  generator?: string;
  excerpt?: string;
  domain?: string | null;
  gaps?: string[];
  matches?: { leadId: string | null; name: string; reason: string; confidence: number }[];
  verdict?: string;
};

export function ResearchTool() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<Analysis | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");

  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    setSaved(null);
    const res = await fetch("/api/research/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const json = await res.json();
    setBusy(false);
    setResult(json);
    if (json.title) setName(json.title.slice(0, 120));
  }

  async function save() {
    if (!result?.ok) return;
    setSaving(true);
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name || result.title || "Unknown company",
        website: result.url,
        phone: result.phones?.[0] ?? "",
        email: result.emails?.[0] ?? "",
        city,
        country,
        industry: "",
        source: "website_research",
        sourceUrl: result.url,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (json.created) {
      setSaved(json.leadId);
      router.refresh();
    } else if (json.leadId) {
      setSaved(json.leadId);
    } else {
      setSaved("duplicate");
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={analyze} className="card-pad flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <label className="label" htmlFor="url">
            Public website URL
          </label>
          <input
            id="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
            className="input"
            placeholder="https://clinic-website.com"
          />
        </div>
        <button className="btn-primary" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />}
          Analyze site
        </button>
      </form>

      {result && !result.ok && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {result.error ?? "The site could not be read."} — nothing was saved.
        </p>
      )}

      {result?.ok && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card-pad">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="font-display text-lg">{result.title || "Untitled page"}</h3>
              {result.url && (
                <a href={result.url} target="_blank" rel="noreferrer noopener" className="text-muted">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
            <p className="text-[13px] text-muted dark:text-night-muted">{result.description || "No meta description."}</p>
            <dl className="mt-3 space-y-1 text-[12px]">
              <Fact label="HTTPS" value={result.https ? "yes" : "no"} good={result.https} />
              <Fact label="Mobile viewport" value={result.hasViewport ? "yes" : "no"} good={result.hasViewport} />
              <Fact label="Booking CTA" value={result.hasBooking ? "found" : "none"} good={result.hasBooking} />
              <Fact label="Copyright year" value={String(result.copyrightYear ?? "not found")} />
              <Fact label="Platform" value={result.generator || "unknown"} />
              <Fact label="Emails" value={result.emails?.join(", ") || "none found"} />
              <Fact label="Phones" value={result.phones?.join(", ") || "none found"} />
            </dl>
            {Object.keys(result.socials ?? {}).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.entries(result.socials ?? {}).map(([k, v]) => (
                  <a
                    key={k}
                    href={v}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="chip bg-black/5 underline underline-offset-2 dark:bg-white/10"
                  >
                    {k}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="card-pad">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
                Digital gaps (confirmed from the page)
              </p>
              {result.gaps?.length ? (
                <ul className="space-y-1.5">
                  {result.gaps.map((gap) => (
                    <li key={gap} className="flex items-start gap-2 text-[13px]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-chwix-deep" />
                      {gap}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-[13px] text-muted dark:text-night-muted">
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> No obvious gaps detected on the page.
                </p>
              )}
              <p className="mt-3 text-[11px] text-muted dark:text-night-muted">
                These are observations from the page HTML, not opinions. Inference (e.g. lost revenue)
                is left to the research agent and marked as inference.
              </p>
            </div>

            {result.matches && result.matches.length > 0 && (
              <div className="rounded-xl border border-chwix/60 bg-chwix-soft/60 p-3 dark:border-chwix/30 dark:bg-chwix/10">
                <p className="mb-1 text-[12px] font-semibold">Already in the CRM</p>
                {result.matches.map((m) => (
                  <p key={`${m.name}-${m.confidence}`} className="text-[12px]">
                    {m.leadId ? (
                      <Link href={`/crm/leads/${m.leadId}`} className="underline underline-offset-2">
                        {m.name}
                      </Link>
                    ) : (
                      m.name
                    )}{" "}
                    — {m.reason} ({Math.round(m.confidence * 100)}%)
                  </p>
                ))}
              </div>
            )}

            <div className="card-pad space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
                Save to CRM
              </p>
              <input value={name} onChange={(e) => setName(e.target.value)} className="input" placeholder="Company name" />
              <div className="grid grid-cols-2 gap-2">
                <input value={city} onChange={(e) => setCity(e.target.value)} className="input" placeholder="City" />
                <input value={country} onChange={(e) => setCountry(e.target.value)} className="input" placeholder="Country" />
              </div>
              <button onClick={save} disabled={saving} className="btn-primary w-full">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save lead (duplicate-safe)
              </button>
              {saved && saved !== "duplicate" && (
                <p className="text-[12px] text-emerald-700 dark:text-emerald-300">
                  Saved.{" "}
                  <Link href={`/crm/leads/${saved}`} className="underline underline-offset-2">
                    Open the lead
                  </Link>
                </p>
              )}
              {saved === "duplicate" && (
                <p className="text-[12px] text-chwix-deep dark:text-chwix">
                  Not saved — this company already exists in the CRM.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div className="flex gap-2">
      <dt className="w-32 shrink-0 text-muted dark:text-night-muted">{label}</dt>
      <dd className={good === false ? "text-chwix-deep dark:text-chwix" : ""}>{value}</dd>
    </div>
  );
}
