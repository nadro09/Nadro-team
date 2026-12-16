import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, pool } from "../src/lib/db";
import {
  activityLogs,
  agentRuns,
  approvalRequests,
  companies,
  contacts,
  followUps,
  interactions,
  integrations,
  knowledgeDocuments,
  leads,
  modelConfigs,
  organizations,
  projects,
  taskSteps,
  tasks,
  users,
} from "../src/lib/db/schema";
import { ensureAgents } from "../src/lib/agent";
import { INTEGRATION_PROVIDERS } from "../src/lib/integrations";
import { normalizeDomain, normalizeName, normalizePhone } from "../src/lib/normalize";
import { scoreLead } from "../src/lib/scoring";

const DEMO = "demo_seed";

async function main() {
  const existing = await db.select().from(organizations).where(eq(organizations.slug, "chwix")).limit(1);
  if (existing.length) {
    console.log("Seed skipped — CHWIX workspace already exists.");
    await pool.end();
    return;
  }

  const [org] = await db
    .insert(organizations)
    .values({ name: "CHWIX Growth Agency", slug: "chwix" })
    .returning();

  const passwordHash = await bcrypt.hash("chwix12345", 10);
  const [owner] = await db
    .insert(users)
    .values([
      {
        orgId: org.id,
        email: "owner@chwix.agency",
        name: "CHWIX Owner",
        role: "owner",
        passwordHash,
      },
      {
        orgId: org.id,
        email: "strategist@chwix.agency",
        name: "Nadia Strategist",
        role: "member",
        passwordHash,
      },
    ])
    .returning();

  await ensureAgents(org.id);
  await db.insert(integrations).values(INTEGRATION_PROVIDERS.map((p) => ({ orgId: org.id, provider: p.key })));

  await db.insert(modelConfigs).values([
    { orgId: org.id, provider: "openai", model: "gpt-4o-mini", label: "GPT-4o mini", isDefault: true, purpose: "chat" },
    { orgId: org.id, provider: "openai", model: "gpt-4o", label: "GPT-4o", purpose: "analysis" },
    { orgId: org.id, provider: "anthropic", model: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", purpose: "writing" },
  ]);

  const [project] = await db
    .insert(projects)
    .values({
      orgId: org.id,
      name: "CHWIX Growth Agency",
      description: "Agency strategy, offers, sales scripts and campaign reports.",
      instructions:
        "Always check the knowledge base before quoting a service or price. Write in the client's language.",
      createdBy: owner.id,
    })
    .returning();

  await db.insert(projects).values({
    orgId: org.id,
    name: "Qatar dental expansion",
    description: "Market research and lead generation for dental clinics in Doha.",
    instructions: "Focus on clinics with weak or outdated websites and active Instagram accounts.",
    createdBy: owner.id,
  });

  await db.insert(knowledgeDocuments).values([
    {
      orgId: org.id,
      title: "Brand voice",
      category: "brand",
      content:
        "CHWIX Growth Agency speaks plainly and confidently. Short sentences, concrete numbers, no hype.\n\nArabic: فصحى مبسطة، جمل قصيرة، بدون مبالغة.\n\nAlways lead with the client's outcome, never with the agency's process.",
      tags: ["voice", "tone"],
    },
    {
      orgId: org.id,
      title: "Service catalogue (prices pending)",
      category: "services",
      content:
        "Services offered: performance marketing, social media management, lead generation, landing pages, brand identity.\n\nApproved pricing has not been entered yet. Until it is, agents must not quote a number — ask the owner for the approved package price.",
      tags: ["services", "pricing"],
    },
    {
      orgId: org.id,
      title: "Outreach template",
      category: "sales",
      content:
        "Structure for a first message:\n1. One specific observation about the business (from its public site).\n2. The gap that observation implies.\n3. One concrete next step (a 15-minute call).\n4. No more than 90 words.\n\nNever claim results we have not produced for that client.",
      tags: ["outreach", "template"],
    },
  ]);

  // Demo CRM records, explicitly tagged so they can be removed in one action.
  const demoCompanies: {
    name: string;
    country: string;
    city: string;
    website: string;
    phone: string;
    email: string;
    socials: Record<string, string>;
    status: string;
    daysAgo: number | null;
  }[] = [
    {
      name: "Al Noor Dental Clinic",
      country: "Saudi Arabia",
      city: "Riyadh",
      website: "https://alnoordental.example.com",
      phone: "+966 11 234 5678",
      email: "hello@alnoordental.example.com",
      socials: { instagram: "https://instagram.com/alnoordental" },
      status: "contacted",
      daysAgo: 12,
    },
    {
      name: "Smile Studio Doha",
      country: "Qatar",
      city: "Doha",
      website: "https://smilestudio.example.com",
      phone: "+974 4455 6677",
      email: "care@smilestudio.example.com",
      socials: { instagram: "https://instagram.com/smilestudiodoha", facebook: "https://facebook.com/smilestudiodoha" },
      status: "replied",
      daysAgo: 6,
    },
    {
      name: "Pearl Dental Center",
      country: "Qatar",
      city: "Doha",
      website: "https://pearldental.example.com",
      phone: "+974 3322 1100",
      email: "",
      socials: { instagram: "https://instagram.com/pearldentalqa" },
      status: "follow_up_due",
      daysAgo: 20,
    },
    {
      name: "Riyadh Ortho Care",
      country: "Saudi Arabia",
      city: "Riyadh",
      website: "https://riyadhortho.example.com",
      phone: "+966 50 987 6543",
      email: "info@riyadhortho.example.com",
      socials: {},
      status: "new",
      daysAgo: null,
    },
    {
      name: "Jeddah Family Dental",
      country: "Saudi Arabia",
      city: "Jeddah",
      website: "https://jeddahfamilydental.example.com",
      phone: "+966 12 555 9090",
      email: "reception@jeddahfamilydental.example.com",
      socials: { instagram: "https://instagram.com/jeddahfamilydental" },
      status: "do_not_contact",
      daysAgo: 30,
    },
    {
      name: "Doha Smile Lab",
      country: "Qatar",
      city: "Doha",
      website: "https://dohasmitelab.example.com",
      phone: "+974 7788 9900",
      email: "",
      socials: { instagram: "https://instagram.com/dohasmilelab" },
      status: "ready_to_contact",
      daysAgo: null,
    },
  ];

  for (const item of demoCompanies) {
    const [company] = await db
      .insert(companies)
      .values({
        orgId: org.id,
        name: item.name,
        normalizedName: normalizeName(item.name),
        domain: normalizeDomain(item.website),
        website: item.website,
        phone: item.phone,
        phoneNormalized: normalizePhone(item.phone),
        email: item.email,
        country: item.country,
        city: item.city,
        industry: "dental",
        socials: item.socials,
      })
      .returning();

    await db.insert(contacts).values({
      orgId: org.id,
      companyId: company.id,
      name: "Clinic manager",
      title: "Practice manager",
      email: item.email,
      phone: item.phone,
      isDecisionMaker: true,
    });

    const scored = scoreLead({
      website: item.website,
      phone: item.phone,
      email: item.email,
      city: item.city,
      country: item.country,
      industry: "dental",
      socials: item.socials,
      site: { reachable: true, hasViewport: true, https: true, hasBooking: false },
    });

    const contactedAt =
      item.daysAgo !== null ? new Date(Date.now() - item.daysAgo * 86400000) : null;

    const [lead] = await db
      .insert(leads)
      .values({
        orgId: org.id,
        companyId: company.id,
        status: item.status,
        score: scored.score,
        scoreBreakdown: scored.breakdown,
        source: DEMO,
        sourceUrl: item.website,
        ownerId: owner.id,
        doNotContact: item.status === "do_not_contact",
        lastContactedAt: contactedAt,
        lastReplyAt:
          item.status === "replied" ? new Date(Date.now() - 2 * 86400000) : null,
        nextFollowUpAt:
          item.status === "follow_up_due" ? new Date(Date.now() + 86400000) : null,
        followUpCount: contactedAt ? 1 : 0,
      })
      .returning();

    if (contactedAt) {
      await db.insert(interactions).values({
        orgId: org.id,
        leadId: lead.id,
        channel: "email",
        direction: "outbound",
        subject: "Quick idea for your clinic",
        content:
          "Demo record: first outreach message stored by the seed script. Replace with real outreach.",
        status: "sent",
        occurredAt: contactedAt,
        createdBy: owner.id,
        meta: { demo: true },
      });
    }
    if (item.status === "replied") {
      await db.insert(interactions).values({
        orgId: org.id,
        leadId: lead.id,
        channel: "email",
        direction: "inbound",
        subject: "Re: Quick idea for your clinic",
        content: "Demo record: reply asking for a short call next week.",
        status: "received",
        occurredAt: new Date(Date.now() - 2 * 86400000),
        meta: { demo: true },
      });
    }
    if (item.status === "follow_up_due") {
      await db.insert(followUps).values({
        orgId: org.id,
        leadId: lead.id,
        dueAt: new Date(Date.now() + 86400000),
        channel: "email",
        note: "Demo record: second follow-up after no reply.",
        status: "pending",
      });
    }
  }

  await db.insert(approvalRequests).values({
    orgId: org.id,
    type: "send_message",
    title: "Send email to Al Noor Dental Clinic",
    description:
      "Demo record: the email channel is not connected, so approving will log an approved draft instead of sending.",
    payload: { demo: true, channel: "email", content: "Demo draft" },
    status: "pending",
    requestedBy: owner.id,
  });

  const [demoTask] = await db
    .insert(tasks)
    .values({
      orgId: org.id,
      projectId: project.id,
      title: "Scan three Doha clinics for digital gaps",
      goal: "Read public websites of three dental clinics and record what is missing.",
      agentKey: "research",
      status: "completed",
      progress: 100,
      result:
        "Demo record: this completed task shows how the execution log looks. It was seeded, not produced by a model run.",
      createdBy: owner.id,
    })
    .returning();

  const [demoRun] = await db
    .insert(agentRuns)
    .values({
      orgId: org.id,
      taskId: demoTask.id,
      agentKey: "research",
      model: "seed",
      status: "completed",
      goal: demoTask.goal,
      output: "Demo run.",
      finishedAt: new Date(),
    })
    .returning();

  await db.insert(taskSteps).values([
    {
      orgId: org.id,
      taskId: demoTask.id,
      idx: 1,
      title: "Read Smile Studio Doha website",
      tool: "web_fetch",
      args: { url: "https://smilestudio.example.com" },
      status: "done",
      result: { demo: true },
      log: "Demo step: example.com domains are reserved, so a real run would report the fetch failure here.",
      startedAt: new Date(Date.now() - 60000),
      finishedAt: new Date(Date.now() - 50000),
    },
    {
      orgId: org.id,
      taskId: demoTask.id,
      idx: 2,
      title: "Check CRM for duplicates",
      tool: "crm_check_duplicate",
      args: { name: "Smile Studio Doha" },
      status: "done",
      result: { verdict: "duplicate", demo: true },
      log: "Demo step: matched an existing CRM company.",
      startedAt: new Date(Date.now() - 45000),
      finishedAt: new Date(Date.now() - 40000),
    },
  ]);

  await db.insert(activityLogs).values({
    orgId: org.id,
    userId: owner.id,
    action: "workspace.seeded",
    entity: "organization",
    entityId: org.id,
    meta: { demo: true, note: "Demo dataset created by scripts/seed.ts" },
  });

  console.log("Seed complete: owner@chwix.agency / chwix12345");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
