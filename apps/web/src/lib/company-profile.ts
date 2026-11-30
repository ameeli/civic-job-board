import {
  COMPANY_PROFILE_MODEL,
  emptyCompanyProfile,
  employerKey,
  type CompanyProfile,
} from "@civic-job-board/core/company-profile";
import { readCompanyProfile, readEmployerJobs, readJob, saveCompanyProfile, type CompanyProfileRow, type Db } from "@civic-job-board/db";
import { findCompanySources, type FindCompanySources } from "./company-sources";
import { errorMessage } from "./error-message";
import { requestGeminiCompanyProfile } from "./gemini-company-profile";

/** What the Company tab shows for a job. Plain data, so a server action can return it. */
export type CompanyProfileResult =
  | { status: "ready"; profile: CompanyProfile; generatedAt: string }
  | { status: "no-employer" }
  | { status: "not-found" }
  | { status: "error"; message: string };

export interface CompanyProfileDeps {
  apiKey: string | undefined;
  findSources: FindCompanySources;
  requestProfile: typeof requestGeminiCompanyProfile;
}

const defaultDeps = (): CompanyProfileDeps => ({
  apiKey: process.env.GEMINI_API_KEY,
  findSources: findCompanySources,
  requestProfile: requestGeminiCompanyProfile,
});

// How many of the employer's jobs the source finder sees.
const EMPLOYER_JOBS_READ = 5;

// One generation per employer at a time in this instance; a second open waits for the first.
const generating = new Map<string, Promise<CompanyProfileResult>>();

/**
 * The company profile for a job's employer: the saved one when there is one (no AI call),
 * otherwise a new one from the employer's web sources, saved for every later open by any
 * job with the same normalized employer name. Failures are returned, never saved, so the
 * next open tries again.
 */
export async function loadCompanyProfile(
  db: Db, jobId: string, deps: CompanyProfileDeps = defaultDeps(),
): Promise<CompanyProfileResult> {
  const job = await readJob(db, jobId);
  if (!job) return { status: "not-found" };
  const key = job.employerName ? employerKey(job.employerName) : "";
  if (!job.employerName || !key) return { status: "no-employer" };

  const saved = await readCompanyProfile(db, key);
  if (saved) return ready(saved);

  let pending = generating.get(key);
  if (!pending) {
    pending = generateCompanyProfile(db, key, job.employerName, deps).finally(() => generating.delete(key));
    generating.set(key, pending);
  }
  return pending;
}

function ready(row: CompanyProfileRow): CompanyProfileResult {
  return { status: "ready", profile: row.profile as CompanyProfile, generatedAt: row.generatedAt.toISOString() };
}

function failed(key: string, step: string, error: string, message: string): CompanyProfileResult {
  // Never logs secrets or source text.
  console.error(`[company-profile] failed employer_key=${JSON.stringify(key)} step=${step} error=${JSON.stringify(error)}`);
  return { status: "error", message };
}

async function generateCompanyProfile(
  db: Db, key: string, employerName: string, deps: CompanyProfileDeps,
): Promise<CompanyProfileResult> {
  if (!deps.apiKey) {
    return failed(key, "config", "GEMINI_API_KEY is not set", "Company profiles need a Gemini API key, and GEMINI_API_KEY is not set.");
  }

  let sources;
  try {
    sources = await deps.findSources({ name: employerName, jobs: await readEmployerJobs(db, employerName, EMPLOYER_JOBS_READ) });
  } catch (cause) {
    const error = errorMessage(cause);
    return failed(key, "sources", error, `Couldn't look up ${employerName} (${error}).`);
  }

  let profile = emptyCompanyProfile();
  // With nothing to cite there is nothing to ask; the empty profile is saved as the answer.
  if (sources.length > 0) {
    const answer = await deps.requestProfile(deps.apiKey, employerName, sources);
    if (answer.outcome === "unreadable") {
      return failed(key, "gemini", "unreadable answer", "Gemini's answer couldn't be read.");
    }
    if (answer.outcome === "failed") {
      const message = answer.status === 429 ? "Gemini's free-tier limit is used up for now. Try again in a minute."
        : answer.status === 503 ? "Gemini is overloaded right now. Try again in a moment."
        : `Gemini didn't answer (${answer.error}).`;
      return failed(key, "gemini", answer.error, message);
    }
    profile = answer.profile;
  }

  return ready(await saveCompanyProfile(db, { employerKey: key, employerName, profile, model: COMPANY_PROFILE_MODEL }));
}
