import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __chwixPool?: Pool };

const pool =
  globalForDb.__chwixPool ??
  new Pool({
    connectionString:
      process.env.DATABASE_URL ??
      "postgres://chwix:chwix_dev_password@db:5432/chwix",
    max: 10,
    idleTimeoutMillis: 30_000,
  });

if (process.env.NODE_ENV !== "production") globalForDb.__chwixPool = pool;

export const db = drizzle(pool, { schema });
export { pool, schema };
