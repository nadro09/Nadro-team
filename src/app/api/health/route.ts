import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiConfigured } from "@/lib/ai";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({
      ok: true,
      db: true,
      ai: aiConfigured(),
      time: new Date().toISOString(),
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        db: false,
        error: err instanceof Error ? err.message : "database unreachable",
      },
      { status: 503 },
    );
  }
}
