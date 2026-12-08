import type { CompanyProfile } from "@civic-job-board/core/company-profile";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CompanyTabContent } from "./company-tab";

// The tab's server action is not called when rendering a given state.
vi.mock("./actions", () => ({ loadCompanyProfileAction: vi.fn() }));

const generatedAt = "2026-11-30T20:00:00.000Z";

const profile: CompanyProfile = {
  sections: {
    whatTheyDo: [
      { text: "Code for America builds digital tools for safety-net programs.", sources: [1, 2] },
      { text: "It works with state governments.", sources: [2] },
    ],
    mission: [{ text: "Its mission is government that works for the people.", sources: [1] }],
    sizeAndFunding: [],
    recentNews: [{ text: "In March 2026 it launched a new tax tool.", sources: [3] }],
  },
  take: {
    great: [{ text: "Its work helps people get safety-net benefits.", sources: [1] }],
    knowBefore: [],
  },
  sources: [
    { url: "https://tjfg.example/1", title: "Senior Engineer, job listing", publisher: "Tech Jobs for Gov" },
    { url: "https://ctfg.example/2", title: "Designer, job listing", publisher: "Civic Tech Field Guide" },
    { url: "https://dt.example/3", title: "Analyst, job listing", publisher: "Diversify Tech" },
  ],
};
const empty: CompanyProfile = {
  sections: { whatTheyDo: [], mission: [], sizeAndFunding: [], recentNews: [] },
  take: { great: [], knowBefore: [] },
  sources: [],
};

const render = (state: Parameters<typeof CompanyTabContent>[0]["state"], employerName: string | null = "Code for America") =>
  renderToStaticMarkup(<CompanyTabContent employerName={employerName} state={state} onRetry={() => {}} />);

/** Every citation link as "number -> url". */
const citations = (html: string) =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*aria-label="Source (\d+): [^"]*"[^>]*>(\d+)<\/a>/g)]
    .map(([, url, labelled, shown]) => `${shown}${labelled === shown ? "" : "!"} -> ${url}`);

describe("a ready profile", () => {
  const html = render({ status: "ready", profile, generatedAt });

  it("links every cited number to its source, after its sentence", () => {
    expect(citations(html)).toEqual([
      "1 -> https://tjfg.example/1",
      "2 -> https://ctfg.example/2",
      "2 -> https://ctfg.example/2",
      "1 -> https://tjfg.example/1",
      "3 -> https://dt.example/3",
      "1 -> https://tjfg.example/1",
    ]);
    expect(html).toMatch(/safety-net <span[^>]*>programs\.<a[^>]*>1<\/a><a[^>]*>2<\/a><\/span>/);
    expect(html).toContain('target="_blank" rel="noreferrer"');
  });

  it("shows the summary line, every section, and an empty state for a section with no cited points", () => {
    expect(html).toContain("AI company summary");
    expect(html).toContain("3 sources cited");
    for (const heading of ["What they do", "Mission", "Size &amp; funding", "Recent news", "Sources"]) {
      expect(html).toContain(heading);
    }
    const sections = html.slice(0, html.indexOf('id="company-take"'));
    expect(sections.match(/No cited points in this summary\./g)).toHaveLength(1);
  });

  it("shows our take after the sections, each list under its heading", () => {
    const take = html.slice(html.indexOf('id="company-take"'), html.indexOf('id="company-sources"'));
    expect(html.indexOf('id="company-take"')).toBeGreaterThan(html.indexOf('id="company-recentNews"'));
    expect(take).toContain("Our take");
    expect(take).toMatch(/Why it could be great<\/h5><ul[^>]*><li>Its work helps people get safety-net <span[^>]*>benefits\.<a[^>]*>1<\/a>/);
    expect(take).toMatch(/Know before you apply<\/h5><p[^>]*>No cited points in this summary\.<\/p>/);
  });

  it("still renders the summary and sources if the view receives a profile without a take", () => {
    const html = render({ status: "ready", profile: { sections: profile.sections, sources: profile.sources }, generatedAt });
    expect(html).not.toContain("Our take");
    expect(html).toContain("What they do");
    expect(html).toContain('id="company-sources"');
  });

  it("lists the cited sources in citation order with their publisher", () => {
    const sourceList = html.slice(html.indexOf('id="company-sources"'));
    expect([...sourceList.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a><span[^>]*>([^<]+)<\/span>/g)].map(([, url, title, meta]) => [url, title, meta]))
      .toEqual([
        ["https://tjfg.example/1", "Senior Engineer, job listing", "Tech Jobs for Gov"],
        ["https://ctfg.example/2", "Designer, job listing", "Civic Tech Field Guide"],
        ["https://dt.example/3", "Analyst, job listing", "Diversify Tech"],
      ]);
    expect(html).toContain(`<time dateTime="${generatedAt}">`);
  });
});

it("says plainly that there is no summary when nothing was citable, with no AI summary or sources", () => {
  for (const html of [render({ status: "no-sources" }), render({ status: "ready", profile: empty, generatedAt })]) {
    expect(html).toContain("No company summary");
    // React escapes each apostrophe as &#x27;.
    expect(html.replaceAll("&#x27;", "'")).toContain(
      "This employer's job listings don't say anything we can cite, and we couldn't find a Wikipedia article that's clearly about it, so there's no summary.",
    );
    expect(html).toContain("Code for America");
    expect(html).not.toContain("AI company summary");
    expect(citations(html)).toEqual([]);
  }
});

it("shows the loading state while the profile is generated", () => {
  const html = render({ status: "loading" });
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('role="status"');
  expect(html).toContain("Researching Code for America…");
});

it("shows the error message with a retry button", () => {
  const html = render({ status: "error", message: "Gemini is overloaded right now. Try again in a moment." });
  expect(html).toContain('role="alert"');
  expect(html).toContain("Couldn&#x27;t build the company profile");
  expect(html).toContain("Gemini is overloaded right now. Try again in a moment.");
  expect(html).toMatch(/<button type="button"[^>]*>Try again<\/button>/);
});

it("shows the no-employer state for a job with no employer", () => {
  for (const html of [render({ status: "no-employer" }, null), render({ status: "no-employer" })]) {
    expect(html).toContain("No employer listed");
    expect(html).not.toContain("Researching");
  }
});
