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
  type CompanyIdentity,
} from "./company-profile-view";

type CompanyTabState = { status: "loading" } | CompanyProfileResult;

/** Renders each Company tab state; a pure function of the state so it can be tested without a browser. */
export function CompanyTabContent({ company, state, onRetry }: {
  company: CompanyIdentity | null; state: CompanyTabState; onRetry: () => void;
}) {
  if (!company || state.status === "no-employer") return <CompanyNoEmployer />;
  switch (state.status) {
    case "loading":
      return <CompanyLoading company={company} />;
    case "ready":
      return <CompanyProfileView company={company} profile={state.profile} generatedAt={state.generatedAt} />;
    case "no-sources":
      return <CompanyNoSummary company={company} />;
    case "not-found":
      return <CompanyError company={company} message="This job no longer exists." onRetry={onRetry} />;
    case "error":
      return <CompanyError company={company} message={state.message} onRetry={onRetry} />;
  }
}

/**
 * The Company tab's content. It is mounted the first time the tab opens, which asks the
 * server for the employer's profile (cached, or generated on this first open).
 */
export function CompanyTab({ jobId, company }: { jobId: string; company: CompanyIdentity | null }) {
  const [state, setState] = useState<CompanyTabState>(company ? { status: "loading" } : { status: "no-employer" });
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
    if (!company || started.current) return;
    started.current = true;
    void load();
  }, [company, load]);

  return (
    <CompanyTabContent
      company={company}
      state={state}
      onRetry={() => {
        setState({ status: "loading" });
        void load();
      }}
    />
  );
}
