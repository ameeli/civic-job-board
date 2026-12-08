import { beforeEach, expect, it } from "vitest";
import type { Db } from "./client";
import { readCompanyProfile, readEmployerJobs, saveCompanyProfile } from "./company-profiles";
import { saveListing, type JobListing } from "./save-listing";
import { jobListings, jobs } from "./schema";
import { createTestDb } from "./testing";

let db: Db;
const take = { great: [], knowBefore: [] };

// Keep cold Postgres startup and migrations outside the behavior test timeout.
beforeEach(async () => {
  db = await createTestDb();
});

it("reads nothing before a profile is saved, then the saved profile", async () => {
  expect(await readCompanyProfile(db, "nava")).toBeNull();

  const saved = await saveCompanyProfile(db, {
    employerKey: "nava", employerName: "Nava PBC", profile: { sections: { whatTheyDo: [] }, take }, model: "gemini-test",
  });
  expect(saved).toMatchObject({ employerKey: "nava", employerName: "Nava PBC", model: "gemini-test" });
  expect(saved.generatedAt).toBeInstanceOf(Date);
  expect(await readCompanyProfile(db, "nava")).toEqual(saved);
});

it("keeps the first saved profile when another save for the same employer races it", async () => {
  const first = await saveCompanyProfile(db, { employerKey: "nava", employerName: "Nava PBC", profile: { n: 1, take }, model: "m" });
  const second = await saveCompanyProfile(db, { employerKey: "nava", employerName: "Nava, Inc.", profile: { n: 2, take }, model: "m" });
  expect(second).toEqual(first);
  expect(await readCompanyProfile(db, "nava")).toEqual(first);
});

const listing = (sourceJobId: string, overrides: Partial<JobListing> = {}): JobListing => ({
  source: "tech-jobs-for-gov", sourceJobId, sourceUrl: `https://tjfg.example/${sourceJobId}`, title: `Job ${sourceJobId}`,
  employerName: "Nava PBC", location: "Remote", salary: null, description: `About job ${sourceJobId}.`,
  applyUrl: `https://nava.example/${sourceJobId}`, postedAt: new Date(`2026-11-0${sourceJobId}T00:00:00Z`),
  ...overrides,
});

it("reads the employer's newest jobs with one listing each", async () => {
  await saveListing(db, listing("1"));
  await saveListing(db, listing("2", { source: "dscovery", sourceUrl: "https://dscovery.example/2", description: "Practice: Engineering" }));
  await saveListing(db, listing("2"));
  await saveListing(db, listing("3", { employerName: "Someone Else" }));
  await saveListing(db, listing("4", { postedAt: null }));

  expect(await readEmployerJobs(db, "Nava PBC", 2)).toEqual([
    { title: "Job 2", location: "Remote", description: "About job 2.", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/2" },
    { title: "Job 1", location: "Remote", description: "About job 1.", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/1" },
  ]);
  expect(await readEmployerJobs(db, "Nava PBC", 5)).toHaveLength(3);
});

it("uses the exact text listing among multiple listings on the same source", async () => {
  await saveListing(db, listing("1"));
  await saveListing(db, listing("1", { sourceJobId: "other", sourceUrl: "https://tjfg.example/other", description: "A different listing's description." }));

  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual([
    { title: "Job 1", location: "Remote", description: "A different listing's description.", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/other" },
  ]);
});

it.each([false, true])("omits left-behind text when its listing departs (existing target: %s)", async (existingTarget) => {
  const remaining = listing("1", { source: "dscovery", sourceUrl: "https://dscovery.example/1", description: "Practice: Engineering" });
  const writer = listing("1");
  await saveListing(db, remaining);
  await saveListing(db, writer);
  if (existingTarget) await saveListing(db, listing("2", { title: "Edited job", applyUrl: writer.applyUrl }));

  await saveListing(db, { ...writer, title: "Edited job", sourceUrl: "https://tjfg.example/updated" });

  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual([
    { title: "Edited job", location: "Remote", description: writer.description, source: writer.source, sourceUrl: "https://tjfg.example/updated" },
  ]);
  expect(await db.select().from(jobs)).toEqual(expect.arrayContaining([
    expect.objectContaining({ title: remaining.title, description: writer.description }),
  ]));

  await saveListing(db, remaining);
  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual(expect.arrayContaining([
    { title: remaining.title, location: "Remote", description: remaining.description, source: remaining.source, sourceUrl: remaining.sourceUrl },
  ]));
});

it("keeps citing a text listing when a different listing leaves the job", async () => {
  const departing = listing("1", { source: "dscovery", sourceUrl: "https://dscovery.example/1" });
  await saveListing(db, departing);
  await saveListing(db, listing("1"));
  await saveListing(db, { ...departing, title: "Edited job" });

  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual(expect.arrayContaining([
    { title: "Job 1", location: "Remote", description: "About job 1.", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/1" },
  ]));
});

it("omits legacy jobs without text provenance until a listing is saved again", async () => {
  const savedListing = listing("1");
  const { source, sourceJobId, sourceUrl, ...text } = savedListing;
  const [legacy] = await db.insert(jobs).values(text).returning();
  await db.insert(jobListings).values({ source, sourceJobId, sourceUrl, jobId: legacy!.id });

  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual([]);
  await saveListing(db, savedListing);
  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual([
    { title: "Job 1", location: "Remote", description: "About job 1.", source, sourceUrl },
  ]);
});
