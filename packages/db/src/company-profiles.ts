import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { companyProfiles, jobListings, jobs } from "./schema";

export type CompanyProfileRow = typeof companyProfiles.$inferSelect;

const takeType = sql`jsonb_typeof(${companyProfiles.profile}->'take')`;

/** The cached profile for a normalized employer key, requiring a take by default. */
export async function readCompanyProfile(
  db: Db, employerKey: string, { includeWithoutTake = false } = {},
): Promise<CompanyProfileRow | null> {
  const [row] = await db.select().from(companyProfiles).where(and(
    eq(companyProfiles.employerKey, employerKey),
    includeWithoutTake ? undefined : sql`${takeType} = 'object'`,
  ));
  return row ?? null;
}

/**
 * Saves a generated profile and returns the first saved row with a take for the employer.
 */
export async function saveCompanyProfile(
  db: Db, profile: { employerKey: string; employerName: string; profile: unknown; model: string },
): Promise<CompanyProfileRow> {
  const [saved] = await db.insert(companyProfiles).values(profile).onConflictDoUpdate({
    target: companyProfiles.employerKey,
    set: { employerName: profile.employerName, profile: profile.profile, model: profile.model, generatedAt: sql`now()` },
    setWhere: sql`${takeType} is distinct from 'object'`,
  }).returning();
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
