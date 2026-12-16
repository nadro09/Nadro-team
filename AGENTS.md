# CHWIX AI — engineering notes

Agentic AI operating system for CHWIX Growth Agency. Next.js 15 (App Router) + TypeScript +
Tailwind + PostgreSQL (Drizzle ORM). The old static portfolio in `html/` is no longer served.

## Layout

- `src/app/(app)/*` — authenticated workspace: chat, projects, agents, tasks, approvals, CRM,
  pipeline, research, lead generation, inbox, follow-ups, proposals, creative, analytics,
  knowledge, files, integrations, models, admin, settings.
- `src/app/api/*` — chat (NDJSON stream), tasks, approvals, leads, files, research, export, auth.
- `src/lib/db/schema.ts` — 25 tables; every row is scoped by `orgId`.
- `src/lib/agent.ts` — agent presets, planner, step executor, run/usage accounting.
- `src/lib/tools.ts` — the real tool registry (`web_fetch`, `crm_*`, `kb_search`, `draft_message`,
  `request_send_message`, `export_leads_csv`, …). Tools return `{ ok, summary, data }` and a
  `blocked` reason when a capability is missing.
- `src/lib/crm.ts` — duplicate memory: domain/phone/name normalisation and the `new | duplicate |
  ambiguous` verdict. Nothing is written to the CRM without passing through it.
- `src/lib/ai.ts` — OpenAI-compatible provider client (env: `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`).
- `src/lib/web.ts` — SSRF-guarded page reader used by research and `web_fetch`.

## Conventions

- Server components by default. Mutations go through `"use server"` action files (async functions
  only — no exported constants) or the API routes above.
- Always `requireUser()` and filter by `user.orgId`. Owners/admins only for approvals, user
  management and demo-data cleanup.
- Outbound actions never happen directly: `request_send_message` creates an `approval_requests`
  row, and approval stores a real interaction only when the channel integration is connected.
- No invented data. Missing capability ⇒ explicit `blocked` result or an "not connected" notice.

## Checks

Run inside the app container:

    npx tsc --noEmit
    npm run check:agent      # stubbed provider: tool loop, usage, duplicate refusal
    curl -s localhost:3000/api/health

`scripts/seed.ts` creates the demo workspace (`owner@chwix.agency` / `chwix12345`) and CRM rows
tagged `source = demo_seed`; Admin → Demo data removes them. `.base44/preview-login.json` lets the
Base44 preview sign in with that account.
