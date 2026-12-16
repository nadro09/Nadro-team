import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { files } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth";
import { fail } from "@/lib/api";
import { readUpload } from "@/lib/extract";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return fail("Sign in first.", 401);
  const { id } = await params;
  const [row] = await db
    .select()
    .from(files)
    .where(and(eq(files.id, id), eq(files.orgId, user.orgId)))
    .limit(1);
  if (!row) return fail("File not found.", 404);
  try {
    const buffer = await readUpload(row.storageKey);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": row.mime || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(row.name)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return fail("The stored file is missing on disk.", 410);
  }
}
