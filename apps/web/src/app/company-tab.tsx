"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CompanyProfileResult } from "@/lib/company-profile";
import { loadCompanyProfileAction } from "./actions";
import {
  CompanyError,
  CompanyLoading,
  CompanyNoEmployer,
  CompanyNoSummary,
  CompanyProfileView,
} from "./company-profile-view";

type CompanyTabState = { status: "loading" } | CompanyProfileResult;

/** Renders each Company tab state; a pure function of the state so it can be tested without a browser. */
export function CompanyTabContent({ employerName, state, onRetry }: {
  employerName: string | null; state: CompanyTabState; onRetry: () => void;
}) {
  if (!employerName || state.status === "no-employer") return <CompanyNoEmployer />;
  switch (state.status) {
    case "loading":
      return <CompanyLoading employerName={employerName} />;
    case "ready":
      return <CompanyProfileView employerName={employerName} profile={state.profile} generatedAt={state.generatedAt} />;
    case "no-sources":
      return <CompanyNoSummary employerName={employerName} />;
    case "not-found":
      return <CompanyError employerName={employerName} message="This job no longer exists." onRetry={onRetry} />;
    case "error":
      return <CompanyError employerName={employerName} message={state.message} facts={state.facts} onRetry={onRetry} />;
  }
}

/**
 * The Company tab's content. It is mounted the first time the tab opens, which asks the
 * server for the employer's profile (cached, or generated on this first open).
 */
export function CompanyTab({ jobId, employerName }: { jobId: string; employerName: string | null }) {
  const [state, setState] = useState<CompanyTabState>(employerName ? { status: "loading" } : { status: "no-employer" });
  const started = useRef(false);

  const load = useCallback(async () => {
    try {
      setState(await loadCompanyProfileAction(jobId));
    } catch {
      setState({ status: "error", message: "The profile couldn't be loaded. Check your connection and try again." });
    }
  }, [jobId]);

  useEffect(() => {
    // Once per mount, including React's development double effect run.
    if (!employerName || started.current) return;
    started.current = true;
    void load();
  }, [employerName, load]);

  return (
    <CompanyTabContent
      employerName={employerName}
      state={state}
      onRetry={() => {
        setState({ status: "loading" });
        void load();
      }}
    />
  );
}
