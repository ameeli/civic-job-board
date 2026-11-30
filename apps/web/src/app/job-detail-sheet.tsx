import { jobTagLabels } from "@civic-job-board/core/job-tags";
import type { readJob } from "@civic-job-board/db";
import Link from "next/link";
import { employerInitials, formatPostedDate, sourceName } from "@/lib/job-display";
import { JobDetailTabs, type JobDetailTab } from "./job-detail-tabs";
import { SheetDialog } from "./sheet-dialog";
import styles from "./job-detail-sheet.module.css";

type Job = NonNullable<Awaited<ReturnType<typeof readJob>>>;

/** The job detail sheet over the home page; null `job` shows a not-found state. */
export function JobDetailSheet({ job, openerId, tab }: { job: Job | null; openerId: string; tab: JobDetailTab }) {
  return (
    <SheetDialog openerId={openerId}>
      <div className={styles.bar}>
        <Link href="/" scroll={false} className="button button-quiet">
          Close
        </Link>
      </div>
      <div className={styles.body}>{job ? <JobDetail key={job.id} job={job} tab={tab} /> : <JobNotFound />}</div>
    </SheetDialog>
  );
}

function JobNotFound() {
  return (
    <div className={styles.head}>
      <h2 id="sheet-title">Job not found</h2>
      <p className={styles.muted}>It may have been merged into another job, or the link is wrong.</p>
    </div>
  );
}

function JobDetail({ job, tab }: { job: Job; tab: JobDetailTab }) {
  const applyUrl = job.applyUrl || job.listings[0]?.sourceUrl;
  const tags = job.roleTags && job.sectorTags && job.seniority
    ? jobTagLabels({ roleTags: job.roleTags, sectorTags: job.sectorTags, seniority: job.seniority })
    : null;

  return (
    <>
      <header className={styles.head}>
        {job.employerName && (
          <p className={styles.employer}>
            <span className="employer-badge" aria-hidden="true">{employerInitials(job.employerName)}</span>
            {job.employerName}
          </p>
        )}
        <h2 id="sheet-title">{job.title}</h2>
        {(job.location || job.salary) && (
          <p className={styles.muted}>{[job.location, job.salary].filter(Boolean).join(" · ")}</p>
        )}
        {applyUrl && (
          <a href={applyUrl} target="_blank" rel="noreferrer" className={`button button-primary ${styles.apply}`}>
            Apply
          </a>
        )}
      </header>
      <JobDetailTabs
        jobId={job.id}
        company={job.employerName ? { name: job.employerName, initials: employerInitials(job.employerName) } : null}
        initialTab={tab}
        rolePanel={
          <div className={styles.role}>
            {job.summary && <p className={styles.summary}>{job.summary}</p>}
            <dl className={styles.facts}>
              {tags && (
                <>
                  <dt>Roles</dt>
                  <dd>{tags.roles.join(", ")}</dd>
                  <dt>Sectors</dt>
                  <dd>{tags.sectors.join(", ")}</dd>
                  <dt>Seniority</dt>
                  <dd>{tags.seniority}</dd>
                </>
              )}
              <dt>Sources</dt>
              <dd>
                {job.listings.map((listing, index) => (
                  <span key={listing.source}>
                    {index > 0 && ", "}
                    <a href={listing.sourceUrl} target="_blank" rel="noreferrer">{sourceName(listing.source)}</a>
                  </span>
                ))}
              </dd>
              {job.postedAt && (
                <>
                  <dt>Posted</dt>
                  <dd>{formatPostedDate(job.postedAt)}</dd>
                </>
              )}
            </dl>
            {job.description && (
              <details className={styles.description}>
                <summary>Full description</summary>
                {/* Stored descriptions are plain text; React escapes it and CSS keeps its line breaks. */}
                <p>{job.description}</p>
              </details>
            )}
          </div>
        }
      />
    </>
  );
}
