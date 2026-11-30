import { emptyCompanyProfile, type CompanyProfile } from "@civic-job-board/core/company-profile";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CompanyTabContent } from "./company-tab";

// The tab's server action is not called when rendering a given state.
vi.mock("./actions", () => ({ loadCompanyProfileAction: vi.fn() }));

const company = { name: "Code for America", initials: "CF" };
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
    great: [{ text: "Mission-driven public-interest work.", sources: [1] }],
    knowBefore: [],
  },
  sources: [
    { url: "https://en.wikipedia.org/wiki/Code_for_America", title: "Code for America", publisher: "Wikipedia" },
    { url: "https://www.wikidata.org/wiki/Q5140068", title: "Code for America facts", publisher: "Wikidata" },
    { url: "https://tjfg.example/1", title: "Senior Engineer, job listing", publisher: "Tech Jobs for Gov" },
  ],
  website: "https://www.codeforamerica.org/",
};

const render = (state: Parameters<typeof CompanyTabContent>[0]["state"], identity: typeof company | null = company) =>
  renderToStaticMarkup(<CompanyTabContent company={identity} state={state} onRetry={() => {}} />);

/** Every citation link as "number -> url". */
const citations = (html: string) =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*aria-label="Source (\d+): [^"]*"[^>]*>(\d+)<\/a>/g)]
    .map(([, url, labelled, shown]) => `${shown}${labelled === shown ? "" : "!"} -> ${url}`);

describe("a ready profile", () => {
  const html = render({ status: "ready", profile, generatedAt });

  it("links every cited number to its real source, after its sentence", () => {
    expect(citations(html)).toEqual([
      "1 -> https://en.wikipedia.org/wiki/Code_for_America",
      "2 -> https://www.wikidata.org/wiki/Q5140068",
      "2 -> https://www.wikidata.org/wiki/Q5140068",
      "1 -> https://en.wikipedia.org/wiki/Code_for_America",
      "3 -> https://tjfg.example/1",
      "1 -> https://en.wikipedia.org/wiki/Code_for_America",
    ]);
    expect(html).toMatch(/safety-net <span[^>]*>programs\.<a[^>]*>1<\/a><a[^>]*>2<\/a><\/span>/);
    expect(html).toContain('target="_blank" rel="noreferrer"');
  });

  it("shows the summary line, the sections, an empty state for a section with nothing sourced, and the take", () => {
    expect(html).toContain("AI company summary");
    expect(html).toContain("3 sources cited");
    for (const heading of ["What they do", "Mission", "Size &amp; funding", "Recent news", "Our take", "Why it could be great", "Know before you apply", "Sources"]) {
      expect(html).toContain(heading);
    }
    // Size & funding and "Know before you apply" have no cited claims.
    expect(html.match(/Nothing about this in the sources\./g)).toHaveLength(2);
  });

  it("lists the cited sources in citation order with their publisher and site, and links the website", () => {
    const sourceList = html.slice(html.indexOf('id="company-sources"'));
    expect([...sourceList.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a><span[^>]*>([^<]+)<\/span>/g)].map(([, url, title, meta]) => [url, title, meta]))
      .toEqual([
        ["https://en.wikipedia.org/wiki/Code_for_America", "Code for America", "Wikipedia · en.wikipedia.org"],
        ["https://www.wikidata.org/wiki/Q5140068", "Code for America facts", "Wikidata · wikidata.org"],
        ["https://tjfg.example/1", "Senior Engineer, job listing", "Tech Jobs for Gov · tjfg.example"],
      ]);
    expect(html).toMatch(/<a[^>]*href="https:\/\/www\.codeforamerica\.org\/"[^>]*>.*codeforamerica\.org<\/a>/);
    expect(html).toContain(`<time dateTime="${generatedAt}">`);
  });
});

it("says plainly when no public profile was found, with no AI summary or sources", () => {
  const html = render({ status: "ready", profile: emptyCompanyProfile(), generatedAt });
  expect(html).toContain("No public profile found");
  expect(html).not.toContain("AI company summary");
  expect(citations(html)).toEqual([]);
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
