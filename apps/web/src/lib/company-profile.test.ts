import type { CompanyProfile } from "@civic-job-board/core/company-profile";
import { companyProfiles, readJobs, saveListing, type Db } from "@civic-job-board/db";
import { createTestDb } from "@civic-job-board/db/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadCompanyProfile, type CompanyProfileDeps } from "./company-profile";
import { findListingSources } from "./company-sources";

let db: Db;

// Keep cold Postgres startup and migrations outside the behavior test timeout.
beforeEach(async () => {
  db = await createTestDb();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

const description = "Nava is hiring an engineer to build benefits tools with state governments across the country.";
const profile: CompanyProfile = {
  sections: { whatTheyDo: [{ text: "Nava builds benefits tools for states.", sources: [1] }], mission: [], sizeAndFunding: [], recentNews: [] },
  take: { great: [], knowBefore: [] },
  sources: [{ url: "https://tjfg.example/1", title: "Engineer 1, job listing", publisher: "Tech Jobs for Gov" }],
};

function deps(overrides: Partial<CompanyProfileDeps> = {}) {
  return {
    apiKey: "test-key",
    findSources: vi.fn(findListingSources),
    requestProfile: vi.fn<CompanyProfileDeps["requestProfile"]>(async () => ({ outcome: "answer" as const, profile })),
    ...overrides,
  };
}

async function saveJob(sourceJobId: string, employerName: string | null, jobDescription = description) {
  await saveListing(db, {
    source: "tech-jobs-for-gov", sourceJobId, sourceUrl: `https://tjfg.example/${sourceJobId}`, title: `Engineer ${sourceJobId}`,
    employerName, location: "Remote", salary: null, description: jobDescription,
    applyUrl: `https://apply.example/${sourceJobId}`, postedAt: null,
  });
  return (await readJobs(db)).find(job => job.title === `Engineer ${sourceJobId}`)!.id;
}

it("writes a profile from the employer's listings on first open, then reads it for the same employer with no AI call", async () => {
  const first = await saveJob("1", "Nava PBC");
  const sameEmployer = await saveJob("2", "Nava, Inc.");
  const miss = deps();

  const generated = await loadCompanyProfile(db, first, miss);
  expect(generated).toEqual({ status: "ready", profile, generatedAt: expect.any(String) });
  expect(miss.requestProfile).toHaveBeenCalledWith("test-key", "Nava PBC", [{
    url: "https://tjfg.example/1", title: "Engineer 1, job listing", publisher: "Tech Jobs for Gov",
    text: `Job at Nava PBC: Engineer 1\nLocation: Remote\n${description}`,
  }]);
  expect(await db.select().from(companyProfiles)).toMatchObject([
    { employerKey: "nava", employerName: "Nava PBC", profile, model: "gemini-3.1-flash-lite" },
  ]);

  const hit = deps();
  expect(await loadCompanyProfile(db, sameEmployer, hit)).toEqual(generated);
  expect(await loadCompanyProfile(db, first, hit)).toEqual(generated);
  expect(hit.findSources).not.toHaveBeenCalled();
  expect(hit.requestProfile).not.toHaveBeenCalled();
});

it("regenerates a take-less profile left by an old deployment and then reuses the replacement", async () => {
  const id = await saveJob("1", "Nava PBC");
  await db.insert(companyProfiles).values({
    employerKey: "nava", employerName: "Nava, Inc.",
    profile: { sections: profile.sections, sources: profile.sources }, model: "legacy-model",
    generatedAt: new Date("2026-01-01T00:00:00Z"),
  });

  const miss = deps();
  const regenerated = await loadCompanyProfile(db, id, miss);
  expect(regenerated).toMatchObject({ status: "ready", profile });
  expect(miss.requestProfile).toHaveBeenCalledTimes(1);
  expect(await db.select().from(companyProfiles)).toMatchObject([
    { employerKey: "nava", employerName: "Nava PBC", profile, model: "gemini-3.1-flash-lite" },
  ]);
  expect(regenerated).not.toMatchObject({ generatedAt: "2026-01-01T00:00:00.000Z" });

  const hit = deps();
  expect(await loadCompanyProfile(db, id, hit)).toEqual(regenerated);
  expect(hit.findSources).not.toHaveBeenCalled();
  expect(hit.requestProfile).not.toHaveBeenCalled();
});

it("shows the cached summary when the opened employer spelling has no sources", async () => {
  const original = await saveJob("1", "Nava PBC");
  const variant = await saveJob("2", "Nava, Inc.", "Practice: Engineering");
  const legacy = { sections: profile.sections, sources: profile.sources };
  const generatedAt = new Date("2026-01-01T00:00:00Z");
  await db.insert(companyProfiles).values({
    employerKey: "nava", employerName: "Nava PBC", profile: legacy, model: "legacy-model", generatedAt,
  });

  const nothing = deps();
  expect(await loadCompanyProfile(db, variant, nothing)).toEqual({
    status: "ready", profile: legacy, generatedAt: generatedAt.toISOString(),
  });
  expect(nothing.findSources).toHaveBeenCalledTimes(1);
  expect(nothing.requestProfile).not.toHaveBeenCalled();

  const regenerated = await loadCompanyProfile(db, original, deps());
  expect(regenerated).toMatchObject({ status: "ready", profile });
  expect(await loadCompanyProfile(db, variant, nothing)).toEqual(regenerated);
  expect(nothing.findSources).toHaveBeenCalledTimes(1);
});

it("shows the no-employer state without generating for a job with no employer", async () => {
  const none = deps();
  expect(await loadCompanyProfile(db, await saveJob("1", null), none)).toEqual({ status: "no-employer" });
  expect(await loadCompanyProfile(db, await saveJob("2", " — "), none)).toEqual({ status: "no-employer" });
  expect(none.findSources).not.toHaveBeenCalled();
  expect(none.requestProfile).not.toHaveBeenCalled();
});

it("reports an unknown job", async () => {
  expect(await loadCompanyProfile(db, "00000000-0000-4000-8000-000000000000", deps())).toEqual({ status: "not-found" });
});

it("asks nothing and saves nothing when the employer's listings have nothing to cite", async () => {
  const nothing = deps();
  expect(await loadCompanyProfile(db, await saveJob("1", "Tiny Org", "Practice: Engineering"), nothing)).toEqual({ status: "no-sources" });
  expect(nothing.requestProfile).not.toHaveBeenCalled();
  expect(await db.select().from(companyProfiles)).toEqual([]);
});

it.each([
  ["Gemini is rate limited", { requestProfile: vi.fn(async () => ({ outcome: "failed" as const, error: "Gemini: HTTP 429", status: 429 })) }, "Gemini's free-tier limit is used up for now. Try again in a minute."],
  ["Gemini is overloaded", { requestProfile: vi.fn(async () => ({ outcome: "failed" as const, error: "Gemini: HTTP 503", status: 503 })) }, "Gemini is overloaded right now. Try again in a moment."],
  ["Gemini cannot be reached", { requestProfile: vi.fn(async () => ({ outcome: "failed" as const, error: "fetch failed", status: null })) }, "Gemini didn't answer (fetch failed)."],
  ["Gemini's answer is unreadable", { requestProfile: vi.fn(async () => ({ outcome: "unreadable" as const })) }, "Gemini's answer couldn't be read."],
  ["the API key is missing", { apiKey: undefined }, "Company profiles need a Gemini API key, and GEMINI_API_KEY is not set."],
  ["Wikipedia cannot be read", { findSources: vi.fn(async () => { throw new Error("Wikipedia: HTTP 503"); }) },
    "The company's sources couldn't be read (Wikipedia: HTTP 503). Try again in a moment."],
])("returns an error and saves nothing when %s, so the next open retries", async (_, overrides, message) => {
  const id = await saveJob("1", "Nava PBC");
  expect(await loadCompanyProfile(db, id, deps(overrides))).toEqual({ status: "error", message });
  expect(await db.select().from(companyProfiles)).toEqual([]);

  expect(await loadCompanyProfile(db, id, deps())).toMatchObject({ status: "ready", profile });
});
