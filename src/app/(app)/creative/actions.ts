"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { creativeAssets, knowledgeDocuments } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/audit";
import { AiRequestError, aiConfigured, chatComplete } from "@/lib/ai";

const CREATIVE_KINDS = [
  "ad_copy",
  "instagram",
  "landing_page",
  "video_script",
  "strategy",
] as const;

const briefSchema = z.object({
  kind: z.enum(CREATIVE_KINDS),
  channel: z.string().trim().max(120).default(""),
  title: z.string().trim().min(1, "Title is required").max(200),
  brief: z.string().trim().min(1, "Brief is required").max(8000),
});

const CREATIVE_GUIDES: Record<(typeof CREATIVE_KINDS)[number], string> = {
  ad_copy: "short ad copy with a headline, 2-3 body variants and a call to action",
  instagram: "an Instagram post: caption, hashtags and a note on the visual",
  landing_page: "a landing page outline: hero headline, subheadline, sections and CTA",
  video_script: "a video script with scene beats, voiceover lines and on-screen text",
  strategy: "a short campaign strategy: objective, audience, messaging pillars and channels",
};

export async function generateCreative(formData: FormData) {
  const user = await requireUser();
  const parsed = briefSchema.safeParse({
    kind: formData.get("kind"),
    channel: formData.get("channel") ?? "",
    title: formData.get("title"),
    brief: formData.get("brief"),
  });
  if (!parsed.success) {
    redirect(`/creative?error=${encodeURIComponent(
      parsed.error.issues[0]?.message ?? "Invalid brief",
    )}`);
  }
  const data = parsed.data;

  if (!aiConfigured()) {
    redirect(
      "/creative?ai=not_configured",
    );
  }

  const docs = await db
    .select({ title: knowledgeDocuments.title, content: knowledgeDocuments.content })
    .from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.orgId, user.orgId))
    .limit(20);

  const knowledge = docs.length
    ? docs
        .map((d) => `# ${d.title}\n${d.content.slice(0, 4000)}`)
        .join("\n\n---\n\n")
        .slice(0, 24000)
    : "No knowledge base documents are available. Stay generic and do not invent brand facts.";

  let result;
  try {
    result = await chatComplete({
      temperature: 0.6,
      maxTokens: 1800,
      messages: [
        {
          role: "system",
          content:
            "You are a senior agency copywriter. Write creative grounded ONLY in the provided knowledge base: never invent brand facts, client names, statistics or prices. If the knowledge base does not cover something, keep it general. Return plain text ready to paste into a brief.",
        },
        {
          role: "user",
          content: `Deliverable: ${CREATIVE_GUIDES[data.kind]}
Channel: ${data.channel || "unspecified"}
Title: ${data.title}
Brief:
${data.brief}

Knowledge base:
${knowledge}`,
        },
      ],
    });
  } catch (err) {
    if (err instanceof AiRequestError) {
      redirect(`/creative?ai=${encodeURIComponent(`Generation failed: ${err.message}`)}`);
    }
    throw err;
  }

  const content = result.content.trim();
  if (!content) {
    redirect(
      "/creative?ai=The%20AI%20provider%20returned%20an%20empty%20draft%2C%20so%20nothing%20was%20saved.",
    );
  }

  const [row] = await db
    .insert(creativeAssets)
    .values({
      orgId: user.orgId,
      kind: data.kind,
      title: data.title,
      brief: data.brief,
      content,
      channel: data.channel,
      createdBy: user.id,
    })
    .returning({ id: creativeAssets.id });

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "creative.generated",
    entity: "creative_asset",
    entityId: row.id,
    meta: { kind: data.kind, model: result.model },
  });

  revalidatePath("/creative");
  redirect(`/creative?ai=generated`);
}

export async function deleteCreative(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id") ?? "");
  if (!id.success) {
    redirect("/creative?error=Invalid%20asset");
  }

  await db
    .delete(creativeAssets)
    .where(and(eq(creativeAssets.id, id.data), eq(creativeAssets.orgId, user.orgId)));

  await logActivity({
    orgId: user.orgId,
    userId: user.id,
    action: "creative.deleted",
    entity: "creative_asset",
    entityId: id.data,
  });

  revalidatePath("/creative");
}