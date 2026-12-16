export const env = {
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "";
  },
  get uploadDir() {
    return process.env.UPLOAD_DIR ?? "/data/uploads";
  },
  ai: {
    get apiKey() {
      return process.env.AI_API_KEY ?? "";
    },
    get baseUrl() {
      return (process.env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    },
    get model() {
      return process.env.AI_MODEL ?? "gpt-4o-mini";
    },
    get configured() {
      return Boolean(process.env.AI_API_KEY);
    },
  },
  search: {
    get apiKey() {
      return process.env.SEARCH_API_KEY ?? "";
    },
    get configured() {
      return Boolean(process.env.SEARCH_API_KEY);
    },
  },
};
