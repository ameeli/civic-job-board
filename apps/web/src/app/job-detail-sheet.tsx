import { jobTagLabels } from "@civic-job-board/core/job-tags";
import type { readJob } from "@civic-job-board/db";
import Link from "next/link";
import { formatPostedDate, sourceName } from "@/lib/job-display";
import { EmployerIdentity } from "./employer-identity";
import { ExternalLink } from "./external-link";
import { JobDetailTabs } from "./job-detail-tabs";
import { SheetDialog } from "./sheet-dialog";
import styles from "./job-detail-sheet.module.css";

type Job = NonNullable<Awaited<ReturnType<typeof readJob>>>;

/** The job detail sheet over the home page; null `job` shows a not-found state. */
export function JobDetailSheet({ job, openerId }: { job: Job | null; openerId: string }) {
  return (
    <SheetDialog openerId={openerId}>
      <div className={styles.bar}>
        <Link href="/" scroll={false} className="button button-quiet">
          Close
        </Link>
      </div>
      <div className={styles.body}>{job ? <JobDetail key={job.id} job={job} /> : <JobNotFound />}</div>
    </SheetDialog>
  );
}

function JobNotFound() {
  return (
    <div className={styles.head}>
      <h2 id="sheet-title">Job not found</h2>
      <p className="muted">It may have been merged into another job, or the link is wrong.</p>
    </div>
  );
}

function JobDetail({ job }: { job: Job }) {
  const applyUrl = job.applyUrl || job.listings[0]?.sourceUrl;
  const tags = job.roleTags && job.sectorTags && job.seniority
    ? jobTagLabels({ roleTags: job.roleTags, sectorTags: job.sectorTags, seniority: job.seniority })
    : null;

  return (
    <>
      <header className={styles.head}>
        {job.employerName && <EmployerIdentity name={job.employerName} />}
        <h2 id="sheet-title">{job.title}</h2>
        {(job.location || job.salary) && (
          <p className="muted">{[job.location, job.salary].filter(Boolean).join(" · ")}</p>
        )}
        {applyUrl && (
          <ExternalLink href={applyUrl} className={`button button-primary ${styles.apply}`}>
            Apply
          </ExternalLink>
        )}
      </header>
      <JobDetailTabs
        jobId={job.id}
        employerName={job.employerName}
      >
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
                <ExternalLink href={listing.sourceUrl}>{sourceName(listing.source)}</ExternalLink>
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
          <details className={`${styles.description} divider-top`}>
            <summary>Full description</summary>
            {/* Stored descriptions are plain text; React escapes it and CSS keeps its line breaks. */}
            <p>{job.description}</p>
          </details>
        )}
      </JobDetailTabs>
    </>
  );
}
