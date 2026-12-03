"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CompanyTab } from "./company-tab";

type JobDetailTab = "role" | "company";
const TABS: [JobDetailTab, string][] = [["role", "Role"], ["company", "Company"]];
const panel = "grid gap-5 pt-5.5";

/**
 * The detail sheet's tabs, with the Role tab's content as children. The Company tab loads its profile the
 * first time it opens and keeps it while the reader switches back and forth; the Role tab never waits for it.
 */
export function JobDetailTabs({ jobId, employerName, children }: {
  jobId: string; employerName: string | null; children: ReactNode;
}) {
  const [tab, setTab] = useState<JobDetailTab>("role");
  const [companyOpened, setCompanyOpened] = useState(false);
  const tabRefs = useRef(new Map<JobDetailTab, HTMLButtonElement>());

  function select(next: JobDetailTab) {
    setTab(next);
    if (next === "company") setCompanyOpened(true);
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
      <div role="tablist" aria-label="Job details" className="flex gap-1 border-b border-line" onKeyDown={onKeyDown}>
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
            className="-mb-px cursor-pointer border-b-2 border-transparent px-3.5 py-3 text-15 font-medium text-ink hover:text-accent aria-selected:border-accent aria-selected:font-semibold aria-selected:text-accent focus-visible:rounded-t-md focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-accent"
            onClick={() => select(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel-role" aria-labelledby="tab-role" hidden={tab !== "role"} className={panel}>
        {children}
      </div>
      <div role="tabpanel" id="panel-company" aria-labelledby="tab-company" hidden={tab !== "company"} className={panel}>
        {companyOpened && <CompanyTab jobId={jobId} employerName={employerName} />}
      </div>
    </>
  );
}
