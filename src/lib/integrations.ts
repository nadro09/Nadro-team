export type IntegrationProvider = {
  key: string;
  name: string;
  category: "messaging" | "email" | "workspace" | "search" | "automation";
  description: string;
  scopes: string[];
  envKeys: string[];
};

/**
 * The integration catalogue. A provider is only "connected" when its OAuth
 * credentials are configured in the environment; until then the UI shows the
 * exact missing configuration instead of pretending to be live.
 */
export const INTEGRATION_PROVIDERS: IntegrationProvider[] = [
  {
    key: "gmail",
    name: "Gmail",
    category: "email",
    description: "Read and send agency email through a Google OAuth client.",
    scopes: ["gmail.readonly", "gmail.send"],
    envKeys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  },
  {
    key: "google_sheets",
    name: "Google Sheets",
    category: "workspace",
    description: "Push qualified leads into a shared spreadsheet.",
    scopes: ["spreadsheets"],
    envKeys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  },
  {
    key: "google_calendar",
    name: "Google Calendar",
    category: "workspace",
    description: "Create meetings from booked leads.",
    scopes: ["calendar.events"],
    envKeys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  },
  {
    key: "instagram",
    name: "Instagram Business",
    category: "messaging",
    description: "Read DMs and comments on a connected business account.",
    scopes: ["instagram_basic", "instagram_manage_messages"],
    envKeys: ["META_APP_ID", "META_APP_SECRET"],
  },
  {
    key: "facebook",
    name: "Facebook Pages & Messenger",
    category: "messaging",
    description: "Triage Page messages and comments.",
    scopes: ["pages_messaging", "pages_read_engagement"],
    envKeys: ["META_APP_ID", "META_APP_SECRET"],
  },
  {
    key: "whatsapp",
    name: "WhatsApp Business",
    category: "messaging",
    description: "Send approved template messages via the Cloud API.",
    scopes: ["whatsapp_business_messaging"],
    envKeys: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"],
  },
  {
    key: "web_search",
    name: "Web Search (Tavily)",
    category: "search",
    description: "Live search results for research and lead discovery.",
    scopes: [],
    envKeys: ["SEARCH_API_KEY"],
  },
  {
    key: "mcp",
    name: "MCP Servers",
    category: "automation",
    description: "Connect Model Context Protocol servers as extra agent tools.",
    scopes: [],
    envKeys: ["MCP_SERVER_URL"],
  },
];

export function integrationEnvStatus(provider: IntegrationProvider) {
  const missing = provider.envKeys.filter((k) => !process.env[k]);
  return { configured: missing.length === 0, missing };
}
