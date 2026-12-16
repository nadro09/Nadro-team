import Link from "next/link";
import { count, desc, eq } from "drizzle-orm";
import { FolderKanban, ListChecks, MessageSquare, Paperclip } from "lucide-react";
import { db } from "@/lib/db";
import { conversations, files, projects, tasks } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBody } from "@/components/page-body";
import { Card, EmptyState, PageHeader, SectionTitle } from "@/components/ui";
import { timeAgo } from "@/lib/utils";
import { createProject } from "./actions";

function countMap(rows: { projectId: string | null; total: number }[]) {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.projectId) map.set(row.projectId, Number(row.total));
  }
  return map;
}

export default async function ProjectsPage() {
  const user = await requireUser();

  const [projectRows, convCounts, taskCounts, fileCounts] = await Promise.all([
    db
      .select()
      .from(projects)
      .where(eq(projects.orgId, user.orgId))
      .orderBy(desc(projects.updatedAt)),
    db
      .select({ projectId: conversations.projectId, total: count() })
      .from(conversations)
      .where(eq(conversations.orgId, user.orgId))
      .groupBy(conversations.projectId),
    db
      .select({ projectId: tasks.projectId, total: count() })
      .from(tasks)
      .where(eq(tasks.orgId, user.orgId))
      .groupBy(tasks.projectId),
    db
      .select({ projectId: files.projectId, total: count() })
      .from(files)
      .where(eq(files.orgId, user.orgId))
      .groupBy(files.projectId),
  ]);

  const convMap = countMap(convCounts);
  const taskMap = countMap(taskCounts);
  const fileMap = countMap(fileCounts);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Workspace"
        title="Projects"
        subtitle="Group chats, tasks and files per client or initiative. Project instructions steer every agent run inside them."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section>
          <SectionTitle>All projects</SectionTitle>
          {projectRows.length === 0 ? (
            <EmptyState
              icon={<FolderKanban size={28} />}
              title="No projects yet"
              description="Create your first project to keep chats, tasks and files organized around one client or goal."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {projectRows.map((project) => (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="card block transition-shadow hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-lg text-ink dark:text-white">
                      {project.name}
                    </h3>
                  </div>
                  <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted dark:text-night-muted">
                    {project.description || "No description yet."}
                  </p>
                  <p className="mt-3 text-xs text-muted dark:text-night-muted">
                    Updated {timeAgo(project.updatedAt)}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="chip inline-flex items-center gap-1">
                      <MessageSquare size={12} /> {convMap.get(project.id) ?? 0} chats
                    </span>
                    <span className="chip inline-flex items-center gap-1">
                      <ListChecks size={12} /> {taskMap.get(project.id) ?? 0} tasks
                    </span>
                    <span className="chip inline-flex items-center gap-1">
                      <Paperclip size={12} /> {fileMap.get(project.id) ?? 0} files
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside>
          <SectionTitle>New project</SectionTitle>
          <Card>
            <form action={createProject} className="space-y-3">
              <div>
                <label htmlFor="project-name" className="label">
                  Name
                </label>
                <input
                  id="project-name"
                  name="name"
                  className="input"
                  placeholder="Acme launch campaign"
                  required
                  maxLength={120}
                />
              </div>
              <div>
                <label htmlFor="project-description" className="label">
                  Description
                </label>
                <textarea
                  id="project-description"
                  name="description"
                  rows={2}
                  className="input"
                  placeholder="What is this project about?"
                  maxLength={600}
                />
              </div>
              <div>
                <label htmlFor="project-instructions" className="label">
                  Instructions
                </label>
                <textarea
                  id="project-instructions"
                  name="instructions"
                  rows={4}
                  className="input"
                  placeholder="How should the agent behave inside this project?"
                  maxLength={8000}
                />
              </div>
              <button type="submit" className="btn btn-primary w-full">
                Create project
              </button>
              <p className="text-xs text-muted dark:text-night-muted">
                Instructions are injected into every chat started inside the project.
              </p>
            </form>
          </Card>
        </aside>
      </div>
    </PageBody>
  );
}