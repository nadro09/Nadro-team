import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import {
  FolderKanban,
  ListChecks,
  MessageSquare,
  Paperclip,
  PencilLine,
} from "lucide-react";
import { db } from "@/lib/db";
import { conversations, files, projects, tasks } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBody } from "@/components/page-body";
import { Bar, Card, EmptyState, Notice, PageHeader, SectionTitle, StatusPill } from "@/components/ui";
import { formatDateTime, timeAgo } from "@/lib/utils";
import { updateProject } from "../actions";

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;

  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.orgId, user.orgId)))
    .limit(1);
  if (!project) notFound();

  const [convRows, taskRows, fileRows] = await Promise.all([
    db
      .select()
      .from(conversations)
      .where(and(eq(conversations.projectId, id), eq(conversations.orgId, user.orgId)))
      .orderBy(desc(conversations.updatedAt))
      .limit(20),
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.projectId, id), eq(tasks.orgId, user.orgId)))
      .orderBy(desc(tasks.createdAt))
      .limit(20),
    db
      .select()
      .from(files)
      .where(and(eq(files.projectId, id), eq(files.orgId, user.orgId)))
      .orderBy(desc(files.createdAt))
      .limit(20),
  ]);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Project"
        title={project.name}
        subtitle={project.description || undefined}
        actions={
          <>
            <Link href="/chat" className="btn btn-primary">
              <MessageSquare size={15} /> Start a chat in this project
            </Link>
            <Link href="/files" className="btn btn-ghost">
              <Paperclip size={15} /> Upload a file
            </Link>
          </>
        }
      />

      <div className="space-y-4">
        {!aiConfigured() ? (
          <Notice tone="warn" title="AI is not connected">
            No AI provider is configured yet, so chats and tasks cannot run. Add an API key
            in <Link href="/models" className="font-semibold underline">Model settings</Link> first.
          </Notice>
        ) : null}

        <Notice tone="info" title="Project instructions">
          These instructions are injected into every chat started inside this project, so the
          agent follows them automatically.
        </Notice>

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <section>
              <SectionTitle>Conversations in this project</SectionTitle>
              {convRows.length === 0 ? (
                <EmptyState
                  icon={<MessageSquare size={26} />}
                  title="No chats yet"
                  description="Start a conversation with this project selected to keep it scoped here."
                  action={
                    <Link href="/chat" className="btn btn-primary">
                      Start a chat
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-2">
                  {convRows.map((conv) => (
                    <Link
                      key={conv.id}
                      href={`/chat/${conv.id}`}
                      className="card flex items-center justify-between gap-4 transition-shadow hover:shadow-md"
                    >
                      <span className="truncate font-medium text-ink dark:text-white">
                        {conv.title}
                      </span>
                      <span className="shrink-0 text-xs text-muted dark:text-night-muted">
                        {timeAgo(conv.updatedAt)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section>
              <SectionTitle>Tasks</SectionTitle>
              {taskRows.length === 0 ? (
                <EmptyState
                  icon={<ListChecks size={26} />}
                  title="No tasks yet"
                  description="Agent tasks created for this project will appear here with their live status."
                />
              ) : (
                <div className="space-y-2">
                  {taskRows.map((task) => (
                    <Link
                      key={task.id}
                      href={`/tasks/${task.id}`}
                      className="card block transition-shadow hover:shadow-md"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate font-medium text-ink dark:text-white">
                          {task.title}
                        </span>
                        <StatusPill status={task.status} />
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <Bar value={task.progress} />
                        <span className="shrink-0 text-xs text-muted dark:text-night-muted">
                          {task.progress}%
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section>
              <SectionTitle>Files</SectionTitle>
              {fileRows.length === 0 ? (
                <EmptyState
                  icon={<Paperclip size={26} />}
                  title="No files yet"
                  description="Upload documents to this project so agents can read them."
                  action={
                    <Link href="/files" className="btn btn-ghost">
                      Upload a file
                    </Link>
                  }
                />
              ) : (
                <div className="table-wrap">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Size</th>
                        <th>Extracted</th>
                        <th>Uploaded</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {fileRows.map((file) => (
                        <tr key={file.id}>
                          <td className="max-w-[16rem] truncate font-medium">{file.name}</td>
                          <td>{formatBytes(file.size)}</td>
                          <td>{file.extractedText.length.toLocaleString()} chars</td>
                          <td>{formatDateTime(file.createdAt)}</td>
                          <td>
                            <a
                              href={`/api/files/${file.id}/download`}
                              className="btn btn-quiet"
                            >
                              Download
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-6">
            <section>
              <SectionTitle>
                <span className="inline-flex items-center gap-1.5">
                  <PencilLine size={13} /> Project settings
                </span>
              </SectionTitle>
              <Card>
                <form action={updateProject} className="space-y-3">
                  <input type="hidden" name="id" value={project.id} />
                  <div>
                    <label htmlFor="p-name" className="label">
                      Name
                    </label>
                    <input
                      id="p-name"
                      name="name"
                      className="input"
                      defaultValue={project.name}
                      required
                      maxLength={120}
                    />
                  </div>
                  <div>
                    <label htmlFor="p-description" className="label">
                      Description
                    </label>
                    <textarea
                      id="p-description"
                      name="description"
                      rows={2}
                      className="input"
                      defaultValue={project.description}
                      maxLength={600}
                    />
                  </div>
                  <div>
                    <label htmlFor="p-instructions" className="label">
                      Instructions
                    </label>
                    <textarea
                      id="p-instructions"
                      name="instructions"
                      rows={8}
                      className="input"
                      defaultValue={project.instructions}
                      placeholder="Tone, rules, scope, things to avoid…"
                      maxLength={8000}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary w-full">
                    Save changes
                  </button>
                </form>
              </Card>
            </section>

            <p className="text-xs text-muted dark:text-night-muted">
              <FolderKanban className="mr-1 inline" size={12} />
              Created {formatDateTime(project.createdAt)} · Updated{" "}
              {formatDateTime(project.updatedAt)}
            </p>
          </aside>
        </div>
      </div>
    </PageBody>
  );
}