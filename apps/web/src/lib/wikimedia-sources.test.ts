import { afterEach, describe, expect, it, vi } from "vitest";
import { findWikimediaSources } from "./wikimedia-sources";

afterEach(() => vi.unstubAllGlobals());

const ORGANIZATION = "Q43229";
const USD = "http://www.wikidata.org/entity/Q4917";
const statement = (value: unknown, extra: object = {}) => ({ rank: "normal", mainsnak: { datavalue: { value } }, ...extra });
const item = (id: string) => statement({ id });
const dated = (value: unknown, time: string, precision: number) =>
  statement(value, { qualifiers: { P585: [{ datavalue: { value: { time, precision } } }] } });
const label = (value: string) => ({ en: { value } });

interface Entity { labels?: object; aliases?: object; claims?: object }
interface FakeWikimedia {
  /** Wikipedia's answer for a requested title: the article it resolves to, after any redirect. */
  articles: Record<string, { title: string; wikidataId?: string; redirect?: { tofragment?: string }; disambiguation?: boolean }>;
  /** Titles Wikipedia's search returns, in order. */
  search?: string[];
  entities: Record<string, Entity>;
}

/** Stubs fetch with a fake Wikipedia and Wikidata API answering from `wiki`. */
function stubWikimedia(wiki: FakeWikimedia) {
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const params = url.searchParams;
    if (url.hostname === "www.wikidata.org") {
      const ids = params.get("ids")!.split("|");
      return Response.json({ entities: Object.fromEntries(ids.map(id => [id, wiki.entities[id] ?? { id, missing: "" }])) });
    }
    if (params.get("list") === "search") {
      return Response.json({ query: { search: (wiki.search ?? []).map(title => ({ title })) } });
    }
    const requested = params.get("titles")!;
    const article = wiki.articles[requested];
    if (!article) return Response.json({ query: { pages: [{ title: requested, missing: true }] } });
    return Response.json({
      query: {
        ...(article.redirect ? { redirects: [{ from: requested, to: article.title, ...article.redirect }] } : {}),
        pages: [{
          title: article.title,
          fullurl: `https://en.wikipedia.org/wiki/${article.title.replaceAll(" ", "_")}`,
          extract: `${article.title} is the subject of this article.`,
          pageprops: {
            ...(article.disambiguation ? { disambiguation: "" } : {}),
            ...(article.wikidataId ? { wikibase_item: article.wikidataId } : {}),
          },
        }],
      },
    });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

/** A Wikidata item for an article about `name`, an instance of a nonprofit (one step below "organization"). */
const organizationItem = (name: string, claims: object = {}, aliases: string[] = []): Entity => ({
  labels: label(name),
  aliases: { en: aliases.map(value => ({ value })) },
  claims: { P31: [item("Q163740")], ...claims },
});
const classes: Record<string, Entity> = {
  Q163740: { labels: label("nonprofit organization"), claims: { P279: [item(ORGANIZATION)] } },
};

/** The publisher and title of each source found for `name`. */
const found = async (name: string) =>
  (await findWikimediaSources({ name, jobs: [] })).map(source => `${source.publisher}: ${source.title}`);

describe("findWikimediaSources", () => {
  it("cites the employer's Wikipedia article and its Wikidata facts", async () => {
    const fetcher = stubWikimedia({
      articles: { "Code for America": { title: "Code for America", wikidataId: "Q1" } },
      entities: {
        Q1: organizationItem("Code for America", {
          P571: [statement({ time: "+2009-09-00T00:00:00Z", precision: 10 })],
          P159: [item("Q62")],
          P1128: [dated({ amount: "+210" }, "+2024-00-00T00:00:00Z", 9), dated({ amount: "+150" }, "+2020-00-00T00:00:00Z", 9)],
          P2139: [statement({ amount: "+37925846", unit: USD })],
          P856: [
            { ...statement("http://old.example/"), rank: "deprecated" },
            statement("https://example.org:65536/", { rank: "preferred" }),
            statement("ftp://codeforamerica.org/"),
            statement("https://codeforamerica.org/"),
          ],
        }),
        Q62: { labels: label("San Francisco") },
        ...classes,
      },
    });

    expect(await findWikimediaSources({ name: "Code for America", jobs: [] })).toEqual([
      {
        url: "https://en.wikipedia.org/wiki/Code_for_America", title: "Code for America", publisher: "Wikipedia",
        text: "Code for America is the subject of this article.",
      },
      {
        url: "https://www.wikidata.org/wiki/Q1", title: "Code for America facts", publisher: "Wikidata",
        text: [
          "Name: Code for America", "Type: nonprofit organization", "Founded: 2009", "Headquarters: San Francisco",
          "Employees: 210 (2024)", "Total revenue: US$37,925,846", "Official website: https://codeforamerica.org/",
        ].join("\n"),
        facts: { type: "nonprofit organization", employees: 210, founded: "2009", website: "https://codeforamerica.org/" },
      },
    ]);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.get("titles")).toBe("Code for America");
    expect(init.headers).toMatchObject({ "user-agent": expect.stringContaining("civic-job-board") });
  });

  it.each([
    ["+2026-01-01T00:00:00Z", "+2026-10-01T00:00:00Z"],
    ["+2026-10-01T00:00:00Z", "+2026-10-20T00:00:00Z"],
  ])("states the latest employee count and revenue between %s and %s, with the year", async (earlier, later) => {
    for (const reverse of [false, true]) {
      const order = <T,>(statements: T[]) => reverse ? statements.toReversed() : statements;
      stubWikimedia({
        articles: { Nava: { title: "Nava", wikidataId: "Q1" } },
        entities: {
          Q1: organizationItem("Nava", {
            P1128: order([dated({ amount: "+100" }, earlier, 11), dated({ amount: "+200" }, later, 11)]),
            P2139: order([dated({ amount: "+1000", unit: USD }, earlier, 11), dated({ amount: "+2000", unit: USD }, later, 11)]),
          }),
          ...classes,
        },
      });

      const [, facts] = await findWikimediaSources({ name: "Nava", jobs: [] });
      expect(facts!.text).toBe("Name: Nava\nType: nonprofit organization\nEmployees: 200 (2026)\nTotal revenue: US$2,000 (2026)");
      expect(facts!.facts).toEqual({ type: "nonprofit organization", employees: 200 });
    }
  });

  it("keeps the first usable preferred website ahead of normal websites", async () => {
    stubWikimedia({
      articles: { Nava: { title: "Nava", wikidataId: "Q1" } },
      entities: {
        Q1: organizationItem("Nava", {
          P856: [
            statement("https://normal.example/"),
            statement("https://example.org:65536/", { rank: "preferred" }),
            statement("https://preferred.example/", { rank: "preferred" }),
            statement("https://second-preferred.example/", { rank: "preferred" }),
          ],
        }),
        ...classes,
      },
    });

    const [, source] = await findWikimediaSources({ name: "Nava", jobs: [] });
    expect(source?.text).toBe("Name: Nava\nType: nonprofit organization\nOfficial website: https://preferred.example/");
    expect(source?.facts).toEqual({ type: "nonprofit organization", website: "https://preferred.example/" });
  });

  it("omits decade-precision years while keeping the employee and revenue amounts", async () => {
    stubWikimedia({
      articles: { Nava: { title: "Nava", wikidataId: "Q1" } },
      entities: {
        Q1: organizationItem("Nava", {
          P571: [statement({ time: "+2010-00-00T00:00:00Z", precision: 8 })],
          P1128: [dated({ amount: "+200" }, "+2020-00-00T00:00:00Z", 8)],
          P2139: [dated({ amount: "+2000", unit: USD }, "+2020-00-00T00:00:00Z", 8)],
        }),
        ...classes,
      },
    });

    const [, source] = await findWikimediaSources({ name: "Nava", jobs: [] });
    expect(source?.text).toBe("Name: Nava\nType: nonprofit organization\nEmployees: 200\nTotal revenue: US$2,000");
    expect(source?.facts).toEqual({ type: "nonprofit organization", employees: 200 });
  });

  it.each(["normal", "preferred"])("uses the first usable founding year at %s rank", async rank => {
    stubWikimedia({
      articles: { Nava: { title: "Nava", wikidataId: "Q1" } },
      entities: {
        Q1: organizationItem("Nava", {
          P571: [
            statement({ time: "+2001-00-00T00:00:00Z", precision: 9 }, { rank: "deprecated" }),
            ...(rank === "preferred" ? [statement({ time: "+2005-00-00T00:00:00Z", precision: 9 })] : []),
            statement({ time: "+2010-00-00T00:00:00Z", precision: 8 }, { rank }),
            statement({ time: "+2013-00-00T00:00:00Z", precision: 9 }, { rank }),
            statement({ time: "+2014-00-00T00:00:00Z", precision: 9 }, { rank }),
          ],
        }),
        ...classes,
      },
    });

    const [, source] = await findWikimediaSources({ name: "Nava", jobs: [] });
    expect(source?.text).toBe("Name: Nava\nType: nonprofit organization\nFounded: 2013");
    expect(source?.facts).toEqual({ type: "nonprofit organization", founded: "2013" });
  });

  it("keeps no header facts when the item states none of them", async () => {
    stubWikimedia({
      articles: { Nava: { title: "Nava", wikidataId: "Q1" } },
      entities: {
        Q1: {
          labels: label("Nava"),
          claims: { P31: [item("Q2")], P159: [item("Q62")], P856: [statement("https://example.org:65536/")] },
        },
        Q2: { claims: { P279: [item(ORGANIZATION)] } },
        Q62: { labels: label("Washington, D.C.") },
      },
    });

    const [, facts] = await findWikimediaSources({ name: "Nava", jobs: [] });
    expect(facts).toEqual(expect.objectContaining({ text: "Name: Nava\nHeadquarters: Washington, D.C." }));
    expect(facts).not.toHaveProperty("facts");
  });

  it("follows a redirect only when the Wikidata item also goes by the employer's name", async () => {
    stubWikimedia({
      articles: {
        "LA Metro": { title: "Los Angeles Metro", wikidataId: "Q1", redirect: {} },
        "Office of the Governor": { title: "Office of the Governor of Rivers State", wikidataId: "Q2", redirect: {} },
      },
      entities: {
        Q1: organizationItem("Los Angeles County Metropolitan Transportation Authority", {}, ["LA Metro"]),
        Q2: organizationItem("Office of the Governor of Rivers State"),
        ...classes,
      },
    });

    expect(await found("LA Metro")).toEqual(["Wikipedia: Los Angeles Metro", "Wikidata: Los Angeles County Metropolitan Transportation Authority facts"]);
    expect(await found("Office of the Governor")).toEqual([]);
  });

  it.each(["exact", "search"])("preserves non-acronym employer parentheticals through %s lookup", async path => {
    const article = { title: "Acme (UK)", wikidataId: "Q1" };
    stubWikimedia({
      articles: path === "exact" ? { "Acme (Canada)": article } : { "Acme (UK)": article },
      search: ["Acme (UK)"],
      entities: { Q1: organizationItem("Acme (UK)"), ...classes },
    });

    expect(await found("Acme (Canada)")).toEqual([]);
  });

  it.each(["label", "alias"])("preserves parentheticals in the English %s", async name => {
    stubWikimedia({
      articles: { Acme: { title: "Other organization", wikidataId: "Q1", redirect: {} } },
      entities: {
        Q1: organizationItem(name === "label" ? "Acme (Canada)" : "Other organization", {}, name === "alias" ? ["Acme (Canada)"] : []),
        ...classes,
      },
    });

    expect(await found("Acme")).toEqual([]);
  });

  it.each(["label", "alias"])("rejects a redirect matching only a mul %s", async name => {
    stubWikimedia({
      articles: { WMF: { title: "Wikimedia Foundation", wikidataId: "Q1", redirect: {} } },
      entities: {
        Q1: {
          labels: { en: { value: "Wikimedia Foundation" }, mul: { value: name === "label" ? "WMF" : "Wikimedia Foundation" } },
          aliases: { mul: name === "alias" ? [{ value: "WMF" }] : [] },
          claims: { P31: [item("Q163740")] },
        },
        ...classes,
      },
    });

    expect(await found("WMF")).toEqual([]);
  });

  it("displays multilingual (mul) labels when the article title matches", async () => {
    stubWikimedia({
      articles: { "Wikimedia Foundation": { title: "Wikimedia Foundation", wikidataId: "Q1" } },
      entities: {
        Q1: { labels: { mul: { value: "Wikimedia Foundation" } }, aliases: { mul: [{ value: "WMF" }] }, claims: { P31: [item("Q163740")] } },
        Q163740: { labels: { mul: { value: "nonprofit organization" } }, claims: { P279: [item(ORGANIZATION)] } },
      },
    });

    const [, facts] = await findWikimediaSources({ name: "Wikimedia Foundation", jobs: [] });
    expect(facts!.facts).toEqual({ type: "nonprofit organization" });
    expect(facts).toMatchObject({ title: "Wikimedia Foundation facts", text: "Name: Wikimedia Foundation\nType: nonprofit organization" });
  });

  it.each([
    [4, ["Wikipedia: Lantern Works", "Wikidata: Lantern Works facts"]],
    [5, []],
  ])("cites only an organization: an instance of a class %i subclass steps below it", async (steps, sources) => {
    // C0 is the item's class; each Ck is a subclass of C(k+1), and the last is a subclass of "organization".
    const chain = Object.fromEntries(Array.from({ length: steps }, (_, k) =>
      [`C${k}`, { labels: label(`class ${k}`), claims: { P279: [item(k === steps - 1 ? ORGANIZATION : `C${k + 1}`)] } }]));
    stubWikimedia({
      articles: { "Lantern Works": { title: "Lantern Works", wikidataId: "Q1" } },
      entities: { Q1: { labels: label("Lantern Works"), claims: { P31: [item("C0")] } }, ...chain },
    });

    expect(await found("Lantern Works")).toEqual(sources);
  });

  it("cites nothing about a same-named article that is not an organization", async () => {
    stubWikimedia({
      articles: { Bonsai: { title: "Bonsai", wikidataId: "Q1" } },
      entities: {
        Q1: { labels: label("bonsai"), claims: { P31: [item("Q2")] } },
        Q2: { labels: label("art form"), claims: { P279: [item("Q3")] } },
        Q3: { labels: label("creative work"), claims: {} },
      },
    });

    expect(await found("Bonsai")).toEqual([]);
  });

  it("searches when the name is not an article, taking the first result titled with the name", async () => {
    const fetcher = stubWikimedia({
      articles: {
        Candid: { title: "Candid", disambiguation: true },
        "Candid (organization)": { title: "Candid (organization)", wikidataId: "Q1" },
        "National Endowment for Democracy": { title: "National Endowment for Democracy", wikidataId: "Q2" },
      },
      search: ["Candid photography", "Candid (organization)", "National Endowment for Democracy"],
      entities: { Q1: organizationItem("Candid"), Q2: organizationItem("National Endowment for Democracy"), ...classes },
    });

    expect(await found("Candid")).toEqual(["Wikipedia: Candid (organization)", "Wikidata: Candid facts"]);
    // A trailing acronym is not part of the name.
    expect(await found("National Endowment for Democracy (NED)")).toEqual([
      "Wikipedia: National Endowment for Democracy", "Wikidata: National Endowment for Democracy facts",
    ]);
    const read = fetcher.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("titles"));
    expect(read).not.toContain("Candid photography");
  });

  it.each(["NED", "MBTA", "MassDOT"])("ignores a trailing employer acronym (%s) in search", async acronym => {
    stubWikimedia({
      articles: { "Transit Authority (organization)": { title: "Transit Authority (organization)", wikidataId: "Q1" } },
      search: ["Transit Authority (organization)"],
      entities: { Q1: organizationItem("Transit Authority"), ...classes },
    });

    expect(await found(`Transit Authority (${acronym})`)).toEqual([
      "Wikipedia: Transit Authority (organization)", "Wikidata: Transit Authority facts",
    ]);
  });

  it.each([
    ["the article is a redirect to a section", { title: "Code for America", wikidataId: "Q1", redirect: { tofragment: "Programs" } }],
    ["the article has no Wikidata item", { title: "Code for America" }],
  ])("cites nothing when %s", async (_, article) => {
    stubWikimedia({ articles: { "Code for America": article }, entities: { Q1: organizationItem("Code for America"), ...classes } });
    expect(await found("Code for America")).toEqual([]);
  });

  it("cites nothing when no article or search result is titled with the name", async () => {
    const fetcher = stubWikimedia({ articles: {}, search: ["Tiny Organ"], entities: {} });
    expect(await found("Tiny Org")).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["Wikipedia answers with an HTTP error", "Wikipedia: HTTP 503", (url: URL) => url.hostname === "en.wikipedia.org" ? new Response("", { status: 503 }) : null],
    ["Wikidata answers with an HTTP error", "Wikidata: HTTP 500", (url: URL) => url.hostname === "www.wikidata.org" ? new Response("", { status: 500 }) : null],
    ["Wikidata answers with an API error", "Wikidata: API error", (url: URL) => url.searchParams.get("props") === "claims"
      ? Response.json({ error: { code: "maxlag", info: "Waiting for replication" } }) : null],
  ])("throws when %s, so no profile is saved from a partial look", async (_, message, failure) => {
    const wiki = stubWikimedia({
      articles: { "Code for America": { title: "Code for America", wikidataId: "Q1" } },
      entities: { Q1: organizationItem("Code for America"), ...classes },
    });
    vi.stubGlobal("fetch", async (input: string) => failure(new URL(input)) ?? wiki(input));

    await expect(findWikimediaSources({ name: "Code for America", jobs: [] })).rejects.toThrow(message);
  });
});
