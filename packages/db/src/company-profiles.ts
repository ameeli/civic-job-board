import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { companyProfiles, jobListings, jobs } from "./schema";

export type CompanyProfileRow = typeof companyProfiles.$inferSelect;

/** The cached profile for a normalized employer key, or null when none is saved yet. */
export async function readCompanyProfile(db: Db, employerKey: string): Promise<CompanyProfileRow | null> {
  const [row] = await db.select().from(companyProfiles).where(eq(companyProfiles.employerKey, employerKey));
  return row ?? null;
}

/**
 * Saves a generated profile unless one is already saved for the employer, and returns the
 * saved row: when two requests generate at once, the first save wins and both see it.
 */
export async function saveCompanyProfile(
  db: Db, profile: { employerKey: string; employerName: string; profile: unknown; model: string },
): Promise<CompanyProfileRow> {
  const [saved] = await db.insert(companyProfiles).values(profile).onConflictDoNothing().returning();
  return saved ?? (await readCompanyProfile(db, profile.employerKey))!;
}

/**
 * Up to `limit` jobs with exactly this employer name, newest posted first. Only text
 * whose recorded listing still belongs to the job is safe to cite; that listing supplies
 * the source and link. Legacy text and text left behind by a departed listing are omitted.
 */
export function readEmployerJobs(db: Db, employerName: string, limit: number) {
  return db.select({
    title: jobs.title, location: jobs.location, description: jobs.description,
    source: jobListings.source,
    sourceUrl: jobListings.sourceUrl,
  }).from(jobs).innerJoin(jobListings, and(
    eq(jobListings.jobId, jobs.id),
    eq(jobListings.source, jobs.textSource),
    eq(jobListings.sourceJobId, jobs.textSourceJobId),
  ))
    .where(eq(jobs.employerName, employerName))
    .orderBy(sql`${jobs.postedAt} desc nulls last`, jobs.id).limit(limit);
}
