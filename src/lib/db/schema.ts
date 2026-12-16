import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").defaultRandom().primaryKey();
const created = () =>
  timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  plan: text("plan").default("agency").notNull(),
  createdAt: created(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    // owner | admin | member
    role: text("role").default("member").notNull(),
    locale: text("locale").default("en").notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email), index("users_org_idx").on(t.orgId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("sessions_token_uq").on(t.token)],
);

export const projects = pgTable(
  "projects",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    instructions: text("instructions").default("").notNull(),
    color: text("color").default("chwix").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("projects_org_idx").on(t.orgId)],
);

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title").default("New chat").notNull(),
    model: text("model").default("default").notNull(),
    agentMode: boolean("agent_mode").default(true).notNull(),
    pinned: boolean("pinned").default(false).notNull(),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("conversations_org_updated_idx").on(t.orgId, t.updatedAt)],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    // user | assistant | system | tool
    role: text("role").notNull(),
    content: text("content").default("").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: created(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

export const agents = pgTable(
  "agents",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    tagline: text("tagline").default("").notNull(),
    systemPrompt: text("system_prompt").default("").notNull(),
    tools: jsonb("tools").$type<string[]>().default([]).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("agents_org_key_uq").on(t.orgId, t.key)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    goal: text("goal").default("").notNull(),
    agentKey: text("agent_key").default("main").notNull(),
    // queued | running | paused | awaiting_approval | completed | failed | cancelled
    status: text("status").default("queued").notNull(),
    progress: integer("progress").default(0).notNull(),
    result: text("result").default("").notNull(),
    error: text("error").default("").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("tasks_org_status_idx").on(t.orgId, t.status, t.createdAt)],
);

export const taskSteps = pgTable(
  "task_steps",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    title: text("title").notNull(),
    tool: text("tool").default("").notNull(),
    args: jsonb("args").$type<Record<string, unknown>>(),
    // pending | running | done | failed | skipped | blocked
    status: text("status").default("pending").notNull(),
    result: jsonb("result").$type<Record<string, unknown>>(),
    log: text("log").default("").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("task_steps_task_idx").on(t.taskId, t.idx)],
);

export const agentRuns = pgTable(
  "agent_runs",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    agentKey: text("agent_key").notNull(),
    model: text("model").default("").notNull(),
    // running | completed | failed | cancelled
    status: text("status").default("running").notNull(),
    goal: text("goal").default("").notNull(),
    plan: jsonb("plan").$type<Record<string, unknown>>(),
    output: text("output").default("").notNull(),
    error: text("error").default("").notNull(),
    tokensIn: integer("tokens_in").default(0).notNull(),
    tokensOut: integer("tokens_out").default(0).notNull(),
    costUsd: real("cost_usd").default(0).notNull(),
    startedAt: created(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("agent_runs_org_idx").on(t.orgId, t.startedAt)],
);

export const companies = pgTable(
  "companies",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    domain: text("domain"),
    website: text("website").default("").notNull(),
    phone: text("phone").default("").notNull(),
    phoneNormalized: text("phone_normalized"),
    email: text("email").default("").notNull(),
    country: text("country").default("").notNull(),
    city: text("city").default("").notNull(),
    industry: text("industry").default("").notNull(),
    socials: jsonb("socials").$type<Record<string, string>>(),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("companies_org_domain_uq").on(t.orgId, t.domain),
    uniqueIndex("companies_org_phone_uq").on(t.orgId, t.phoneNormalized),
    index("companies_org_name_idx").on(t.orgId, t.normalizedName),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    title: text("title").default("").notNull(),
    email: text("email").default("").notNull(),
    phone: text("phone").default("").notNull(),
    isDecisionMaker: boolean("is_decision_maker").default(false).notNull(),
    createdAt: created(),
  },
  (t) => [index("contacts_company_idx").on(t.companyId)],
);

export const leads = pgTable(
  "leads",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    // new | researched | ready_to_contact | contacted | follow_up_due | replied |
    // interested | meeting_booked | proposal_sent | negotiation | won | lost | do_not_contact
    status: text("status").default("new").notNull(),
    score: integer("score").default(0).notNull(),
    scoreBreakdown: jsonb("score_breakdown").$type<Record<string, number>>(),
    source: text("source").default("manual").notNull(),
    sourceUrl: text("source_url").default("").notNull(),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    doNotContact: boolean("do_not_contact").default(false).notNull(),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    followUpCount: integer("follow_up_count").default(0).notNull(),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("leads_org_company_uq").on(t.orgId, t.companyId),
    index("leads_org_status_idx").on(t.orgId, t.status),
    index("leads_org_followup_idx").on(t.orgId, t.nextFollowUpAt),
  ],
);

export const interactions = pgTable(
  "interactions",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    channel: text("channel").default("email").notNull(),
    // outbound | inbound
    direction: text("direction").default("outbound").notNull(),
    subject: text("subject").default("").notNull(),
    content: text("content").default("").notNull(),
    // sent | draft | received | failed
    status: text("status").default("sent").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
  },
  (t) => [index("interactions_lead_idx").on(t.leadId, t.occurredAt)],
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    channel: text("channel").default("email").notNull(),
    // pending | sent | cancelled | done
    status: text("status").default("pending").notNull(),
    note: text("note").default("").notNull(),
    interactionId: uuid("interaction_id").references(() => interactions.id, {
      onDelete: "set null",
    }),
    createdAt: created(),
  },
  (t) => [index("follow_ups_org_due_idx").on(t.orgId, t.status, t.dueAt)],
);

export const crmNotes = pgTable(
  "crm_notes",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [index("crm_notes_lead_idx").on(t.leadId, t.createdAt)],
);

export const files = pgTable(
  "files",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    mime: text("mime").default("").notNull(),
    size: integer("size").default(0).notNull(),
    storageKey: text("storage_key").notNull(),
    extractedText: text("extracted_text").default("").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [index("files_org_idx").on(t.orgId, t.createdAt)],
);

export const knowledgeDocuments = pgTable(
  "knowledge_documents",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: text("category").default("general").notNull(),
    content: text("content").notNull(),
    tags: jsonb("tags").$type<string[]>().default([]).notNull(),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("knowledge_org_category_idx").on(t.orgId, t.category)],
);

export const integrations = pgTable(
  "integrations",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    // disconnected | connected | error
    status: text("status").default("disconnected").notNull(),
    accountLabel: text("account_label").default("").notNull(),
    scopes: jsonb("scopes").$type<string[]>().default([]).notNull(),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastError: text("last_error").default("").notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("integrations_org_provider_uq").on(t.orgId, t.provider)],
);

export const approvalRequests = pgTable(
  "approval_requests",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    // send_message | external_action | data_export | record_merge
    type: text("type").notNull(),
    title: text("title").notNull(),
    description: text("description").default("").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    // pending | approved | rejected
    status: text("status").default("pending").notNull(),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("approvals_org_status_idx").on(t.orgId, t.status, t.createdAt)],
);

export const proposals = pgTable(
  "proposals",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    clientName: text("client_name").default("").notNull(),
    // draft | sent | won | lost
    status: text("status").default("draft").notNull(),
    scope: text("scope").default("").notNull(),
    deliverables: text("deliverables").default("").notNull(),
    pricing: text("pricing").default("").notNull(),
    timeline: text("timeline").default("").notNull(),
    kpis: text("kpis").default("").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("proposals_org_idx").on(t.orgId, t.createdAt)],
);

export const creativeAssets = pgTable(
  "creative_assets",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").default("ad_copy").notNull(),
    title: text("title").notNull(),
    brief: text("brief").default("").notNull(),
    content: text("content").default("").notNull(),
    channel: text("channel").default("").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
  },
  (t) => [index("creative_org_idx").on(t.orgId, t.createdAt)],
);

export const activityLogs = pgTable(
  "activity_logs",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").default("").notNull(),
    entityId: text("entity_id").default("").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: created(),
  },
  (t) => [index("activity_org_idx").on(t.orgId, t.createdAt)],
);

export const modelUsage = pgTable(
  "model_usage",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    runId: uuid("run_id").references(() => agentRuns.id, { onDelete: "set null" }),
    tokensIn: integer("tokens_in").default(0).notNull(),
    tokensOut: integer("tokens_out").default(0).notNull(),
    costUsd: real("cost_usd").default(0).notNull(),
    createdAt: created(),
  },
  (t) => [index("model_usage_org_idx").on(t.orgId, t.createdAt)],
);

export const modelConfigs = pgTable(
  "model_configs",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").default("openai").notNull(),
    model: text("model").notNull(),
    label: text("label").notNull(),
    purpose: text("purpose").default("chat").notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    createdAt: created(),
  },
  (t) => [index("model_configs_org_idx").on(t.orgId)],
);
