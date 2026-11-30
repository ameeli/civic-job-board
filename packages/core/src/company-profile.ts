import { TAGGING_MODEL } from "./job-tags";

/** The model that writes company profiles: the same free-tier model that tags jobs. */
export const COMPANY_PROFILE_MODEL = TAGGING_MODEL;

const LEGAL_SUFFIXES = new Set([
  "inc", "incorporated", "llc", "ltd", "limited", "corp", "corporation", "co", "company", "pbc", "plc", "lp", "llp",
]);

/**
 * The cache key for an employer: case, accents, punctuation, "&" versus "and", a leading
 * "The", and trailing legal suffixes (Inc, LLC, PBC, ...) are ignored, so "Nava PBC" and
 * "Nava, Inc." share one profile. Empty when the name has no letters or digits.
 */
export function employerKey(employerName: string): string {
  const words = employerName.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
  if (words.length > 1 && words[0] === "the") words.shift();
  while (words.length > 1 && LEGAL_SUFFIXES.has(words.at(-1)!)) words.pop();
  return words.join(" ");
}

/** One web page the profile may cite, with the text the model reads from it. */
export interface CompanySource {
  url: string;
  title: string;
  /** Who published it, such as "Wikipedia" or a job board's name. */
  publisher: string;
  text: string;
  /** The employer's official website, which the profile links when it cites this source. */
  website?: string;
}

/** One sentence of the profile and the sources (1-based, into `CompanyProfile.sources`) that state it. */
export interface CitedClaim {
  text: string;
  sources: number[];
}

/** The profile's factual sections, in display order, with their headings. */
export const PROFILE_SECTIONS = {
  whatTheyDo: "What they do",
  mission: "Mission",
  sizeAndFunding: "Size & funding",
  recentNews: "Recent news",
} as const;
export type ProfileSection = keyof typeof PROFILE_SECTIONS;

/** Opinionated notes for a job seeker, each still backed by cited facts. */
export const TAKE_LISTS = {
  great: "Why it could be great",
  knowBefore: "Know before you apply",
} as const;
export type TakeList = keyof typeof TAKE_LISTS;

/** A company profile as stored and shown: every claim cites at least one listed source. */
export interface CompanyProfile {
  sections: Record<ProfileSection, CitedClaim[]>;
  take: Record<TakeList, CitedClaim[]>;
  /** Only the sources some claim cites, numbered by first citation. */
  sources: { url: string; title: string; publisher: string }[];
  website: string | null;
}

const MAX_CLAIMS: Record<ProfileSection | TakeList, number> = {
  whatTheyDo: 3, mission: 2, sizeAndFunding: 3, recentNews: 3, great: 3, knowBefore: 3,
};
const MAX_SOURCE_CHARS = 4_000;
// "Recent news" covers this many years before the profile is written.
const NEWS_YEARS = 2;
const day = (date: Date) => date.toISOString().slice(0, 10);

const INSTRUCTIONS = `You write short company profiles for someone deciding whether to apply to a job there.
Use ONLY the numbered sources you are given; never add outside knowledge.
Some sources may describe a different organization with a similar name. The job listings are always about the employer: ignore any other source that is not clearly about the same employer.
Every claim is one plain English sentence of 35 words or fewer. List only the numbers of the sources that state that claim itself; never cite a source just because it is about the employer. Do not put source numbers in the sentence.
Leave a list empty when the sources say nothing for it; an empty list is better than a guess.
- whatTheyDo (1-${MAX_CLAIMS.whatTheyDo}): what the organization does and for whom.
- mission (0-${MAX_CLAIMS.mission}): its stated mission or purpose.
- sizeAndFunding (0-${MAX_CLAIMS.sizeAndFunding}): headcount, budget, revenue, funding, ownership, or founding year.
- recentNews (0-${MAX_CLAIMS.recentNews}): events dated on or after the news cutoff date, with the date in the sentence. Anything older is not news: leave it out.
- great (1-${MAX_CLAIMS.great}): your opinion of why it could be a great place to work, for example its mission, the people it serves, its pay, benefits, or flexibility. Each point must rest on facts the cited sources state; give at least one whenever the sources describe its work or mission.
- knowBefore (0-${MAX_CLAIMS.knowBefore}): your opinion of what a candidate should know before applying, for example the hiring process, location or residency rules, contract or temporary roles, or recent changes. Each point must rest on facts the cited sources state.`;

const claimListSchema = {
  type: "array",
  items: {
    type: "object",
    properties: { text: { type: "string" }, sources: { type: "array", items: { type: "integer" } } },
    required: ["text", "sources"],
  },
};

/** The Gemini generateContent body asking for a profile of one employer from numbered sources, as of `today`. */
export function buildCompanyProfileRequest(employerName: string, sources: CompanySource[], today: Date) {
  const newsCutoff = new Date(today);
  newsCutoff.setUTCFullYear(today.getUTCFullYear() - NEWS_YEARS);
  const numbered = sources.map((source, index) =>
    `[${index + 1}] ${source.title} (${source.publisher}) ${source.url}\n${source.text.slice(0, MAX_SOURCE_CHARS)}`,
  ).join("\n\n");
  return {
    systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
    contents: [{ role: "user", parts: [{ text: `Today: ${day(today)}\nNews cutoff date: ${day(newsCutoff)}\nEmployer: ${employerName}\n\nSources:\n\n${numbered}` }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: Object.fromEntries(Object.keys(MAX_CLAIMS).map(list => [list, claimListSchema])),
        required: Object.keys(MAX_CLAIMS),
      },
    },
  };
}

/** A profile with nothing in it, saved when no sources about the employer were found. */
export function emptyCompanyProfile(): CompanyProfile {
  return {
    sections: { whatTheyDo: [], mission: [], sizeAndFunding: [], recentNews: [] },
    take: { great: [], knowBefore: [] },
    sources: [],
    website: null,
  };
}

/** True when the profile has no claim at all. */
export function isEmptyCompanyProfile(profile: CompanyProfile): boolean {
  return [...Object.values(profile.sections), ...Object.values(profile.take)].every(claims => claims.length === 0);
}

// Citation markers the model sometimes writes into a sentence despite the instructions.
const INLINE_CITATIONS = /\s*\[\d+(?:\s*[,–-]\s*\d+)*\]/g;

/**
 * Reads a completed Gemini answer into a profile, or null when the answer is unreadable
 * (malformed, truncated, blocked, or empty). Claims citing no given source are dropped,
 * so nothing uncited is ever shown; the cited sources are renumbered by first citation.
 */
export function readCompanyProfileAnswer(response: unknown, sources: CompanySource[]): CompanyProfile | null {
  let answer: Record<string, unknown>;
  try {
    const text = (response as { candidates: { content: { parts: { text: string }[] } }[] }).candidates[0]!.content.parts[0]!.text;
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    answer = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  // Given source number (1-based) -> number in the profile's own source list.
  const renumbered = new Map<number, number>();
  const cited: CompanyProfile["sources"] = [];
  let website: string | null = null;

  const readClaims = (list: ProfileSection | TakeList): CitedClaim[] => {
    const value = answer[list];
    if (!Array.isArray(value)) return [];
    const claims: CitedClaim[] = [];
    for (const item of value) {
      if (claims.length === MAX_CLAIMS[list]) break;
      const { text, sources: refs } = (item ?? {}) as { text?: unknown; sources?: unknown };
      if (typeof text !== "string" || !Array.isArray(refs)) continue;
      const sentence = text.replace(INLINE_CITATIONS, "").trim();
      const given = [...new Set(refs)].filter((ref): ref is number =>
        Number.isInteger(ref) && (ref as number) >= 1 && (ref as number) <= sources.length);
      if (!sentence || given.length === 0) continue;
      claims.push({
        text: sentence,
        sources: given.map(ref => {
          let number = renumbered.get(ref);
          if (number === undefined) {
            const source = sources[ref - 1]!;
            cited.push({ url: source.url, title: source.title, publisher: source.publisher });
            website ??= source.website ?? null;
            number = cited.length;
            renumbered.set(ref, number);
          }
          return number;
        }).sort((a, b) => a - b),
      });
    }
    return claims;
  };

  // Read in display order so source numbers rise down the page.
  const sections = Object.fromEntries(
    (Object.keys(PROFILE_SECTIONS) as ProfileSection[]).map(section => [section, readClaims(section)]),
  ) as CompanyProfile["sections"];
  const take = Object.fromEntries(
    (Object.keys(TAKE_LISTS) as TakeList[]).map(list => [list, readClaims(list)]),
  ) as CompanyProfile["take"];
  return { sections, take, sources: cited, website };
}
