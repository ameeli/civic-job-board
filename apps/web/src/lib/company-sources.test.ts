import { afterEach, describe, expect, it, vi } from "vitest";
import { findCompanySources, titleMatchesEmployer, type Employer } from "./company-sources";

afterEach(() => vi.unstubAllGlobals());

const listingJob = {
  title: "Senior Engineer", location: "Remote", source: "tech-jobs-for-gov", sourceUrl: "https://tjfg.example/1",
  description: "Code for America is hiring a senior engineer to build tools that help people get safety-net benefits.",
};

const page = (title: string, extra: object = {}) => ({
  query: { pages: [{ title, fullurl: `https://en.wikipedia.org/wiki/${title.replaceAll(" ", "_")}`, extract: `${title} is an organization.`, ...extra }] },
});

/** A fake Wikimedia API that answers by request parameters. */
function stubWikimedia(answer: (params: URLSearchParams, url: URL) => unknown) {
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const body = answer(url.searchParams, url);
    return body instanceof Response ? body : Response.json(body);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

const wikidataEntity = {
  entities: {
    Q1: {
      labels: { en: { value: "Code for America" } },
      claims: {
        P31: [{ rank: "normal", mainsnak: { datavalue: { value: { id: "Q163740" } } } }],
        P571: [{ rank: "normal", mainsnak: { datavalue: { value: { time: "+2009-09-00T00:00:00Z" } } } }],
        P159: [{ rank: "normal", mainsnak: { datavalue: { value: { id: "Q62" } } } }],
        P1128: [
          { rank: "normal", mainsnak: { datavalue: { value: { amount: "+150" } } }, qualifiers: { P585: [{ datavalue: { value: { time: "+2020-00-00T00:00:00Z" } } }] } },
          { rank: "normal", mainsnak: { datavalue: { value: { amount: "+210" } } }, qualifiers: { P585: [{ datavalue: { value: { time: "+2024-00-00T00:00:00Z" } } }] } },
        ],
        P2139: [{ rank: "normal", mainsnak: { datavalue: { value: { amount: "+37925846", unit: "http://www.wikidata.org/entity/Q4917" } } } }],
        P856: [
          { rank: "deprecated", mainsnak: { datavalue: { value: "http://old.example/" } } },
          { rank: "normal", mainsnak: { datavalue: { value: "https://codeforamerica.org/" } } },
        ],
      },
    },
  },
};
const wikidataLabels = { entities: { Q163740: { labels: { en: { value: "nonprofit organization" } } }, Q62: { labels: { en: { value: "San Francisco" } } } } };

describe("findCompanySources", () => {
  // The second job shares the first's page; the third says nothing about the employer.
  const employer: Employer = {
    name: "Code for America",
    jobs: [listingJob, { ...listingJob, title: "Designer" }, { ...listingJob, sourceUrl: "https://dscovery.example/2", description: "Practice: Engineering" }],
  };

  it("gathers the employer's listings, its Wikipedia article, and its Wikidata facts", async () => {
    const fetcher = stubWikimedia((params, url) => {
      if (url.hostname === "www.wikidata.org") return params.get("props") === "labels" ? wikidataLabels : wikidataEntity;
      return page("Code for America", { pageprops: { wikibase_item: "Q1" } });
    });

    expect(await findCompanySources(employer)).toEqual([
      {
        url: "https://tjfg.example/1", title: "Senior Engineer, job listing", publisher: "Tech Jobs for Gov",
        text: `Job at Code for America: Senior Engineer\nLocation: Remote\n${listingJob.description}`,
      },
      { url: "https://en.wikipedia.org/wiki/Code_for_America", title: "Code for America", publisher: "Wikipedia", text: "Code for America is an organization." },
      {
        url: "https://www.wikidata.org/wiki/Q1", title: "Code for America facts", publisher: "Wikidata",
        text: [
          "Name: Code for America", "Type: nonprofit organization", "Founded: 2009", "Headquarters: San Francisco",
          "Employees: 210 (2024)", "Total revenue: US$37,925,846", "Official website: https://codeforamerica.org/",
        ].join("\n"),
        website: "https://codeforamerica.org/",
      },
    ]);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ "user-agent": expect.stringContaining("civic-job-board") });
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("titles")).toBe("Code for America");
  });

  it.each([
    ["+2026-01-01T00:00:00Z", "+2026-10-01T00:00:00Z"],
    ["+2026-10-01T00:00:00Z", "+2026-10-20T00:00:00Z"],
  ])("selects later quantities between %s and %s with year-only display", async (earlier, later) => {
    const statement = (amount: string, time: string) => ({
      rank: "normal",
      mainsnak: { datavalue: { value: { amount, unit: "http://www.wikidata.org/entity/Q4917" } } },
      qualifiers: { P585: [{ datavalue: { value: { time } } }] },
    });
    for (const reverse of [false, true]) {
      const counts = [statement("+100", earlier), statement("+200", later)];
      const revenue = [statement("+1000", earlier), statement("+2000", later)];
      stubWikimedia((_, url) => url.hostname === "www.wikidata.org"
        ? { entities: { Q1: { claims: { P1128: reverse ? counts.toReversed() : counts, P2139: reverse ? revenue.toReversed() : revenue } } } }
        : page(employer.name, { pageprops: { wikibase_item: "Q1" } }));

      const sources = await findCompanySources({ name: employer.name, jobs: [] });
      expect(sources.find(source => source.publisher === "Wikidata")?.text).toBe(
        "Name: Q1\nEmployees: 200 (2026)\nTotal revenue: US$2,000 (2026)",
      );
    }
  });

  it("falls back to a search result whose title names the employer, skipping disambiguation pages", async () => {
    stubWikimedia((params) => {
      if (params.get("list") === "search") {
        return { query: { search: [{ title: "Ocean current" }, { title: "Current Water (company)" }] } };
      }
      const title = params.get("titles")!;
      if (title === "Current Water") return page(title, { pageprops: { disambiguation: "" } });
      return page(title);
    });

    const sources = await findCompanySources({ name: "Current Water", jobs: [] });
    expect(sources.map(source => source.title)).toEqual(["Current Water (company)"]);
  });

  it("finds no sources when nothing matches", async () => {
    const fetcher = stubWikimedia((params) => params.get("list") === "search"
      ? { query: { search: [{ title: "Ocean current" }] } }
      : { query: { pages: [{ title: "Tiny Org", missing: true }] } });

    expect(await findCompanySources({ name: "Tiny Org", jobs: [] })).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each(["page", "search", "claims", "labels"])("rejects an HTTP 200 API error during %s lookup", async (step) => {
    stubWikimedia((params, url) => {
      const error = { error: { code: "maxlag", info: "Waiting for replication" } };
      if (url.hostname === "www.wikidata.org") {
        if (step === "claims" || params.get("props") === "labels") return error;
        return wikidataEntity;
      }
      if (step === "page" || params.get("list") === "search") return error;
      if (step === "search") return { query: { pages: [{ title: employer.name, missing: true }] } };
      return page(employer.name, { pageprops: { wikibase_item: "Q1" } });
    });

    await expect(findCompanySources(employer)).rejects.toThrow(
      `${step === "page" || step === "search" ? "Wikipedia" : "Wikidata"}: API error`,
    );
  });

  it("throws when Wikipedia or Wikidata fails, so no partial profile is saved", async () => {
    stubWikimedia(() => new Response("", { status: 503 }));
    await expect(findCompanySources(employer)).rejects.toThrow("Wikipedia: HTTP 503");

    stubWikimedia((_, url) => url.hostname === "www.wikidata.org"
      ? new Response("", { status: 500 })
      : page("Code for America", { pageprops: { wikibase_item: "Q1" } }));
    await expect(findCompanySources(employer)).rejects.toThrow("Wikidata: HTTP 500");
  });
});

describe("titleMatchesEmployer", () => {
  it("needs every word of a short name and two thirds of a longer one", () => {
    expect(titleMatchesEmployer("Code for America", "Code for America")).toBe(true);
    expect(titleMatchesEmployer("Ocean current", "Current Water")).toBe(false);
    expect(titleMatchesEmployer("New York City Office of Technology and Innovation", "City of New York, Office of Technology & Innovation")).toBe(true);
    expect(titleMatchesEmployer("New York City", "City of New York, Office of Technology & Innovation")).toBe(false);
    expect(titleMatchesEmployer("Anything", "The")).toBe(false);
  });
});
