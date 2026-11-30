import { employerKey, type CompanySource } from "@civic-job-board/core/company-profile";
import { sourceName } from "./job-display";

/** What source finders know about the employer: its name and some of its saved jobs. */
export interface Employer {
  name: string;
  jobs: { title: string; location: string | null; description: string; source: string; sourceUrl: string }[];
}

/**
 * Finds web pages about an employer for its profile to cite. This is the swappable step:
 * another finder (search grounding, a search API) can replace it without changing the
 * profile's prompt, cache, or display. It throws when a source cannot be reached, so a
 * profile is never saved from a partial look.
 */
export type FindCompanySources = (employer: Employer) => Promise<CompanySource[]>;

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
// Wikimedia asks automated clients to identify themselves.
const USER_AGENT = "civic-job-board/1.0 (https://github.com/ameeli/civic-job-board)";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_LISTING_SOURCES = 3;
const MAX_LISTING_CHARS = 3_000;
// Shorter descriptions (for example DSCovery's "Practice: Engineering") say nothing about the employer.
const MIN_LISTING_CHARS = 80;
const MAX_ARTICLE_CHARS = 6_000;
const SEARCH_RESULTS = 3;

/** Free, keyless sources: the employer's own job listings, its Wikipedia article, and its Wikidata facts. */
export const findCompanySources: FindCompanySources = async (employer) => {
  const article = await findWikipediaArticle(employer.name);
  const facts = article?.wikidataId ? await readWikidataFacts(article.wikidataId) : null;
  return [
    ...listingSources(employer),
    ...(article ? [article.source] : []),
    ...(facts ? [facts] : []),
  ];
};

function listingSources(employer: Employer): CompanySource[] {
  // A newsletter issue can list several of the employer's jobs on one page; cite that page once.
  const seen = new Set<string>();
  return employer.jobs
    .filter(job => job.description.trim().length >= MIN_LISTING_CHARS && !seen.has(job.sourceUrl) && seen.add(job.sourceUrl))
    .slice(0, MAX_LISTING_SOURCES)
    .map(job => ({
      url: job.sourceUrl,
      title: `${job.title}, job listing`,
      publisher: sourceName(job.source),
      text: [
        `Job at ${employer.name}: ${job.title}`,
        job.location && `Location: ${job.location}`,
        job.description.trim().slice(0, MAX_LISTING_CHARS),
      ].filter(Boolean).join("\n"),
    }));
}

async function getJson(service: string, api: string, params: Record<string, string>): Promise<unknown> {
  const url = `${api}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, "api-user-agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${service}: HTTP ${response.status}`);
  const answer: unknown = await response.json();
  if (answer !== null && typeof answer === "object" && "error" in answer) {
    throw new Error(`${service}: API error`);
  }
  return answer;
}

interface WikipediaPage {
  title: string;
  missing?: boolean;
  fullurl?: string;
  extract?: string;
  pageprops?: { disambiguation?: string; wikibase_item?: string };
}

async function readWikipediaPage(title: string): Promise<WikipediaPage | null> {
  const answer = await getJson("Wikipedia", WIKIPEDIA_API, {
    action: "query", titles: title, redirects: "1", prop: "extracts|pageprops|info",
    explaintext: "1", inprop: "url", ppprop: "disambiguation|wikibase_item",
  }) as { query?: { pages?: WikipediaPage[] } };
  const page = answer.query?.pages?.[0];
  if (!page || page.missing || !page.fullurl || !page.extract?.trim()) return null;
  if (page.pageprops && "disambiguation" in page.pageprops) return null;
  return page;
}

// Words too common to show that a Wikipedia title names the employer.
const FILLER_WORDS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "the", "to"]);
const words = (name: string) => employerKey(name).split(" ").filter(word => word && !FILLER_WORDS.has(word));

/**
 * Whether a search result's title plausibly names the employer: it holds every word of a
 * short name, or at least two thirds of a longer one's. Gemini is told to ignore any
 * source still not about the employer, so this only keeps clearly unrelated pages out.
 */
export function titleMatchesEmployer(title: string, employerName: string): boolean {
  const wanted = words(employerName);
  if (wanted.length === 0) return false;
  const have = new Set(words(title));
  const found = wanted.filter(word => have.has(word)).length;
  return found >= (wanted.length <= 2 ? wanted.length : Math.ceil(wanted.length * 2 / 3));
}

/** The employer's Wikipedia article: an exact title (or redirect) first, else the best matching search result. */
async function findWikipediaArticle(employerName: string) {
  let page = await readWikipediaPage(employerName);
  if (!page) {
    const search = await getJson("Wikipedia", WIKIPEDIA_API, {
      action: "query", list: "search", srsearch: employerName, srlimit: String(SEARCH_RESULTS), srprop: "",
    }) as { query?: { search?: { title: string }[] } };
    for (const { title } of search.query?.search ?? []) {
      if (!titleMatchesEmployer(title, employerName)) continue;
      page = await readWikipediaPage(title);
      if (page) break;
    }
  }
  if (!page) return null;
  return {
    source: { url: page.fullurl!, title: page.title, publisher: "Wikipedia", text: page.extract!.trim().slice(0, MAX_ARTICLE_CHARS) },
    wikidataId: page.pageprops?.wikibase_item ?? null,
  };
}

interface Statement {
  rank?: string;
  mainsnak?: { datavalue?: { value?: unknown } };
  qualifiers?: { P585?: { datavalue?: { value?: { time?: string } } }[] };
}
type Claims = Record<string, Statement[] | undefined>;

const USD = "http://www.wikidata.org/entity/Q4917";

/** Current statements of a property: preferred ones when any exist, never deprecated ones. */
function current(claims: Claims, property: string): Statement[] {
  const statements = (claims[property] ?? []).filter(statement => statement.rank !== "deprecated" && statement.mainsnak?.datavalue);
  const preferred = statements.filter(statement => statement.rank === "preferred");
  return preferred.length ? preferred : statements;
}

const year = (time: string | undefined) => time?.match(/^[+-]?(\d{4})/)?.[1];
const pointInTime = (statement: Statement) => statement.qualifiers?.P585?.[0]?.datavalue?.value?.time;

/** The statement with the latest point in time (undated ones count as oldest). */
function latest(statements: Statement[]): Statement | undefined {
  const order = (statement: Statement) => {
    const date = pointInTime(statement)?.match(/^([+-]?\d+)-(\d{2})-(\d{2})/);
    return Number(date?.[1] ?? 0) * 10_000 + Number(date?.[2] ?? 0) * 100 + Number(date?.[3] ?? 0);
  };
  return statements.toSorted((a, b) => order(b) - order(a))[0];
}

function quantity(statement: Statement | undefined, format: (amount: number, unit: string) => string | null) {
  const value = statement?.mainsnak?.datavalue?.value as { amount?: string; unit?: string } | undefined;
  const amount = Number(value?.amount);
  if (!Number.isFinite(amount)) return null;
  const text = format(amount, value?.unit ?? "");
  const when = year(pointInTime(statement!));
  return text && (when ? `${text} (${when})` : text);
}

const itemIds = (statements: Statement[]) =>
  [...new Set(statements.map(statement => (statement.mainsnak!.datavalue!.value as { id?: string }).id).filter(Boolean) as string[])];

/** A source listing the employer's Wikidata facts (type, founding, headquarters, size, revenue, website). */
async function readWikidataFacts(id: string): Promise<CompanySource | null> {
  const answer = await getJson("Wikidata", WIKIDATA_API, {
    action: "wbgetentities", ids: id, props: "claims|labels", languages: "en",
  }) as { entities?: Record<string, { labels?: { en?: { value: string } }; claims?: Claims }> };
  const entity = answer.entities?.[id];
  const claims = entity?.claims;
  if (!claims) return null;

  const types = itemIds(current(claims, "P31"));
  const headquarters = itemIds(current(claims, "P159"));
  const labels = await readWikidataLabels([...types, ...headquarters]);
  const label = (ids: string[]) => ids.map(item => labels.get(item)).filter(Boolean).join(", ");
  const website = current(claims, "P856").map(statement => statement.mainsnak!.datavalue!.value)
    .find((value): value is string => typeof value === "string" && /^https?:\/\//.test(value));

  const facts = [
    ["Type", label(types)],
    ["Founded", year((current(claims, "P571")[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined)?.time)],
    ["Headquarters", label(headquarters)],
    ["Employees", quantity(latest(current(claims, "P1128")), amount => amount.toLocaleString("en-US"))],
    ["Total revenue", quantity(latest(current(claims, "P2139")),
      (amount, unit) => unit === USD ? `US$${amount.toLocaleString("en-US")}` : null)],
    ["Official website", website],
  ].filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`);
  if (facts.length === 0) return null;

  const name = entity.labels?.en?.value ?? id;
  return {
    url: `https://www.wikidata.org/wiki/${id}`,
    title: `${name} facts`,
    publisher: "Wikidata",
    text: [`Name: ${name}`, ...facts].join("\n"),
    ...(website ? { website } : {}),
  };
}

async function readWikidataLabels(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const answer = await getJson("Wikidata", WIKIDATA_API, {
    action: "wbgetentities", ids: ids.slice(0, 50).join("|"), props: "labels", languages: "en",
  }) as { entities?: Record<string, { labels?: { en?: { value: string } } }> };
  return new Map(Object.entries(answer.entities ?? {})
    .flatMap(([item, { labels }]) => labels?.en ? [[item, labels.en.value] as const] : []));
}
