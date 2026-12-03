import { CTFG_SOURCE } from "@civic-job-board/core/civic-tech-field-guide";
import { readJob, readJobs, readSourceProblems } from "@civic-job-board/db";
import { getDb } from "@/lib/db";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAllowedSession } from "@/lib/auth";
import { JOB_SOURCES } from "@/lib/daily-check";
import { formatDate } from "@/lib/format";
import { sourceName } from "@/lib/job-display";
import { signOut } from "./actions";
import { quietButton } from "./button";
import { JobCard } from "./job-card";
import { TodayHeading } from "./today-heading";
import { JobDetailSheet } from "./job-detail-sheet";
import { Notice } from "./notice";

/** The saved jobs; `?job=<id>` also opens that job's detail sheet. */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  // The proxy already requires a session; this keeps the page safe on its own.
  const session = await getAllowedSession(await headers());
  if (!session) {
    redirect("/sign-in");
  }

  const { job: openJobId } = await searchParams;
  const db = getDb();
  const [jobs, openJob, sourceProblems] = await Promise.all([
    readJobs(db),
    typeof openJobId === "string" ? readJob(db, openJobId) : undefined,
    readSourceProblems(db, JOB_SOURCES, new Date()),
  ]);

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line px-7 py-3 max-sm:px-4">
        <h1 className="text-25 tracking-[-0.02em]">Civic Job Board</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <span className="min-w-0 text-15 text-ink-muted">
            Signed in as {session.user.email}
          </span>
          <form action={signOut}>
            <button type="submit" className={quietButton}>
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto grid max-w-200 gap-5 px-6 pt-7.5 pb-14 max-sm:px-4">
        <div>
          <TodayHeading />
          <p className="mt-2 text-14.5 text-ink-muted">{jobs.length} {jobs.length === 1 ? "job" : "jobs"}</p>
        </div>
        {(sourceProblems.failed.length > 0 || sourceProblems.stale.length > 0) && (
          <Notice tone="warn" role="status">
            {sourceProblems.failed.length > 0 && (
              <div>Last daily check failed or found nothing for: {sourceProblems.failed.map(sourceName).join(", ")}</div>
            )}
            {sourceProblems.stale.map(({ source, lastStartedAt }) => (
              <div key={source}>{sourceName(source)}: not checked since <span className="whitespace-nowrap">{formatDate(lastStartedAt, { year: false, timeZone: "UTC" })}</span></div>
            ))}
          </Notice>
        )}
        {jobs.length ? (
          <div className="grid gap-3">
            {jobs.map(job => <JobCard key={job.id} job={job} />)}
          </div>
        ) : (
          <p className="text-ink-muted">No jobs saved yet - run the daily check</p>
        )}
        {jobs.some((job) => job.sources.includes(CTFG_SOURCE)) && (
          <p className="text-13 text-ink-muted">
            Jobs from the <a href="https://civictech.guide">Civic Tech Field Guide</a> are shared under{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
          </p>
        )}
      </main>
      {openJob !== undefined && <JobDetailSheet job={openJob} openerId={`job-${openJobId}`} />}
    </>
  );
}
