"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Something went wrong.");
        setBusy(false);
        return;
      }
      router.push("/chat");
      router.refresh();
    } catch {
      setError("Network error — please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === "register" && (
        <div>
          <label className="label" htmlFor="orgName">
            Organisation
          </label>
          <input id="orgName" name="orgName" required className="input" placeholder="CHWIX Growth Agency" />
        </div>
      )}
      {mode === "register" && (
        <div>
          <label className="label" htmlFor="name">
            Your name
          </label>
          <input id="name" name="name" required className="input" placeholder="Amina Benali" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="email">
          Work email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="input"
          placeholder="you@agency.com"
          defaultValue={mode === "login" ? "owner@chwix.agency" : ""}
        />
      </div>
      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          className="input"
          placeholder="••••••••"
          defaultValue={mode === "login" ? "chwix12345" : ""}
        />
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </p>
      )}

      <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
        {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create workspace"}
      </button>

      <p className="text-center text-[13px] text-muted dark:text-night-muted">
        {mode === "login" ? (
          <>
            New here?{" "}
            <Link href="/register" className="font-medium text-ink underline decoration-chwix decoration-2 underline-offset-2 dark:text-night-ink">
              Create a workspace
            </Link>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-ink underline decoration-chwix decoration-2 underline-offset-2 dark:text-night-ink">
              Sign in
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
