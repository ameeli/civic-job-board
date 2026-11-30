"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CompanyTab } from "./company-tab";
import type { CompanyIdentity } from "./company-profile-view";
import styles from "./job-detail-tabs.module.css";

export type JobDetailTab = "role" | "company";
const TABS: [JobDetailTab, string][] = [["role", "Role"], ["company", "Company"]];

/**
 * The detail sheet's tabs. The open tab is kept in the address (`&tab=company`) so a reload
 * keeps it. The Company tab loads its profile the first time it opens and keeps it while the
 * reader switches back and forth; the Role tab never waits for it.
 */
export function JobDetailTabs({ jobId, company, initialTab, rolePanel }: {
  jobId: string; company: CompanyIdentity | null; initialTab: JobDetailTab; rolePanel: ReactNode;
}) {
  const [tab, setTab] = useState(initialTab);
  const [companyOpened, setCompanyOpened] = useState(initialTab === "company");
  const tabRefs = useRef(new Map<JobDetailTab, HTMLButtonElement>());

  function select(next: JobDetailTab) {
    setTab(next);
    if (next === "company") setCompanyOpened(true);
    const url = new URL(window.location.href);
    if (next === "company") url.searchParams.set("tab", next);
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  }

  // Arrow keys, Home, and End move between tabs, as in the WAI-ARIA tabs pattern.
  function onKeyDown(event: KeyboardEvent) {
    const index = TABS.findIndex(([id]) => id === tab);
    const target = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const [next] = TABS[(target + TABS.length) % TABS.length]!;
    select(next);
    tabRefs.current.get(next)?.focus();
  }

  return (
    <>
      <div role="tablist" aria-label="Job details" className={styles.tabs} onKeyDown={onKeyDown}>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            ref={button => { if (button) tabRefs.current.set(id, button); else tabRefs.current.delete(id); }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className={styles.tab}
            onClick={() => select(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel-role" aria-labelledby="tab-role" hidden={tab !== "role"} className={styles.panel}>
        {rolePanel}
      </div>
      <div role="tabpanel" id="panel-company" aria-labelledby="tab-company" hidden={tab !== "company"} className={styles.panel}>
        {companyOpened && <CompanyTab jobId={jobId} company={company} />}
      </div>
    </>
  );
}
