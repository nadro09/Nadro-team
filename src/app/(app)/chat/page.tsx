import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { conversations, messages, projects } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { getModelOptions } from "@/lib/models";
import { aiConfigured } from "@/lib/ai";
import { ChatView } from "@/components/chat-view";

export default async function NewChatPage() {
  const user = await requireUser();
  const [projectRows, models] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.orgId, user.orgId))
      .orderBy(desc(projects.updatedAt))
      .limit(50),
    getModelOptions(user.orgId),
  ]);

  return (
    <ChatView
      conversationId={null}
      initialMessages={[]}
      projectId={null}
      projectName={null}
      projects={projectRows}
      models={models}
      aiConfigured={aiConfigured()}
    />
  );
}
