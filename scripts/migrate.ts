import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

async function main() {
  const url =
    process.env.DATABASE_URL ?? "postgres://chwix:chwix_dev_password@db:5432/chwix";
  const pool = new Pool({ connectionString: url, max: 2 });
  const db = drizzle(pool);
  let attempt = 0;
  for (;;) {
    try {
      await migrate(db, { migrationsFolder: "./drizzle" });
      console.log("Migrations applied.");
      break;
    } catch (err) {
      attempt += 1;
      if (attempt >= 12) {
        console.error("Migration failed:", err);
        await pool.end();
        process.exit(1);
      }
      console.log(`Database not ready (${err instanceof Error ? err.message : err}); retrying…`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  await pool.end();
}

main();
