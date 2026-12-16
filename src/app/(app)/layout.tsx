import { cookies } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { conversations } from "@/lib/db/schema";
import { requireUser, LOCALE_COOKIE } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import type { Locale } from "@/lib/i18n";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const jar = await cookies();
  const locale: Locale = jar.get(LOCALE_COOKIE)?.value === "ar" ? "ar" : "en";

  const convs = await db
    .select({ id: conversations.id, title: conversations.title, updatedAt: conversations.updatedAt })
    .from(conversations)
    .where(eq(conversations.orgId, user.orgId))
    .orderBy(desc(conversations.updatedAt))
    .limit(30);

  return (
    <AppShell
      user={{ name: user.name, email: user.email, role: user.role, orgName: user.orgName }}
      conversations={convs.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt.toISOString() }))}
      locale={locale}
    >
      {children}
    </AppShell>
  );
}
