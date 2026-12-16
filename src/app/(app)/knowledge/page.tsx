import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { BookOpen, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { knowledgeDocuments } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBody } from "@/components/page-body";
import { Badge, Card, EmptyState, Notice, PageHeader, SectionTitle, Stat } from "@/components/ui";
import { cn, timeAgo, titleCase } from "@/lib/utils";
import { KnowledgeEditor } from "@/components/knowledge-editor";
import { deleteKnowledgeDocument } from "./actions";

const CATEGORIES = ["brand", "services", "sales", "pricing", "general"] as const;

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const user = await requireUser();
  const { category } = await searchParams;
  const active = (CATEGORIES as readonly string[]).includes(category ?? "")
    ? (category as string)
    : null;

  const rows = active
    ? await db
        .select()
        .from(knowledgeDocuments)
        .where(
          and(
            eq(knowledgeDocuments.orgId, user.orgId),
            eq(knowledgeDocuments.category, active),
          ),
        )
        .orderBy(desc(knowledgeDocuments.updatedAt))
    : await db
        .select()
        .from(knowledgeDocuments)
        .where(eq(knowledgeDocuments.orgId, user.orgId))
        .orderBy(desc(knowledgeDocuments.updatedAt));

  return (
    <PageBody>
      <PageHeader
        eyebrow="Grounding"
        title="Knowledge base"
        subtitle="Facts your agents may quote. Keep it accurate and current."
      />

      <div className="space-y-4">
        <Notice tone="warn" title="Ground rule">
          Agents only quote prices and services found here — nothing is invented.
        </Notice>

        {!aiConfigured() ? (
          <Notice tone="info" title="AI is not connected">
            No AI provider is configured yet, so agents cannot use this knowledge in chat.
            Add an API key in <Link href="/models" className="font-semibold underline">Model settings</Link>.
          </Notice>
        ) : null}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Documents" value={rows.length} hint={active ? `filtered by ${active}` : "all categories"} />
        <Stat
          label="Categories"
          value={new Set(rows.map((row) => row.category)).size}
          hint="in the current view"
        />
        <Stat
          label="Words"
          value={rows.reduce((sum, row) => sum + row.content.split(/\s+/).length, 0).toLocaleString()}
          hint="grounded content"
        />
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          href="/knowledge"
          className={cn("chip", !active && "bg-chwix text-ink")}
        >
          All
        </Link>
        {CATEGORIES.map((item) => (
          <Link
            key={item}
            href={`/knowledge?category=${item}`}
            className={cn("chip", active === item && "bg-chwix text-ink")}
          >
            {titleCase(item)}
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section>
          <SectionTitle>Documents</SectionTitle>
          {rows.length === 0 ? (
            <EmptyState
              icon={<BookOpen size={28} />}
              title={active ? `No ${active} documents yet` : "No documents yet"}
              description="Add pricing, service descriptions and brand facts so agents answer with real information."
            />
          ) : (
            <div className="space-y-4">
              {rows.map((row) => (
                <Card key={row.id} as="article">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg text-ink dark:text-white">
                        {row.title}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge>{titleCase(row.category)}</Badge>
                        {row.tags.map((tag) => (
                          <Badge key={tag}>#{tag}</Badge>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <KnowledgeEditor
                        doc={{
                          id: row.id,
                          title: row.title,
                          category: row.category,
                          content: row.content,
                          tags: row.tags,
                        }}
                      />
                      <form action={deleteKnowledgeDocument}>
                        <input type="hidden" name="id" value={row.id} />
                        <button
                          type="submit"
                          className="btn btn-quiet"
                          aria-label={`Delete ${row.title}`}
                          title={`Delete ${row.title}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </form>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm text-muted dark:text-night-muted">
                    {row.content}
                  </p>
                  <p className="mt-3 text-xs text-muted dark:text-night-muted">
                    Updated {timeAgo(row.updatedAt)}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </section>

        <aside>
          <SectionTitle>New document</SectionTitle>
          <KnowledgeEditor />
          <p className="mt-3 text-xs text-muted dark:text-night-muted">
            Prefer small, focused documents — one service or one price list each. Agents
            retrieve the most relevant ones per question.
          </p>
        </aside>
      </div>
    </PageBody>
  );
}