import {
  isEmptyCompanyProfile,
  PROFILE_SECTIONS,
  type CitedClaim,
  type CompanyProfile,
  type ProfileSection,
} from "@civic-job-board/core/company-profile";
import { Fragment, type ReactNode } from "react";
import { formatDate } from "@/lib/format";
import { EmployerIdentity } from "./employer-identity";
import { ExternalLink } from "./external-link";
import { SparkleIcon } from "./icons";
import { Notice } from "./notice";
import styles from "./company-tab.module.css";

type Sources = CompanyProfile["sources"];

/** A claim's sentence and its numbered source links; the last word and the links wrap as one. */
function Claim({ claim, sources }: { claim: CitedClaim; sources: Sources }) {
  const split = claim.text.lastIndexOf(" ") + 1;
  return (
    <>
      {claim.text.slice(0, split)}
      <span className="nowrap">
        {claim.text.slice(split)}
        {claim.sources.map(number => {
          const source = sources[number - 1]!;
          return (
            <ExternalLink
              key={number}
              className={`${styles.numChip} ${styles.citation}`}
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

function Section({ section, claims, sources }: { section: ProfileSection; claims: CitedClaim[]; sources: Sources }) {
  const headingId = `company-${section}`;
  return (
    <section className="stack" aria-labelledby={headingId}>
      <h4 id={headingId} className={`${styles.label} muted`}>{PROFILE_SECTIONS[section]}</h4>
      {claims.length === 0 ? (
        <p className={`${styles.none} faint`}>Nothing about this in the sources.</p>
      ) : section === "recentNews" ? (
        <ul className={styles.claimList}>
          {claims.map((claim, index) => <li key={index}><Claim claim={claim} sources={sources} /></li>)}
        </ul>
      ) : (
        <p className={styles.prose}>
          {claims.map((claim, index) => (
            <Fragment key={index}>{index > 0 && " "}<Claim claim={claim} sources={sources} /></Fragment>
          ))}
        </p>
      )}
    </section>
  );
}

function SourceList({ sources }: { sources: Sources }) {
  return (
    <section className="stack" aria-labelledby="company-sources">
      <h4 id="company-sources" className={`${styles.label} muted`}>Sources</h4>
      <ol className={`${styles.sourceList} list-reset`}>
        {sources.map((source, index) => (
          <li key={index}>
            <span className={`${styles.numChip} ${styles.sourceNumber}`} aria-hidden="true">{index + 1}</span>
            <span className={styles.sourceText}>
              <ExternalLink href={source.url}>{source.title}</ExternalLink>
              <span className={`${styles.sourceMeta} faint`}>{source.publisher}</span>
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
    <div className={styles.company} aria-busy={busy || undefined}>
      <EmployerIdentity name={employerName} size="lg" />
      {children}
    </div>
  );
}

/** Shown when the employer's job listings have nothing to cite, instead of an uncited summary. */
export function CompanyNoSummary({ employerName }: { employerName: string }) {
  return (
    <Company employerName={employerName}>
      <Notice tone="empty" title="No company summary">
        <p className="muted">
          Its job listings here say nothing citable about the company, so there is no summary rather than an uncited one.
        </p>
      </Notice>
    </Company>
  );
}

/** Shown for a job whose listing names no employer. */
export function CompanyNoEmployer() {
  return (
    <Notice tone="empty" title="No employer listed">
      <p className="muted">This listing doesn&apos;t name its employer, so there is no company to look up.</p>
    </Notice>
  );
}

/** A generated company profile: cited sections and the cited sources. */
export function CompanyProfileView({ employerName, profile, generatedAt }: {
  employerName: string; profile: CompanyProfile; generatedAt: string;
}) {
  if (isEmptyCompanyProfile(profile)) return <CompanyNoSummary employerName={employerName} />;

  const count = profile.sources.length;
  return (
    <Company employerName={employerName}>
      <p className={styles.aiLine}>
        <span className={styles.aiLabel}><SparkleIcon />AI company summary</span>
        <span className="muted"> · Gemini · {count} {count === 1 ? "source" : "sources"} cited</span>
      </p>
      {(Object.keys(PROFILE_SECTIONS) as ProfileSection[]).map(section => (
        <Section key={section} section={section} claims={profile.sections[section]} sources={profile.sources} />
      ))}
      <SourceList sources={profile.sources} />
      <p className={`${styles.generated} divider-top faint`}>
        Generated <time dateTime={generatedAt}>{formatDate(new Date(generatedAt))}</time> by Gemini
        from this employer&apos;s job listings. AI summaries can be wrong, so check the sources before relying on them.
      </p>
    </Company>
  );
}

/** Shown while the profile is being written. */
export function CompanyLoading({ employerName }: { employerName: string }) {
  return (
    <Company employerName={employerName} busy>
      <div role="status" className={`${styles.loadingText} stack stack-tight`}>
        <p className={styles.aiLabel}><SparkleIcon />Researching {employerName}…</p>
        <p className="muted">
          Reading its job listings and writing a cited summary. The first look can take a few seconds; after that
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
      <button type="button" className={`button button-quiet ${styles.retry}`} onClick={onRetry}>Try again</button>
    </Company>
  );
}
