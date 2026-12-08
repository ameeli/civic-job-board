import { employerKey, type CompanySource } from "@civic-job-board/core/company-profile";
import type { FindCompanySources } from "./company-sources";

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
// Wikimedia asks automated clients to identify themselves.
const USER_AGENT = "civic-job-board/1.0 (https://github.com/ameeli/civic-job-board)";
const REQUEST_TIMEOUT_MS = 10_000;
const SEARCH_RESULTS = 3;
// Wikidata's "organization" class. Organizations' classes reach it within this many
// subclass-of steps; places such as a city's or a state's article reach it only later.
const ORGANIZATION = "Q43229";
const MAX_SUBCLASS_STEPS = 4;
// The most items one Wikidata request may read.
const MAX_ITEMS_PER_REQUEST = 50;

/**
 * The employer's Wikipedia article and its Wikidata facts, cited only when Wikimedia's own
 * data shows they are about this employer: the article's title, or one of the Wikidata
 * item's English label or aliases, is the employer's name, and the item is an
 * organization. When unsure it cites nothing. It throws when Wikipedia or Wikidata can't
 * be read, so a profile is never saved from a partial look.
 */
export const findWikimediaSources: FindCompanySources = async ({ name }) => {
  const article = await readWikipediaArticle(name) ?? await searchWikipedia(name);
  if (!article) return [];
  const item = await readWikidataItem(article.wikidataId);
  if (!item || !isSameName(name, article.title, item.names) || !await isOrganization(item.claims)) return [];
  const facts = await wikidataFacts(article.wikidataId, item);
  return [
    { url: article.url, title: article.title, publisher: "Wikipedia", text: article.text },
    ...(facts ? [facts] : []),
  ];
};

function isSameName(employerName: string, articleTitle: string, names: string[] = []): boolean {
  const key = employerKey(employerName.replace(/\s*\((?=[A-Za-z0-9]*[A-Z][A-Za-z0-9]*[A-Z])[A-Za-z0-9]+\)\s*$/, ""));
  const titleKey = employerKey(articleTitle.replace(/\s*\([^()]*\)\s*$/, ""));
  return key !== "" && (titleKey === key || names.some(name => employerKey(name) === key));
}

async function getJson(service: string, api: string, params: Record<string, string>): Promise<unknown> {
  const url = `${api}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, "api-user-agent": USER_AGENT },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${service}: HTTP ${response.status}`);
  const answer: unknown = await response.json();
  if (answer !== null && typeof answer === "object" && "error" in answer) throw new Error(`${service}: API error`);
  return answer;
}

interface WikipediaArticle {
  title: string;
  url: string;
  text: string;
  wikidataId: string;
}

/**
 * The article a title names, following redirects. Missing pages, disambiguation pages,
 * redirects to a section of another article, and articles with no Wikidata item are not
 * articles about one organization, so they read as null.
 */
async function readWikipediaArticle(title: string): Promise<WikipediaArticle | null> {
  const answer = await getJson("Wikipedia", WIKIPEDIA_API, {
    action: "query", titles: title, redirects: "1", prop: "extracts|pageprops|info",
    explaintext: "1", inprop: "url", ppprop: "disambiguation|wikibase_item",
  }) as {
    query?: {
      redirects?: { tofragment?: string }[];
      pages?: { title: string; missing?: boolean; fullurl?: string; extract?: string; pageprops?: { disambiguation?: string; wikibase_item?: string } }[];
    };
  };
  const page = answer.query?.pages?.[0];
  if (!page || page.missing || answer.query?.redirects?.some(redirect => redirect.tofragment)) return null;
  if (page.pageprops && "disambiguation" in page.pageprops) return null;
  const text = page.extract?.trim();
  const wikidataId = page.pageprops?.wikibase_item;
  if (!page.fullurl || !text || !wikidataId) return null;
  return { title: page.title, url: page.fullurl, text, wikidataId };
}

/** The first of the top search results whose title is the employer's name, for names that are not an article's title. */
async function searchWikipedia(employerName: string): Promise<WikipediaArticle | null> {
  const answer = await getJson("Wikipedia", WIKIPEDIA_API, {
    action: "query", list: "search", srsearch: employerName, srlimit: String(SEARCH_RESULTS), srprop: "",
  }) as { query?: { search?: { title: string }[] } };
  for (const { title } of answer.query?.search ?? []) {
    if (!isSameName(employerName, title)) continue;
    const article = await readWikipediaArticle(title);
    if (article) return article;
  }
  return null;
}

interface WikidataTime {
  time?: string;
  precision?: number;
}

interface Statement {
  rank?: string;
  mainsnak?: { datavalue?: { value?: unknown } };
  qualifiers?: { P585?: { datavalue?: { value?: WikidataTime } }[] };
}
type Claims = Record<string, Statement[] | undefined>;
// Names in English, and in "mul", the code Wikidata uses for a name shared by many languages.
const NAME_LANGUAGES = ["en", "mul"] as const;
interface WikidataEntity {
  labels?: Partial<Record<(typeof NAME_LANGUAGES)[number], { value: string }>>;
  aliases?: Partial<Record<(typeof NAME_LANGUAGES)[number], { value: string }[]>>;
  claims?: Claims;
}

/** An item's English label, else its multilingual one. */
const labelOf = (entity: WikidataEntity | undefined) => entity?.labels?.en?.value ?? entity?.labels?.mul?.value;

/** Wikidata items by id, in as many requests as the id count needs, made at once. */
async function readWikidataEntities(ids: string[], props: string): Promise<Record<string, WikidataEntity>> {
  const batches = [];
  for (let start = 0; start < ids.length; start += MAX_ITEMS_PER_REQUEST) {
    batches.push(ids.slice(start, start + MAX_ITEMS_PER_REQUEST));
  }
  const answers = await Promise.all(batches.map(batch => getJson("Wikidata", WIKIDATA_API, {
    action: "wbgetentities", ids: batch.join("|"), props, languages: NAME_LANGUAGES.join("|"),
  }) as Promise<{ entities?: Record<string, WikidataEntity> }>));
  return Object.assign({}, ...answers.map(answer => answer.entities ?? {}));
}

/** A Wikidata item's display label, English names, and statements, or null when it has none. */
async function readWikidataItem(id: string) {
  const entity = (await readWikidataEntities([id], "labels|aliases|claims"))[id];
  if (!entity?.claims) return null;
  const names = [
    entity.labels?.en?.value, ...(entity.aliases?.en ?? []).map(alias => alias.value),
  ].filter((name): name is string => !!name);
  return { label: labelOf(entity) ?? null, names, claims: entity.claims };
}
type WikidataItem = NonNullable<Awaited<ReturnType<typeof readWikidataItem>>>;

/** Statements of a property that have a value, never deprecated ones. */
const valid = (claims: Claims, property: string) =>
  (claims[property] ?? []).filter(statement => statement.rank !== "deprecated" && statement.mainsnak?.datavalue);

/** Rank only usable statements when a predicate is supplied, so unusable preferred claims cannot block fallback. */
function current(claims: Claims, property: string, isUsable?: (value: unknown) => boolean): Statement[] {
  const statements = valid(claims, property).filter(statement => !isUsable || isUsable(statement.mainsnak!.datavalue!.value));
  const preferred = statements.filter(statement => statement.rank === "preferred");
  return preferred.length ? preferred : statements;
}

const itemIds = (statements: Statement[]) =>
  [...new Set(statements.map(statement => (statement.mainsnak!.datavalue!.value as { id?: string }).id).filter(Boolean) as string[])];

/** Whether the item is an instance of a class within MAX_SUBCLASS_STEPS subclass-of steps of "organization". */
async function isOrganization(claims: Claims): Promise<boolean> {
  let classes = itemIds(valid(claims, "P31"));
  const seen = new Set(classes);
  for (let step = 0; ; step++) {
    if (classes.includes(ORGANIZATION)) return true;
    if (step === MAX_SUBCLASS_STEPS || classes.length === 0) return false;
    const entities = await readWikidataEntities(classes, "claims");
    classes = itemIds(Object.values(entities).flatMap(entity => valid(entity.claims ?? {}, "P279")))
      .filter(id => !seen.has(id));
    for (const id of classes) seen.add(id);
  }
}

const USD = "http://www.wikidata.org/entity/Q4917";
const year = (date: WikidataTime | undefined) =>
  typeof date?.precision === "number" && date.precision >= 9 && typeof date.time === "string"
    ? date.time.match(/^[+-]?(\d{4})/)?.[1] : undefined;
const pointInTime = (statement: Statement) => statement.qualifiers?.P585?.[0]?.datavalue?.value;

/** The statement with the latest point in time (undated ones count as oldest). */
function latest(statements: Statement[]): Statement | undefined {
  const order = (statement: Statement) => {
    const date = pointInTime(statement)?.time?.match(/^([+-]?\d+)-(\d{2})-(\d{2})/);
    return Number(date?.[1] ?? 0) * 10_000 + Number(date?.[2] ?? 0) * 100 + Number(date?.[3] ?? 0);
  };
  return statements.toSorted((a, b) => order(b) - order(a))[0];
}

/** A quantity statement's amount and year, or null when it has no amount. */
function quantity(statement: Statement | undefined) {
  const value = statement?.mainsnak?.datavalue?.value as { amount?: string; unit?: string } | undefined;
  const amount = Number(value?.amount);
  return Number.isFinite(amount) ? { amount, unit: value?.unit ?? "", year: year(pointInTime(statement!)) } : null;
}

const withYear = (text: string, when: string | undefined) => when ? `${text} (${when})` : text;

/**
 * A source listing the item's facts (type, founding, headquarters, size, revenue, website), or null when it
 * states none. The ones the Company tab's header shows are also kept as data: the first type, the latest
 * employee count, the founding year, and the website.
 */
async function wikidataFacts(id: string, { label, claims }: WikidataItem): Promise<CompanySource | null> {
  const types = itemIds(current(claims, "P31"));
  const headquarters = itemIds(current(claims, "P159"));
  const labelled = await readWikidataEntities([...new Set([...types, ...headquarters])], "labels");
  const labels = (ids: string[]) => ids.map(item => labelOf(labelled[item])).filter((name): name is string => !!name);
  const typeLabels = labels(types);
  const founded = current(claims, "P571")
    .map(statement => year(statement.mainsnak!.datavalue!.value as WikidataTime | undefined))
    .find(Boolean);
  const employees = quantity(latest(current(claims, "P1128")));
  const revenue = quantity(latest(current(claims, "P2139")));
  const website = current(claims, "P856", value =>
    typeof value === "string" && /^https?:\/\//i.test(value) && URL.canParse(value),
  )[0]?.mainsnak?.datavalue?.value as string | undefined;

  const lines = [
    ["Type", typeLabels.join(", ")],
    ["Founded", founded],
    ["Headquarters", labels(headquarters).join(", ")],
    ["Employees", employees && withYear(employees.amount.toLocaleString("en-US"), employees.year)],
    ["Total revenue", revenue?.unit === USD && withYear(`US$${revenue.amount.toLocaleString("en-US")}`, revenue.year)],
    ["Official website", website],
  ].filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`);
  if (lines.length === 0) return null;

  const name = label ?? id;
  const facts = {
    ...(typeLabels[0] && { type: typeLabels[0] }),
    ...(employees && { employees: employees.amount }),
    ...(founded && { founded }),
    ...(website && { website }),
  };
  return {
    url: `https://www.wikidata.org/wiki/${id}`,
    title: `${name} facts`,
    publisher: "Wikidata",
    text: [`Name: ${name}`, ...lines].join("\n"),
    ...(Object.keys(facts).length > 0 && { facts }),
  };
}
