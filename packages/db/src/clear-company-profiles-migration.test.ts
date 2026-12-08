import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, expect, it } from "vitest";
import journal from "../migrations/meta/_journal.json";

const migrationSql = (tag: string) => readFileSync(new URL(`../migrations/${tag}.sql`, import.meta.url), "utf8");
const tags = journal.entries.map(entry => entry.tag);
const clearMigration = "0006_clear_company_profiles";
let pg: PGlite;

// Keep cold Postgres startup and prerequisite migrations outside the behavior test timeout.
beforeEach(async () => {
  pg = new PGlite();
  for (const tag of tags.slice(0, tags.indexOf(clearMigration))) await pg.exec(migrationSql(tag));
});

it("clears the listings-only profiles saved before Wikipedia and Wikidata were sources", async () => {
  await pg.exec(`
    INSERT INTO company_profiles (employer_key, employer_name, profile, model) VALUES
      ('nava', 'Nava PBC', '{}', 'gemini-3.1-flash-lite'),
      ('code for america', 'Code for America', '{}', 'gemini-3.1-flash-lite');
  `);
  await pg.exec(migrationSql(clearMigration));

  expect((await pg.query("SELECT * FROM company_profiles")).rows).toEqual([]);
});
