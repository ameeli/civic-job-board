import {
  isEmptyCompanyProfile,
  PROFILE_SECTIONS,
  TAKE_LISTS,
  type CitedClaim,
  type CompanyProfile,
  type ProfileSection,
  type TakeList,
} from "@civic-job-board/core/company-profile";
import { Fragment, type ReactNode } from "react";
import { formatDate } from "@/lib/format";
import { quietButton } from "./button";
import { EmployerIdentity } from "./employer-identity";
import { ExternalLink } from "./external-link";
import { SparkleIcon } from "./icons";
import { Notice } from "./notice";

type Sources = CompanyProfile["sources"];

// A small numbered box: a citation after a sentence, or a source's number in the list.
const numberChip = "inline-grid place-items-center rounded-sm bg-chip px-1 leading-none font-semibold text-ink-muted";

/** Marks AI-written text with a sparkle. */
function AiLabel({ children }: { children: ReactNode }) {
  // The icon is inline, so it stays on the first line when the label wraps.
  return <span className="font-semibold text-ai-ink"><SparkleIcon className="mr-1.5 align-[-2px]" />{children}</span>;
}

/** A section's small uppercase label. */
function Label({ id, children }: { id: string; children: ReactNode }) {
  return <h4 id={id} className="text-12 font-semibold tracking-[0.08em] text-ink-muted uppercase">{children}</h4>;
}

/** A claim's sentence and its numbered source links; the last word and the links wrap as one. */
function Claim({ claim, sources }: { claim: CitedClaim; sources: Sources }) {
  const split = claim.text.lastIndexOf(" ") + 1;
  return (
    <>
      {claim.text.slice(0, split)}
      <span className="whitespace-nowrap">
        {claim.text.slice(split)}
        {claim.sources.map(number => {
          const source = sources[number - 1]!;
          return (
            <ExternalLink
              key={number}
              className={`${numberChip} ml-0.75 h-4.5 min-w-4.5 align-[2px] text-11 no-underline hover:bg-accent hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent`}
              href={source.url}
              title={`${source.title} (${source.publisher})`}
              aria-label={`Source ${number}: ${source.title}`}
            >
              {number}
            </ExternalLink>
          );
        })}
      </span>
    </>
  );
}

/** Claims as a bulleted list. */
function ClaimList({ claims, sources }: { claims: CitedClaim[]; sources: Sources }) {
  return (
    <ul className="grid list-disc gap-1.5 pl-5 leading-[1.55] marker:text-ink-faint">
      {claims.map((claim, index) => <li key={index}><Claim claim={claim} sources={sources} /></li>)}
    </ul>
  );
}

const nothingInSources = <p className="text-14 text-ink-faint italic">Nothing about this in the sources.</p>;

function Section({ section, claims, sources }: { section: ProfileSection; claims: CitedClaim[]; sources: Sources }) {
  const headingId = `company-${section}`;
  return (
    <section className="grid gap-2" aria-labelledby={headingId}>
      <Label id={headingId}>{PROFILE_SECTIONS[section]}</Label>
      {claims.length === 0 ? (
        nothingInSources
      ) : section === "recentNews" ? (
        <ClaimList claims={claims} sources={sources} />
      ) : (
        <p className="leading-[1.6]">
          {claims.map((claim, index) => (
            <Fragment key={index}>{index > 0 && " "}<Claim claim={claim} sources={sources} /></Fragment>
          ))}
        </p>
      )}
    </section>
  );
}

// Each take list's heading color, shown as the heading's text and its leading dot.
const TAKE_COLORS: Record<TakeList, string> = { great: "text-accent", knowBefore: "text-warn-ink" };

/** The opinionated take: two lists side by side (stacked on phones), each point citing its sources. */
function OurTake({ take, sources }: { take: NonNullable<CompanyProfile["take"]>; sources: Sources }) {
  return (
    <section className="grid gap-3.5 rounded-[14px] border border-line bg-paper px-5 pt-4.5 pb-5 max-sm:p-4" aria-labelledby="company-take">
      <h4 id="company-take" className="flex items-center gap-2 font-heading text-19 font-semibold">
        <SparkleIcon className="text-ai-ink" />Our take
      </h4>
      <div className="grid grid-cols-2 gap-5 max-sm:grid-cols-1">
        {(Object.keys(TAKE_LISTS) as TakeList[]).map(list => (
          <section key={list} className="grid content-start gap-2 text-15" aria-labelledby={`company-take-${list}`}>
            <h5
              id={`company-take-${list}`}
              className={`flex items-center gap-2 text-14 font-[650] before:size-2 before:rounded-full before:bg-current ${TAKE_COLORS[list]}`}
            >
              {TAKE_LISTS[list]}
            </h5>
            {take[list].length === 0 ? nothingInSources : <ClaimList claims={take[list]} sources={sources} />}
          </section>
        ))}
      </div>
    </section>
  );
}

function SourceList({ sources }: { sources: Sources }) {
  return (
    <section className="grid gap-2" aria-labelledby="company-sources">
      <Label id="company-sources">Sources</Label>
      <ol className="grid gap-2.5 text-15">
        {sources.map((source, index) => (
          <li key={index} className="flex items-start gap-2.5">
            <span className={`${numberChip} h-5 min-w-5 flex-none text-12`} aria-hidden="true">{index + 1}</span>
            <span className="grid min-w-0">
              <ExternalLink href={source.url} className="font-[550] no-underline hover:underline">{source.title}</ExternalLink>
              <span className="text-13 text-ink-faint">{source.publisher}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The Company tab's layout: the employer's identity over the given content. */
function Company({ employerName, busy, children }: { employerName: string; busy?: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-5.5" aria-busy={busy || undefined}>
      <EmployerIdentity name={employerName} size="lg" />
      {children}
    </div>
  );
}

/** Shown when the employer's sources have nothing to cite, instead of an uncited summary. */
export function CompanyNoSummary({ employerName }: { employerName: string }) {
  return (
    <Company employerName={employerName}>
      <Notice tone="empty" title="No company summary">
        <p className="text-ink-muted">
          This employer&apos;s job listings don&apos;t say anything we can cite, and we couldn&apos;t find a Wikipedia
          article that&apos;s clearly about it, so there&apos;s no summary.
        </p>
      </Notice>
    </Company>
  );
}

/** Shown for a job whose listing names no employer. */
export function CompanyNoEmployer() {
  return (
    <Notice tone="empty" title="No employer listed">
      <p className="text-ink-muted">This listing doesn&apos;t name its employer, so there is no company to look up.</p>
    </Notice>
  );
}

/** A generated company profile: cited sections, the opinionated take, and the cited sources. */
export function CompanyProfileView({ employerName, profile, generatedAt }: {
  employerName: string; profile: CompanyProfile; generatedAt: string;
}) {
  if (isEmptyCompanyProfile(profile)) return <CompanyNoSummary employerName={employerName} />;

  const count = profile.sources.length;
  return (
    <Company employerName={employerName}>
      <p className="-mb-2.5 text-13">
        <AiLabel>AI company summary</AiLabel>
        <span className="text-ink-muted"> · Gemini · {count} {count === 1 ? "source" : "sources"} cited</span>
      </p>
      {(Object.keys(PROFILE_SECTIONS) as ProfileSection[]).map(section => (
        <Section key={section} section={section} claims={profile.sections[section]} sources={profile.sources} />
      ))}
      {profile.take && <OurTake take={profile.take} sources={profile.sources} />}
      <SourceList sources={profile.sources} />
      <p className="border-t border-line pt-4 text-13 text-ink-faint">
        Generated <time dateTime={generatedAt}>{formatDate(new Date(generatedAt))}</time> by Gemini
        from the sources above. AI summaries can be wrong, so check the sources before relying on them.
      </p>
    </Company>
  );
}

/** Shown while the profile is being written. */
export function CompanyLoading({ employerName }: { employerName: string }) {
  return (
    <Company employerName={employerName} busy>
      <div role="status" className="grid gap-1 text-15">
        <p><AiLabel>Researching {employerName}…</AiLabel></p>
        <p className="text-ink-muted">
          Reading its job listings, Wikipedia and Wikidata and writing a cited summary. The first look can take a few seconds; after that
          it opens instantly.
        </p>
      </div>
    </Company>
  );
}

/** Shown when the profile could not be made; nothing was saved, so trying again starts over. */
export function CompanyError({ employerName, message, onRetry }: { employerName: string; message: string; onRetry: () => void }) {
  return (
    <Company employerName={employerName}>
      <Notice tone="danger" role="alert" title="Couldn't build the company profile">
        <p>{message}</p>
      </Notice>
      <button type="button" className={`${quietButton} justify-self-start`} onClick={onRetry}>Try again</button>
    </Company>
  );
}
