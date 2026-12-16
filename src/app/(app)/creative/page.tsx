import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Sparkles, Trash2, Wand2 } from "lucide-react";
import { db } from "@/lib/db";
import { creativeAssets } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth";
import { aiConfigured } from "@/lib/ai";
import { PageBody } from "@/components/page-body";
import { Badge, Card, EmptyState, Notice, PageHeader } from "@/components/ui";
import { formatDate, titleCase } from "@/lib/utils";
import { deleteCreative, generateCreative } from "./actions";
import { CopyButton } from "./copy-button";

const CREATIVE_KINDS = [
  "ad_copy",
  "instagram",
  "landing_page",
  "video_script",
  "strategy",
] as const;

export const metadata = { title: "Creative Studio · CHWIX AI" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CreativePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const error = one(params.error);
  const aiMessage = one(params.ai);

  const assets = await db
    .select()
    .from(creativeAssets)
    .where(eq(creativeAssets.orgId, user.orgId))
    .orderBy(desc(creativeAssets.createdAt))
    .limit(60);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Creative Studio"
        title="Creative Studio"
        subtitle="Generate ad copy, social posts, landing pages, video scripts and strategy from your knowledge base."
      />

      {error ? (
        <div className="mb-4">
          <Notice tone="error" title="Something went wrong">
            {error}
          </Notice>
        </div>
      ) : null}
      {aiMessage === "generated" ? (
        <div className="mb-4">
          <Notice tone="success" title="Generated">
            New asset saved to your library below. Review it before publishing.
          </Notice>
        </div>
      ) : null}
      {aiMessage && aiMessage !== "generated" ? (
        <div className="mb-4">
          <Notice tone="warn" title="Generation unavailable">
            {aiMessage}{" "}
            <Link href="/models" className="underline">
              Go to Model settings
            </Link>
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card as="section">
          <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
            <Sparkles size={17} className="text-chwix-deep" /> New brief
          </h2>

          {!aiConfigured() ? (
            <div className="mb-4">
              <Notice tone="warn" title="No AI provider connected">
                Generation is disabled until a model is configured. Nothing will be produced from
                this form.{" "}
                <Link href="/models" className="underline">
                  Add an AI provider key in Model settings
                </Link>
                . You can still save briefs as drafts after configuration.
              </Notice>
            </div>
          ) : null}

          <form action={generateCreative} className="space-y-3">
            <div>
              <label className="label" htmlFor="c-kind">
                Kind
              </label>
              <select id="c-kind" name="kind" className="input" defaultValue="ad_copy">
                {CREATIVE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {titleCase(kind)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="c-channel">
                Channel
              </label>
              <input
                id="c-channel"
                name="channel"
                maxLength={120}
                className="input"
                placeholder="Instagram, Google Ads, web…"
              />
            </div>
            <div>
              <label className="label" htmlFor="c-title">
                Title
              </label>
              <input
                id="c-title"
                name="title"
                required
                maxLength={200}
                className="input"
                placeholder="Summer sale — Instagram"
              />
            </div>
            <div>
              <label className="label" htmlFor="c-brief">
                Brief
              </label>
              <textarea
                id="c-brief"
                name="brief"
                required
                rows={6}
                maxLength={8000}
                className="input"
                placeholder="What is this creative for? Audience, tone, must-include details…"
              />
            </div>
            <button
              type="submit"
              className={aiConfigured() ? "btn-accent w-full" : "btn-ghost w-full"}
            >
              <Wand2 size={15} /> Generate
            </button>
          </form>
        </Card>

        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted dark:text-night-muted">
            Saved assets ({assets.length})
          </h2>
          {assets.length === 0 ? (
            <EmptyState
              icon={<Sparkles size={28} />}
              title="No creative saved yet"
              description="Generated assets appear here. You can copy them to your clipboard or delete them."
            />
          ) : (
            <div className="space-y-4">
              {assets.map((asset) => (
                <Card as="article" key={asset.id}>
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base">{asset.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge>{titleCase(asset.kind)}</Badge>
                        {asset.channel ? <Badge>{asset.channel}</Badge> : null}
                        <Badge>{formatDate(asset.createdAt)}</Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <CopyButton text={asset.content} />
                      <form action={deleteCreative}>
                        <input type="hidden" name="id" value={asset.id} />
                        <button type="submit" className="btn-danger" title="Delete asset">
                          <Trash2 size={14} /> Delete
                        </button>
                      </form>
                    </div>
                  </div>
                  <p className="mb-3 text-xs text-muted dark:text-night-muted">{asset.brief}</p>
                  <div className="prose-chat max-w-none whitespace-pre-wrap text-sm leading-6">
                    {asset.content}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageBody>
  );
}