import {
  isEmptyCompanyProfile,
  PROFILE_SECTIONS,
  TAKE_LISTS,
  type CitedClaim,
  type CompanyProfile,
  type ProfileSection,
  type TakeList,
} from "@civic-job-board/core/company-profile";
import { Fragment } from "react";
import styles from "./company-tab.module.css";

/** Who the Company tab is about: the employer's name and its badge initials. */
export interface CompanyIdentity {
  name: string;
  initials: string;
}

type Sources = CompanyProfile["sources"];

/** "codeforamerica.org" from "https://www.codeforamerica.org/about". */
function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const generatedDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

function SparkleIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 1.5 7.2 5a1.5 1.5 0 0 0 .9.9L11.5 7 8 8.2a1.5 1.5 0 0 0-.9.9L6 12.5 4.8 9a1.5 1.5 0 0 0-.9-.9L.5 7 4 5.8a1.5 1.5 0 0 0 .9-.9z" fill="currentColor" />
      <path d="M12.5 9.5 13 11l1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z" fill="currentColor" />
    </svg>
  );
}

function GlobeIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.3">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M1.5 8h13M8 1.5c1.8 1.8 2.6 4 2.6 6.5S9.8 12.7 8 14.5C6.2 12.7 5.4 10.5 5.4 8S6.2 3.3 8 1.5z" />
    </svg>
  );
}

function Identity({ company, website }: { company: CompanyIdentity; website?: string | null }) {
  return (
    <header className={styles.identity}>
      <span className={`employer-badge ${styles.badge}`} aria-hidden="true">{company.initials}</span>
      <div className={styles.identityText}>
        <h3 className={styles.name}>{company.name}</h3>
        {website && (
          <a className={styles.website} href={website} target="_blank" rel="noreferrer">
            <GlobeIcon />
            {siteName(website)}
          </a>
        )}
      </div>
    </header>
  );
}

/** The numbered source links after a claim; each opens its source page. */
function Citations({ numbers, sources }: { numbers: number[]; sources: Sources }) {
  return (
    <>
      {numbers.map(number => {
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
    </>
  );
}

function Claim({ claim, sources }: { claim: CitedClaim; sources: Sources }) {
  // The last word and the citations wrap as one, so a citation never starts a line on its own.
  const split = claim.text.lastIndexOf(" ") + 1;
  return (
    <>
      {claim.text.slice(0, split)}
      <span className={styles.claimEnd}>
        {claim.text.slice(split)}
        <Citations numbers={claim.sources} sources={sources} />
      </span>
    </>
  );
}

function ClaimList({ claims, sources, className }: { claims: CitedClaim[]; sources: Sources; className?: string }) {
  return (
    <ul className={className ?? styles.claimList}>
      {claims.map((claim, index) => <li key={index}><Claim claim={claim} sources={sources} /></li>)}
    </ul>
  );
}

const NOT_IN_SOURCES = "Nothing about this in the sources.";

function Section({ section, claims, sources }: { section: ProfileSection; claims: CitedClaim[]; sources: Sources }) {
  const headingId = `company-${section}`;
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h4 id={headingId} className={styles.label}>{PROFILE_SECTIONS[section]}</h4>
      {claims.length === 0 ? (
        <p className={styles.none}>{NOT_IN_SOURCES}</p>
      ) : section === "recentNews" ? (
        <ClaimList claims={claims} sources={sources} />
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

function OurTake({ take, sources }: { take: CompanyProfile["take"]; sources: Sources }) {
  return (
    <section className={styles.take} aria-labelledby="company-take">
      <h4 id="company-take" className={styles.takeTitle}><SparkleIcon />Our take</h4>
      <div className={styles.takeColumns}>
        {(Object.keys(TAKE_LISTS) as TakeList[]).map(list => (
          <div key={list} className={styles.takeColumn}>
            <h5 className={`${styles.takeLabel} ${list === "great" ? styles.takeGreat : styles.takeKnow}`}>{TAKE_LISTS[list]}</h5>
            {take[list].length === 0
              ? <p className={styles.none}>{NOT_IN_SOURCES}</p>
              : <ClaimList claims={take[list]} sources={sources} className={styles.takeList} />}
          </div>
        ))}
      </div>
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
              <span className={styles.sourceMeta}>{source.publisher} · {siteName(source.url)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Generated({ generatedAt }: { generatedAt: string }) {
  return (
    <p className={styles.generated}>
      Generated <time dateTime={generatedAt}>{generatedDateFormat.format(new Date(generatedAt))}</time> by Gemini
      from public sources. AI summaries can be wrong, so check the sources before relying on them.
    </p>
  );
}

/** A generated company profile: cited sections, the opinionated take, and the cited sources. */
export function CompanyProfileView({ company, profile, generatedAt }: {
  company: CompanyIdentity; profile: CompanyProfile; generatedAt: string;
}) {
  if (isEmptyCompanyProfile(profile)) {
    return (
      <div className={styles.company}>
        <Identity company={company} />
        <div className={styles.notice}>
          <p className={styles.noticeTitle}>No public profile found</p>
          <p className={styles.muted}>
            The job listings, Wikipedia, and Wikidata had nothing citable about {company.name}, so there is no
            summary rather than an uncited one.
          </p>
        </div>
        <Generated generatedAt={generatedAt} />
      </div>
    );
  }

  const count = profile.sources.length;
  return (
    <div className={styles.company}>
      <Identity company={company} website={profile.website} />
      <p className={styles.aiLine}>
        <span className={styles.aiLabel}><SparkleIcon />AI company summary</span>
        <span className={styles.muted}> · Gemini · {count} {count === 1 ? "source" : "sources"} cited</span>
      </p>
      {(Object.keys(PROFILE_SECTIONS) as ProfileSection[]).map(section => (
        <Section key={section} section={section} claims={profile.sections[section]} sources={profile.sources} />
      ))}
      <OurTake take={profile.take} sources={profile.sources} />
      <SourceList sources={profile.sources} />
      <Generated generatedAt={generatedAt} />
    </div>
  );
}

/** Shown while the profile is being looked up or written. */
export function CompanyLoading({ company }: { company: CompanyIdentity }) {
  return (
    <div className={styles.company} aria-busy="true">
      <Identity company={company} />
      <div role="status" className={styles.loadingText}>
        <p className={styles.aiLabel}><SparkleIcon />Researching {company.name}…</p>
        <p className={styles.muted}>
          Reading its job listings, Wikipedia, and Wikidata, then writing a cited summary. The first look can
          take up to half a minute; after that it opens instantly.
        </p>
      </div>
      <div className={styles.skeleton} aria-hidden="true">
        {[92, 100, 64, 0, 88, 72].map((width, index) =>
          width ? <span key={index} style={{ width: `${width}%` }} /> : <span key={index} className={styles.skeletonGap} />)}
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

/** Shown for a job whose listing names no employer. */
export function CompanyNoEmployer() {
  return (
    <div className={styles.notice}>
      <p className={styles.noticeTitle}>No employer listed</p>
      <p className={styles.muted}>This listing doesn&apos;t name its employer, so there is no company to look up.</p>
    </div>
  );
}
