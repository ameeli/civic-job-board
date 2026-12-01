import {
  isEmptyCompanyProfile,
  PROFILE_SECTIONS,
  type CitedClaim,
  type CompanyProfile,
  type ProfileSection,
} from "@civic-job-board/core/company-profile";
import { Fragment } from "react";
import styles from "./company-tab.module.css";

/** Who the Company tab is about: the employer's name and its badge initials. */
export interface CompanyIdentity {
  name: string;
  initials: string;
}

type Sources = CompanyProfile["sources"];

const generatedDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

function SparkleIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 1.5 7.2 5a1.5 1.5 0 0 0 .9.9L11.5 7 8 8.2a1.5 1.5 0 0 0-.9.9L6 12.5 4.8 9a1.5 1.5 0 0 0-.9-.9L.5 7 4 5.8a1.5 1.5 0 0 0 .9-.9z" fill="currentColor" />
      <path d="M12.5 9.5 13 11l1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z" fill="currentColor" />
    </svg>
  );
}

function Identity({ company }: { company: CompanyIdentity }) {
  return (
    <header className={styles.identity}>
      <span className={`employer-badge ${styles.badge}`} aria-hidden="true">{company.initials}</span>
      <h3 className={styles.name}>{company.name}</h3>
    </header>
  );
}

/** A claim's sentence and its numbered source links; the last word and the links wrap as one. */
function Claim({ claim, sources }: { claim: CitedClaim; sources: Sources }) {
  const split = claim.text.lastIndexOf(" ") + 1;
  return (
    <>
      {claim.text.slice(0, split)}
      <span className={styles.claimEnd}>
        {claim.text.slice(split)}
        {claim.sources.map(number => {
          const source = sources[number - 1]!;
          return (
            <a
              key={number}
              className={styles.citation}
              href={source.url}
              target="_blank"
              rel="noreferrer"
              title={`${source.title} (${source.publisher})`}
              aria-label={`Source ${number}: ${source.title}`}
            >
              {number}
            </a>
          );
        })}
      </span>
    </>
  );
}

function Section({ section, claims, sources }: { section: ProfileSection; claims: CitedClaim[]; sources: Sources }) {
  const headingId = `company-${section}`;
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h4 id={headingId} className={styles.label}>{PROFILE_SECTIONS[section]}</h4>
      {claims.length === 0 ? (
        <p className={styles.none}>Nothing about this in the sources.</p>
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
    <section className={styles.section} aria-labelledby="company-sources">
      <h4 id="company-sources" className={styles.label}>Sources</h4>
      <ol className={styles.sourceList}>
        {sources.map((source, index) => (
          <li key={index}>
            <span className={styles.sourceNumber} aria-hidden="true">{index + 1}</span>
            <span className={styles.sourceText}>
              <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
              <span className={styles.sourceMeta}>{source.publisher}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <div className={styles.notice}>
      <p className={styles.noticeTitle}>{title}</p>
      <p className={styles.muted}>{children}</p>
    </div>
  );
}

/** Shown when the employer's job listings have nothing to cite, instead of an uncited summary. */
export function CompanyNoSummary({ company }: { company: CompanyIdentity }) {
  return (
    <div className={styles.company}>
      <Identity company={company} />
      <Notice title="No company summary">
        Its job listings here say nothing citable about the company, so there is no summary rather than an uncited one.
      </Notice>
    </div>
  );
}

/** Shown for a job whose listing names no employer. */
export function CompanyNoEmployer() {
  return (
    <Notice title="No employer listed">
      This listing doesn&apos;t name its employer, so there is no company to look up.
    </Notice>
  );
}

/** A generated company profile: cited sections and the cited sources. */
export function CompanyProfileView({ company, profile, generatedAt }: {
  company: CompanyIdentity; profile: CompanyProfile; generatedAt: string;
}) {
  if (isEmptyCompanyProfile(profile)) return <CompanyNoSummary company={company} />;

  const count = profile.sources.length;
  return (
    <div className={styles.company}>
      <Identity company={company} />
      <p className={styles.aiLine}>
        <span className={styles.aiLabel}><SparkleIcon />AI company summary</span>
        <span className={styles.muted}> · Gemini · {count} {count === 1 ? "source" : "sources"} cited</span>
      </p>
      {(Object.keys(PROFILE_SECTIONS) as ProfileSection[]).map(section => (
        <Section key={section} section={section} claims={profile.sections[section]} sources={profile.sources} />
      ))}
      <SourceList sources={profile.sources} />
      <p className={styles.generated}>
        Generated <time dateTime={generatedAt}>{generatedDateFormat.format(new Date(generatedAt))}</time> by Gemini
        from this employer&apos;s job listings. AI summaries can be wrong, so check the sources before relying on them.
      </p>
    </div>
  );
}

/** Shown while the profile is being written. */
export function CompanyLoading({ company }: { company: CompanyIdentity }) {
  return (
    <div className={styles.company} aria-busy="true">
      <Identity company={company} />
      <div role="status" className={styles.loadingText}>
        <p className={styles.aiLabel}><SparkleIcon />Researching {company.name}…</p>
        <p className={styles.muted}>
          Reading its job listings and writing a cited summary. The first look can take a few seconds; after that
          it opens instantly.
        </p>
      </div>
    </div>
  );
}

/** Shown when the profile could not be made; nothing was saved, so trying again starts over. */
export function CompanyError({ company, message, onRetry }: { company: CompanyIdentity; message: string; onRetry: () => void }) {
  return (
    <div className={styles.company}>
      <Identity company={company} />
      <div className="alert" role="alert">
        <p className={styles.errorTitle}>Couldn&apos;t build the company profile</p>
        <p>{message}</p>
      </div>
      <button type="button" className={`button button-quiet ${styles.retry}`} onClick={onRetry}>Try again</button>
    </div>
  );
}
