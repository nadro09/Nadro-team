import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { files } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail, ok } from "@/lib/api";
import { extractText, saveUpload } from "@/lib/extract";
import { logActivity } from "@/lib/audit";

const MAX_BYTES = 12 * 1024 * 1024;

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Expected a multipart upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail("No file was provided.");
  if (file.size > MAX_BYTES) return fail("Files must be 12 MB or smaller.", 413);

  const buffer = Buffer.from(await file.arrayBuffer());
  const extracted = await extractText(file.name, file.type, buffer);
  const storageKey = await saveUpload(file.name, buffer);
  const projectId = form.get("projectId");

  const [row] = await db
    .insert(files)
    .values({
      orgId: user.orgId,
      projectId: typeof projectId === "string" && projectId ? projectId : null,
      name: file.name.slice(0, 200),
      mime: file.type || "application/octet-stream",
      size: file.size,
      storageKey,
      extractedText: extracted.text,
      uploadedBy: user.id,
    })
    .returning();

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "file.uploaded",
    entity: "file",
    entityId: row.id,
    meta: { name: row.name, note: extracted.note },
  });

  return ok({ file: { id: row.id, name: row.name, note: extracted.note, chars: extracted.text.length } });
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const rows = await db
    .select()
    .from(files)
    .where(eq(files.orgId, user.orgId))
    .orderBy(desc(files.createdAt))
    .limit(100);
  return ok({ files: rows });
}
