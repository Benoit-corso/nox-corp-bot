import { assert, assertEquals } from "@std/assert";
import { resolvePostgresConnectionOptions } from "../src/db/postgres_store.ts";

Deno.test("db/postgres_options - enforces TLS and disables prepared statements for Supabase Pooler", () => {
  const poolerUrl =
    "postgresql://postgres.example-project:secret@aws-0-region.pooler.supabase.com:6543/postgres";
  const opts = resolvePostgresConnectionOptions(poolerUrl);

  assertEquals(opts.ssl, "require");
  assertEquals(opts.prepare, false);
});

Deno.test("db/postgres_options - Supabase Session Pooler (:5432) keeps TLS and prepared statements", () => {
  const sessionUrl =
    "postgresql://postgres.example-project:secret@aws-0-region.pooler.supabase.com:5432/postgres";
  const opts = resolvePostgresConnectionOptions(sessionUrl);

  assertEquals(opts.ssl, "require");
  assertEquals(opts.prepare, true);
});

Deno.test("db/postgres_options - enforces TLS for direct Supabase connection while keeping prepare on 5432", () => {
  const directUrl =
    "postgresql://postgres:secret@db.example-project.supabase.co:5432/postgres";
  const opts = resolvePostgresConnectionOptions(directUrl);

  assertEquals(opts.ssl, "require");
  assertEquals(opts.prepare, true);
});

Deno.test("db/postgres_options - keeps local dev Postgres without forced SSL unless requested", () => {
  const localUrl = "postgres://sentinel:dev@localhost:5432/sentinel_bot";
  const opts = resolvePostgresConnectionOptions(localUrl);

  assertEquals(opts.ssl, false);
  assertEquals(opts.prepare, true);
});

Deno.test("db/migrations - 001_initial_schema.sql enables RLS on every table to keep Supabase PostgREST private", async () => {
  const schemaPath = new URL("../src/db/migrations/001_initial_schema.sql", import.meta.url);
  const sqlText = await Deno.readTextFile(schemaPath);

  for (
    const table of [
      "guild_configs",
      "oauth_identities",
      "tickets",
      "news_feeds",
      "news_items",
      "scheduled_news",
    ]
  ) {
    assert(
      sqlText.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`),
      `Missing RLS lock on table ${table}`,
    );
  }
  assert(sqlText.includes("REVOKE ALL ON TABLE"));
});

Deno.test("db/migrations - PostgresStore.migrate() includes every .sql file in migrations/", async () => {
  const storeSourceUrl = new URL("../src/db/postgres_store.ts", import.meta.url);
  const storeSource = await Deno.readTextFile(storeSourceUrl);
  const migrationsDirUrl = new URL("../src/db/migrations/", import.meta.url);
  for await (const entry of Deno.readDir(migrationsDirUrl)) {
    if (entry.isFile && entry.name.endsWith(".sql")) {
      assert(
        storeSource.includes(`"${entry.name}"`),
        `Migration ${entry.name} is missing from PostgresStore.migrate()`,
      );
    }
  }
});
