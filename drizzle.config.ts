import type { Config } from "drizzle-kit";

export default {
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgres://chwix:chwix_dev_password@db:5432/chwix",
  },
  strict: false,
  verbose: true,
} satisfies Config;
