import type { CompanyProfile, CompanySource } from "@civic-job-board/core/company-profile";
import { companyProfiles, readJobs, saveListing, type Db } from "@civic-job-board/db";
import { createTestDb } from "@civic-job-board/db/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadCompanyProfile, type CompanyProfileDeps } from "./company-profile";

let db: Db;

// Keep cold Postgres startup and migrations outside the behavior test timeout.
beforeEach(async () => {
  db = await createTestDb();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

const source: CompanySource = { url: "https://en.wikipedia.org/wiki/Nava", title: "Nava", publisher: "Wikipedia", text: "Nava builds services." };
const profile: CompanyProfile = {
  sections: { whatTheyDo: [{ text: "Nava builds government services.", sources: [1] }], mission: [], sizeAndFunding: [], recentNews: [] },
  take: { great: [], knowBefore: [] },
  sources: [{ url: source.url, title: source.title, publisher: source.publisher }],
  website: null,
};

function deps(overrides: Partial<CompanyProfileDeps> = {}) {
  return {
    apiKey: "test-key",
    findSources: vi.fn<CompanyProfileDeps["findSources"]>(async () => [source]),
    requestProfile: vi.fn<CompanyProfileDeps["requestProfile"]>(async () => ({ outcome: "answer" as const, profile })),
    ...overrides,
  };
}

async function saveJob(sourceJobId: string, employerName: string | null) {
  await saveListing(db, {
    source: "tech-jobs-for-gov", sourceJobId, sourceUrl: `https://tjfg.example/${sourceJobId}`, title: `Engineer ${sourceJobId}`,
    employerName, location: "Remote", salary: null, description: "Build benefits tools for states.",
    applyUrl: `https://apply.example/${sourceJobId}`, postedAt: null,
  });
  return (await readJobs(db)).find(job => job.title === `Engineer ${sourceJobId}`)!.id;
}

it("generates and saves a profile on first open, then reads it for any job from the same employer with no AI call", async () => {
  const first = await saveJob("1", "Nava PBC");
  const sameEmployer = await saveJob("2", "Nava, Inc.");
  const miss = deps();

  const generated = await loadCompanyProfile(db, first, miss);
  expect(generated).toEqual({ status: "ready", profile, generatedAt: expect.any(String) });
  expect(miss.findSources).toHaveBeenCalledWith({
    name: "Nava PBC",
    jobs: [{ title: "Engineer 1", location: "Remote", description: "Build benefits tools for states.", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/1" }],
  });
  expect(miss.requestProfile).toHaveBeenCalledWith("test-key", "Nava PBC", [source]);
  expect(await db.select().from(companyProfiles)).toMatchObject([
    { employerKey: "nava", employerName: "Nava PBC", profile, model: "gemini-3.1-flash-lite" },
  ]);

  const hit = deps();
  expect(await loadCompanyProfile(db, sameEmployer, hit)).toEqual(generated);
  expect(await loadCompanyProfile(db, first, hit)).toEqual(generated);
  expect(hit.findSources).not.toHaveBeenCalled();
  expect(hit.requestProfile).not.toHaveBeenCalled();
});

it("generates once when the same employer is opened twice at the same time", async () => {
  const id = await saveJob("1", "Nava PBC");
  const both = deps();
  const [a, b] = await Promise.all([loadCompanyProfile(db, id, both), loadCompanyProfile(db, id, both)]);
  expect(a).toEqual(b);
  expect(both.requestProfile).toHaveBeenCalledTimes(1);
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

it("saves an empty profile without asking Gemini when no sources are found", async () => {
  const nothing = deps({ findSources: vi.fn(async () => []) });
  const result = await loadCompanyProfile(db, await saveJob("1", "Tiny Org"), nothing);
  expect(result).toMatchObject({ status: "ready", profile: { sources: [], sections: { whatTheyDo: [] } } });
  expect(nothing.requestProfile).not.toHaveBeenCalled();
  expect(await db.select().from(companyProfiles)).toHaveLength(1);
});

it.each([
  ["source lookup fails", { findSources: vi.fn(async () => { throw new Error("Wikipedia: HTTP 503"); }) }, "Couldn't look up Nava PBC (Wikipedia: HTTP 503)."],
  ["Gemini is rate limited", { requestProfile: vi.fn(async () => ({ outcome: "failed" as const, error: "Gemini: HTTP 429", status: 429 })) }, "Gemini's free-tier limit is used up for now. Try again in a minute."],
  ["Gemini is overloaded", { requestProfile: vi.fn(async () => ({ outcome: "failed" as const, error: "Gemini: HTTP 503", status: 503 })) }, "Gemini is overloaded right now. Try again in a moment."],
  ["Gemini cannot be reached", { requestProfile: vi.fn(async () => ({ outcome: "failed" as const, error: "fetch failed", status: null })) }, "Gemini didn't answer (fetch failed)."],
  ["Gemini's answer is unreadable", { requestProfile: vi.fn(async () => ({ outcome: "unreadable" as const })) }, "Gemini's answer couldn't be read."],
  ["the API key is missing", { apiKey: undefined }, "Company profiles need a Gemini API key, and GEMINI_API_KEY is not set."],
])("returns an error and saves nothing when %s, so the next open retries", async (_, overrides, message) => {
  const id = await saveJob("1", "Nava PBC");
  expect(await loadCompanyProfile(db, id, deps(overrides))).toEqual({ status: "error", message });
  expect(await db.select().from(companyProfiles)).toEqual([]);

  expect(await loadCompanyProfile(db, id, deps())).toMatchObject({ status: "ready", profile });
});
