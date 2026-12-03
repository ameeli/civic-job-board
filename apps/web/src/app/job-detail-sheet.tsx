import { jobTagLabels } from "@civic-job-board/core/job-tags";
import type { readJob } from "@civic-job-board/db";
import Link from "next/link";
import { formatPostedDate, sourceName } from "@/lib/job-display";
import { primaryButton, quietButton } from "./button";
import { EmployerIdentity } from "./employer-identity";
import { ExternalLink } from "./external-link";
import { JobDetailTabs } from "./job-detail-tabs";
import { SheetDialog } from "./sheet-dialog";

type Job = NonNullable<Awaited<ReturnType<typeof readJob>>>;

// The sheet's heading block and title, shared by a job and the not-found state.
const head = "grid gap-2.5 pt-7.5 pb-6";
const title = "text-32 max-sm:text-26";

/** The job detail sheet over the home page; null `job` shows a not-found state. */
export function JobDetailSheet({ job, openerId }: { job: Job | null; openerId: string }) {
  return (
    <SheetDialog openerId={openerId}>
      <div className="flex flex-none items-center border-b border-line px-4 py-2">
        <Link href="/" scroll={false} className={quietButton}>
          Close
        </Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-11 pb-11 max-sm:px-4 max-sm:pb-8">
        {job ? <JobDetail key={job.id} job={job} /> : <JobNotFound />}
      </div>
    </SheetDialog>
  );
}

function JobNotFound() {
  return (
    <div className={head}>
      <h2 id="sheet-title" className={title}>Job not found</h2>
      <p className="text-ink-muted">It may have been merged into another job, or the link is wrong.</p>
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
      <header className={head}>
        {job.employerName && <EmployerIdentity name={job.employerName} />}
        <h2 id="sheet-title" className={title}>{job.title}</h2>
        {(job.location || job.salary) && (
          <p className="text-ink-muted">{[job.location, job.salary].filter(Boolean).join(" · ")}</p>
        )}
        {applyUrl && (
          <ExternalLink href={applyUrl} className={`${primaryButton} mt-3 justify-self-start`}>
            Apply
          </ExternalLink>
        )}
      </header>
      <JobDetailTabs
        jobId={job.id}
        employerName={job.employerName}
      >
        {job.summary && <p className="font-heading text-19 leading-[1.42]">{job.summary}</p>}
        <dl className="grid grid-cols-[116px_minmax(0,1fr)] gap-x-4 gap-y-2 text-14 max-sm:grid-cols-[minmax(0,1fr)] max-sm:gap-0.5 [&_dt]:font-semibold [&_dt]:text-ink-muted max-sm:[&_dd+dt]:mt-2">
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
          <details className="border-t border-line pt-5">
            <summary className="cursor-pointer font-semibold">Full description</summary>
            {/* Stored descriptions are plain text; React escapes it and CSS keeps its line breaks. */}
            <p className="mt-3 text-14 leading-[1.6] whitespace-pre-line text-ink-muted">{job.description}</p>
          </details>
        )}
      </JobDetailTabs>
    </>
  );
}
