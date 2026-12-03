import { jobTagLabels } from "@civic-job-board/core/job-tags";
import Link from "next/link";
import type { readJobs } from "@civic-job-board/db";
import { formatPostedDate, sourceName } from "@/lib/job-display";
import { EmployerIdentity } from "./employer-identity";

type Job = Awaited<ReturnType<typeof readJobs>>[number];

const chip = "inline-flex min-h-5.5 items-center rounded-full px-2.25 py-0.5 text-12 leading-[1.2]";

/** One job in the inbox feed; the whole card opens the job detail sheet. */
export function JobCard({ job }: { job: Job }) {
  const tags = job.roleTags && job.sectorTags && job.seniority
    ? jobTagLabels({ roleTags: job.roleTags, sectorTags: job.sectorTags, seniority: job.seniority })
    : null;
  const [firstSource, ...otherSources] = job.sources.map(sourceName);
  const details = [job.location, tags?.seniority].filter(Boolean);

  return (
    <article className="relative rounded-[18px] border border-line bg-surface pt-4.5 pr-5 pb-3 pl-5.5 text-14 shadow-card transition-[box-shadow,border-color] duration-150 ease-[ease] hover:border-line-strong hover:shadow-card-hover focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-accent max-sm:px-4 max-sm:pt-4 max-sm:pb-2.5">
      <EmployerIdentity name={job.employerName}>
        {job.postedAt && (
          <time className="self-start pt-0.5 text-12.5 whitespace-nowrap text-ink-faint" dateTime={job.postedAt.toISOString()}>
            {formatPostedDate(job.postedAt)}
          </time>
        )}
      </EmployerIdentity>
      <h3 className="mt-3.5 mb-1.75 text-21 leading-tight tracking-[-0.012em]">
        {/* The title link covers the whole card. */}
        <Link
          id={`job-${job.id}`}
          href={`/?job=${job.id}`}
          scroll={false}
          className="text-inherit no-underline focus-visible:outline-none after:absolute after:inset-0 after:rounded-[inherit]"
        >
          {job.title}
        </Link>
      </h3>
      {details.length > 0 && (
        <p className="flex flex-wrap gap-x-2 gap-y-1 text-13.5 text-ink-muted">
          {details.map(detail => (
            <span key={detail} className="not-first:before:mr-2 not-first:before:text-ink-faint not-first:before:content-['·']">{detail}</span>
          ))}
        </p>
      )}
      {job.summary && <p className="mt-2.5 text-ink-muted">{job.summary}</p>}
      {tags && tags.roles.length + tags.sectors.length > 0 && (
        <ul className="mt-3.25 flex flex-wrap gap-1.5" aria-label="Tags">
          {tags.roles.map(role => <li key={role} className={`${chip} bg-chip-role font-medium text-chip-role-ink`}>{role}</li>)}
          {tags.sectors.map(sector => <li key={sector} className={`${chip} font-medium text-ink-muted [box-shadow:inset_0_0_0_1px_var(--color-line)]`}>{sector}</li>)}
        </ul>
      )}
      <p className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-dashed border-line-strong pt-2.5 text-12.5">
        <span className="text-ink-faint">via</span> {firstSource}
        {otherSources.length > 0 && (
          <>
            {" "}<span className="text-ink-faint">· also on</span>
            {otherSources.map(source => <span key={source} className={`${chip} bg-chip font-[550] text-ink-muted`}>{source}</span>)}
          </>
        )}
      </p>
    </article>
  );
}
