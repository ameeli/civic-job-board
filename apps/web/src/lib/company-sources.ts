import type { CompanySource } from "@civic-job-board/core/company-profile";
import { sourceName } from "./job-display";
import { findWikimediaSources } from "./wikimedia-sources";

/** What source finders know about the employer: its name and some of its saved jobs. */
export interface Employer {
  name: string;
  jobs: { title: string; location: string | null; description: string; source: string; sourceUrl: string }[];
}

/**
 * Finds pages about an employer for its profile to cite. This is the swappable step: other
 * finders (a search API) can add sources without changing the profile's prompt, cache, or
 * display. A finder throws when a source can't be reached, so a profile is never saved
 * from a partial look.
 */
export type FindCompanySources = (employer: Employer) => Promise<CompanySource[]>;

const MAX_LISTING_SOURCES = 3;
const MAX_LISTING_CHARS = 3_000;
// Shorter descriptions (for example DSCovery's "Practice: Engineering") say nothing about the employer.
const MIN_LISTING_CHARS = 80;

/** The employer's own job listings on the boards this app reads, one source per listing page. */
export const findListingSources: FindCompanySources = async (employer) => {
  // A newsletter issue can list several of the employer's jobs on one page; cite that page once.
  const seen = new Set<string>();
  return employer.jobs
    .filter(job => job.description.trim().length >= MIN_LISTING_CHARS && !seen.has(job.sourceUrl) && seen.add(job.sourceUrl))
    .slice(0, MAX_LISTING_SOURCES)
    .map(job => ({
      url: job.sourceUrl,
      title: `${job.title}, job listing`,
      publisher: sourceName(job.source),
      text: [
        `Job at ${employer.name}: ${job.title}`,
        job.location && `Location: ${job.location}`,
        job.description.trim().slice(0, MAX_LISTING_CHARS),
      ].filter(Boolean).join("\n"),
    }));
};

/** Every free, keyless source: the employer's job listings here, then its Wikipedia article and Wikidata facts. */
export const findCompanySources: FindCompanySources = async (employer) =>
  (await Promise.all([findListingSources(employer), findWikimediaSources(employer)])).flat();
