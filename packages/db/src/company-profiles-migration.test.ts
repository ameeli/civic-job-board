import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, expect, it } from "vitest";
import journal from "../migrations/meta/_journal.json";

const migrationSql = (tag: string) => readFileSync(new URL(`../migrations/${tag}.sql`, import.meta.url), "utf8");
const tags = journal.entries.map(entry => entry.tag);
const profilesMigration = "0005_company_profiles";
let pg: PGlite;

// Keep cold Postgres startup and prerequisite migrations outside the behavior test timeout.
beforeEach(async () => {
  pg = new PGlite();
  for (const tag of tags.slice(0, tags.indexOf(profilesMigration))) await pg.exec(migrationSql(tag));
});

it("records the listing a single-listing job took its text from, and leaves other jobs unknown", async () => {
  await pg.exec(`
    INSERT INTO jobs (id, title, description) VALUES
      ('00000000-0000-0000-0000-000000000001', 'Engineer', ''),
      ('00000000-0000-0000-0000-000000000002', 'Analyst', '');
    INSERT INTO job_listings (source, source_job_id, source_url, job_id) VALUES
      ('gov', '1', 'https://gov/1', '00000000-0000-0000-0000-000000000001'),
      ('gov', '2', 'https://gov/2', '00000000-0000-0000-0000-000000000002'),
      ('guide', 'a', 'https://guide/a', '00000000-0000-0000-0000-000000000002');
  `);
  await pg.exec(migrationSql(profilesMigration));

  const { rows } = await pg.query("SELECT title, text_source, text_source_job_id FROM jobs ORDER BY id");
  expect(rows).toEqual([
    { title: "Engineer", text_source: "gov", text_source_job_id: "1" },
    { title: "Analyst", text_source: null, text_source_job_id: null },
  ]);
});
