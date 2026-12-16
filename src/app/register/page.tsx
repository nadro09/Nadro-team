import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AuthForm } from "@/components/auth-form";

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect("/chat");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ivory px-6 py-12 dark:bg-night-bg">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-chwix font-display text-xl font-bold text-ink">
            C
          </span>
          <span className="font-display text-lg">CHWIX AI</span>
        </div>
        <h1 className="font-display text-2xl">Create your workspace</h1>
        <p className="mb-6 mt-1 text-sm text-muted dark:text-night-muted">
          One workspace per agency. You become the owner and can invite the team later.
        </p>
        <AuthForm mode="register" />
      </div>
    </main>
  );
}
