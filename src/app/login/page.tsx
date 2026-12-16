import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AuthForm } from "@/components/auth-form";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect("/chat");
  return (
    <main className="grid min-h-dvh md:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-white md:flex">
        <div className="absolute -end-24 -top-24 h-72 w-72 rounded-full bg-chwix/30 blur-3xl" />
        <div className="relative">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-chwix font-display text-xl font-bold text-ink">
              C
            </span>
            <span className="font-display text-lg">CHWIX AI</span>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="font-display text-4xl leading-tight">
            The operating system for an agency that runs on agents.
          </h1>
          <p className="mt-4 text-sm leading-6 text-white/70">
            Research markets, qualify leads, remember every conversation and keep a human in
            control of anything that leaves the platform.
          </p>
          <ul className="mt-8 space-y-2 text-sm text-white/80">
            <li>— Multi-agent task engine with real tools</li>
            <li>— CRM with duplicate memory</li>
            <li>— Approval gate on every outbound action</li>
          </ul>
        </div>
        <p className="relative text-xs text-white/40">
          CHWIX Growth Agency · Saudi Arabia · Qatar
        </p>
      </section>

      <section className="flex items-center justify-center bg-ivory px-6 py-12 dark:bg-night-bg">
        <div className="w-full max-w-sm">
          <div className="mb-8 md:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-chwix font-display text-xl font-bold text-ink">
              C
            </span>
          </div>
          <h2 className="font-display text-2xl">Sign in</h2>
          <p className="mb-6 mt-1 text-sm text-muted dark:text-night-muted">
            Continue to your agency workspace.
          </p>
          <AuthForm mode="login" />
          <p className="mt-6 rounded-xl border border-line bg-white/60 px-3 py-2 text-[11px] leading-5 text-muted dark:border-night-line dark:bg-white/[0.03] dark:text-night-muted">
            Seeded owner account: <span className="font-mono">owner@chwix.agency</span> /{" "}
            <span className="font-mono">chwix12345</span>
          </p>
        </div>
      </section>
    </main>
  );
}
