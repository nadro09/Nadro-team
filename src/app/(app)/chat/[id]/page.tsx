import { and, asc, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { conversations, messages, projects } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { getModelOptions } from "@/lib/models";
import { aiConfigured } from "@/lib/ai";
import { ChatView } from "@/components/chat-view";

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [conv] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.orgId, user.orgId)))
    .limit(1);
  if (!conv) notFound();

  const [rows, projectRows, models] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(asc(messages.createdAt)),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.orgId, user.orgId))
      .orderBy(desc(projects.updatedAt))
      .limit(50),
    getModelOptions(user.orgId),
  ]);

  let projectName: string | null = null;
  if (conv.projectId) {
    const [p] = await db
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, conv.projectId))
      .limit(1);
    projectName = p?.name ?? null;
  }

  return (
    <ChatView
      conversationId={conv.id}
      initialMessages={rows.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        meta: m.meta as { toolTrace?: { name: string; summary: string; ok: boolean }[] } | null,
      }))}
      projectId={conv.projectId}
      projectName={projectName}
      projects={projectRows}
      models={models}
      aiConfigured={aiConfigured()}
    />
  );
}
