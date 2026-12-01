import { COMPANY_PROFILE_MODEL, employerKey, type CompanyProfile } from "@civic-job-board/core/company-profile";
import { readCompanyProfile, readEmployerJobs, readJob, saveCompanyProfile, type CompanyProfileRow, type Db } from "@civic-job-board/db";
import { findListingSources, type FindCompanySources } from "./company-sources";
import { requestGeminiCompanyProfile } from "./gemini-company-profile";

/** What the Company tab shows for a job. Plain data, so a server action can return it. */
export type CompanyProfileResult =
  | { status: "ready"; profile: CompanyProfile; generatedAt: string }
  | { status: "no-employer" }
  | { status: "no-sources" }
  | { status: "not-found" }
  | { status: "error"; message: string };

export interface CompanyProfileDeps {
  apiKey: string | undefined;
  findSources: FindCompanySources;
  requestProfile: typeof requestGeminiCompanyProfile;
}

const defaultDeps = (): CompanyProfileDeps => ({
  apiKey: process.env.GEMINI_API_KEY,
  findSources: findListingSources,
  requestProfile: requestGeminiCompanyProfile,
});

// How many of the employer's jobs the source finder sees.
const EMPLOYER_JOBS_READ = 5;

/**
 * The company profile for a job's employer: the saved one when there is one (no AI call),
 * otherwise a new one written from the employer's sources and saved for every later open by
 * any job with the same normalized employer name. Failures and source-less employers are
 * not saved, so the next open tries again.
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

  const employerName = job.employerName;
  const sources = await deps.findSources({ name: employerName, jobs: await readEmployerJobs(db, employerName, EMPLOYER_JOBS_READ) });
  if (sources.length === 0) return { status: "no-sources" };
  if (!deps.apiKey) {
    return failed(key, "GEMINI_API_KEY is not set", "Company profiles need a Gemini API key, and GEMINI_API_KEY is not set.");
  }

  const answer = await deps.requestProfile(deps.apiKey, employerName, sources);
  if (answer.outcome === "unreadable") return failed(key, "unreadable answer", "Gemini's answer couldn't be read.");
  if (answer.outcome === "failed") {
    const message = answer.status === 429 ? "Gemini's free-tier limit is used up for now. Try again in a minute."
      : answer.status === 503 ? "Gemini is overloaded right now. Try again in a moment."
      : `Gemini didn't answer (${answer.error}).`;
    return failed(key, answer.error, message);
  }
  // Two opens at once may both generate; the first save wins and both show it.
  return ready(await saveCompanyProfile(db, { employerKey: key, employerName, profile: answer.profile, model: COMPANY_PROFILE_MODEL }));
}

function ready(row: CompanyProfileRow): CompanyProfileResult {
  return { status: "ready", profile: row.profile as CompanyProfile, generatedAt: row.generatedAt.toISOString() };
}

function failed(key: string, error: string, message: string): CompanyProfileResult {
  // Never logs secrets or source text.
  console.error(`[company-profile] failed employer_key=${JSON.stringify(key)} error=${JSON.stringify(error)}`);
  return { status: "error", message };
}
