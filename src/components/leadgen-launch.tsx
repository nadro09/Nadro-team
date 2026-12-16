"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

export function LeadgenLaunch({ aiConfigured }: { aiConfigured: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [market, setMarket] = useState("dental clinics");
  const [country, setCountry] = useState("Saudi Arabia");
  const [city, setCity] = useState("Riyadh");
  const [count, setCount] = useState(20);

  async function launch(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const goal = `Find ${count} ${market} in ${city}, ${country} using public websites.
For each company: read its website, record published phone/email/social profiles and the source URL, and check the CRM for duplicates before saving.
Do not save a company that already exists. Report how many were found, how many were new, and how many were rejected as duplicates.`;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `Lead generation — ${market} in ${city}`,
        goal,
        agentKey: "leadgen",
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? "Could not start the run.");
      return;
    }
    router.push(`/tasks/${json.task.id}`);
  }

  return (
    <form onSubmit={launch} className="card-pad space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="market">
            Market / industry
          </label>
          <input id="market" value={market} onChange={(e) => setMarket(e.target.value)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="count">
            How many companies
          </label>
          <input
            id="count"
            type="number"
            min={1}
            max={100}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="city">
            City
          </label>
          <input id="city" value={city} onChange={(e) => setCity(e.target.value)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="country">
            Country
          </label>
          <select id="country" value={country} onChange={(e) => setCountry(e.target.value)} className="input">
            <option>Saudi Arabia</option>
            <option>Qatar</option>
            <option>United Arab Emirates</option>
            <option>Kuwait</option>
            <option>Bahrain</option>
            <option>Oman</option>
          </select>
        </div>
      </div>
      {error && <p className="text-[12px] text-red-600 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={busy || !aiConfigured}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Launch lead generation
        </button>
        <span className="text-[11px] text-muted dark:text-night-muted">
          Duplicate checking runs before every save. Live web search needs SEARCH_API_KEY; without it
          the agent can still read sites you give it directly.
        </span>
      </div>
    </form>
  );
}
