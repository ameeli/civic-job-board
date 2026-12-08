import { COMPANY_PROFILE_MODEL, employerKey, type CompanyFacts, type CompanyProfile, type CompanySource } from "@civic-job-board/core/company-profile";
import { readCompanyProfile, readEmployerJobs, readJob, saveCompanyProfile, type CompanyProfileRow, type Db } from "@civic-job-board/db";
import { findCompanySources, type FindCompanySources } from "./company-sources";
import { errorMessage } from "./error-message";
import { requestGeminiCompanyProfile } from "./gemini-company-profile";

/** What the Company tab shows for a job. Plain data, so a server action can return it. */
export type CompanyProfileResult =
  | { status: "ready"; profile: CompanyProfile; generatedAt: string }
  | { status: "no-employer" }
  | { status: "no-sources" }
  | { status: "not-found" }
  | { status: "error"; message: string; facts?: CompanyFacts };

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
  const employer = { name: employerName, jobs: await readEmployerJobs(db, employerName, EMPLOYER_JOBS_READ) };
  let sources: CompanySource[];
  try {
    sources = await deps.findSources(employer);
  } catch (cause) {
    const error = errorMessage(cause);
    return failed(key, error, `The company's sources couldn't be read (${error}). Try again in a moment.`);
  }
  if (sources.length === 0) return { status: "no-sources" };
  // The facts come from the sources' data as they are, never through the model.
  const facts = sources.find(source => source.facts)?.facts;
  if (!deps.apiKey) {
    return failed(key, "GEMINI_API_KEY is not set", "Company profiles need a Gemini API key, and GEMINI_API_KEY is not set.", facts);
  }

  const answer = await deps.requestProfile(deps.apiKey, employerName, sources);
  if (answer.outcome === "unreadable") return failed(key, "unreadable answer", "Gemini's answer couldn't be read.", facts);
  if (answer.outcome === "failed") {
    const message = answer.status === 429 ? "Gemini's free-tier limit is used up for now. Try again in a minute."
      : answer.status === 503 ? "Gemini is overloaded right now. Try again in a moment."
      : `Gemini didn't answer (${answer.error}).`;
    return failed(key, answer.error, message, facts);
  }
  const profile: CompanyProfile = facts ? { ...answer.profile, facts } : answer.profile;
  // Two opens at once may both generate; the first save wins and both show it.
  return ready(await saveCompanyProfile(db, { employerKey: key, employerName, profile, model: COMPANY_PROFILE_MODEL }));
}

function ready(row: CompanyProfileRow): CompanyProfileResult {
  return { status: "ready", profile: row.profile as CompanyProfile, generatedAt: row.generatedAt.toISOString() };
}

function failed(key: string, error: string, message: string, facts?: CompanyFacts): CompanyProfileResult {
  // Never logs secrets or source text.
  console.error(`[company-profile] failed employer_key=${JSON.stringify(key)} error=${JSON.stringify(error)}`);
  return { status: "error", message, ...(facts && { facts }) };
}
