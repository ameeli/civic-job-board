import { beforeEach, expect, it } from "vitest";
import type { Db } from "./client";
import { readCompanyProfile, readEmployerJobs, saveCompanyProfile } from "./company-profiles";
import { saveListing, type JobListing } from "./save-listing";
import { createTestDb } from "./testing";

let db: Db;

// Keep cold Postgres startup and migrations outside the behavior test timeout.
beforeEach(async () => {
  db = await createTestDb();
});

it("reads nothing before a profile is saved, then the saved profile", async () => {
  expect(await readCompanyProfile(db, "nava")).toBeNull();

  const saved = await saveCompanyProfile(db, {
    employerKey: "nava", employerName: "Nava PBC", profile: { sections: { whatTheyDo: [] } }, model: "gemini-test",
  });
  expect(saved).toMatchObject({ employerKey: "nava", employerName: "Nava PBC", model: "gemini-test" });
  expect(saved.generatedAt).toBeInstanceOf(Date);
  expect(await readCompanyProfile(db, "nava")).toEqual(saved);
});

it("keeps the first saved profile when another save for the same employer races it", async () => {
  const first = await saveCompanyProfile(db, { employerKey: "nava", employerName: "Nava PBC", profile: { n: 1 }, model: "m" });
  const second = await saveCompanyProfile(db, { employerKey: "nava", employerName: "Nava, Inc.", profile: { n: 2 }, model: "m" });
  expect(second).toEqual(first);
  expect((await readCompanyProfile(db, "nava"))!.profile).toEqual({ n: 1 });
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
    { title: "Job 2", location: "Remote", description: "", source: "dscovery", sourceUrl: "https://dscovery.example/2" },
    { title: "Job 1", location: "Remote", description: "About job 1.", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/1" },
  ]);
  expect(await readEmployerJobs(db, "Nava PBC", 5)).toHaveLength(3);
});

it("omits merged-job descriptions regardless of listing save order", async () => {
  await saveListing(db, listing("1"));
  await saveListing(db, listing("1", { sourceJobId: "other", sourceUrl: "https://tjfg.example/other", description: "A different listing's description." }));

  expect(await readEmployerJobs(db, "Nava PBC", 5)).toEqual([
    { title: "Job 1", location: "Remote", description: "", source: "tech-jobs-for-gov", sourceUrl: expect.any(String) },
  ]);
});
