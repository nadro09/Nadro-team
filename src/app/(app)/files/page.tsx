import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Paperclip, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { files, projects } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { PageBody } from "@/components/page-body";
import { EmptyState, PageHeader, SectionTitle, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";
import { FileUpload } from "@/components/file-upload";
import { deleteFile } from "./actions";

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function FilesPage() {
  const user = await requireUser();

  const [rows, projectRows] = await Promise.all([
    db
      .select({
        id: files.id,
        name: files.name,
        mime: files.mime,
        size: files.size,
        extractedText: files.extractedText,
        createdAt: files.createdAt,
        projectId: files.projectId,
        projectName: projects.name,
      })
      .from(files)
      .leftJoin(projects, eq(projects.id, files.projectId))
      .where(eq(files.orgId, user.orgId))
      .orderBy(desc(files.createdAt))
      .limit(100),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(eq(projects.orgId, user.orgId))
      .orderBy(desc(projects.updatedAt)),
  ]);

  const totalChars = rows.reduce((sum, row) => sum + row.extractedText.length, 0);
  const extractedCount = rows.filter((row) => row.extractedText.length > 0).length;

  return (
    <PageBody>
      <PageHeader
        eyebrow="Workspace"
        title="Files"
        subtitle="Documents you upload are text-extracted so agents can search and quote them."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Files" value={rows.length} hint="most recent 100 shown" />
            <Stat label="Text extracted" value={extractedCount} hint="files with readable text" />
            <Stat label="Characters" value={totalChars.toLocaleString()} hint="available to agents" />
          </div>

          <section>
            <SectionTitle>All files</SectionTitle>
            {rows.length === 0 ? (
              <EmptyState
                icon={<Paperclip size={28} />}
                title="No files yet"
                description="Upload a document to make its content available to your agents in chat."
              />
            ) : (
              <div className="table-wrap">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Size</th>
                      <th>Project</th>
                      <th>Uploaded</th>
                      <th>Extracted</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td className="max-w-[14rem] truncate font-medium">{row.name}</td>
                        <td className="max-w-[10rem] truncate text-muted dark:text-night-muted">
                          {row.mime || "—"}
                        </td>
                        <td>{formatBytes(row.size)}</td>
                        <td>
                          {row.projectId ? (
                            <Link
                              href={`/projects/${row.projectId}`}
                              className="underline-offset-2 hover:underline"
                            >
                              {row.projectName}
                            </Link>
                          ) : (
                            <span className="text-muted dark:text-night-muted">—</span>
                          )}
                        </td>
                        <td>{formatDateTime(row.createdAt)}</td>
                        <td>
                          {row.extractedText.length > 0
                            ? `${row.extractedText.length.toLocaleString()} chars`
                            : "—"}
                        </td>
                        <td>
                          <div className="flex items-center gap-1">
                            <a
                              href={`/api/files/${row.id}/download`}
                              className="btn btn-quiet"
                            >
                              Download
                            </a>
                            <form action={deleteFile}>
                              <input type="hidden" name="id" value={row.id} />
                              <button
                                type="submit"
                                className="btn btn-quiet"
                                aria-label={`Delete ${row.name}`}
                                title={`Delete ${row.name}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside>
          <SectionTitle>Upload</SectionTitle>
          <FileUpload projects={projectRows} />
        </aside>
      </div>
    </PageBody>
  );
}