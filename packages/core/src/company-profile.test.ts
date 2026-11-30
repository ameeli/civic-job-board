import { describe, expect, it } from "vitest";
import {
  buildCompanyProfileRequest,
  employerKey,
  isEmptyCompanyProfile,
  emptyCompanyProfile,
  readCompanyProfileAnswer,
  type CompanySource,
} from "./company-profile";

describe("employerKey", () => {
  it("ignores case, punctuation, accents, '&', a leading 'The', and legal suffixes", () => {
    expect(employerKey("Nava PBC")).toBe("nava");
    expect(employerKey("Nava, Inc.")).toBe("nava");
    expect(employerKey("City of New York, Office of Technology & Innovation"))
      .toBe(employerKey("City of New York, Office of Technology and Innovation"));
    expect(employerKey("The Port Authority of New York and New Jersey")).toBe("port authority of new york and new jersey");
    expect(employerKey("Código para México")).toBe("codigo para mexico");
    expect(employerKey("  Code   for America  ")).toBe("code for america");
  });

  it("keeps a name that is only a suffix or 'The', and is empty without letters or digits", () => {
    expect(employerKey("The")).toBe("the");
    expect(employerKey("Company")).toBe("company");
    expect(employerKey(" — ")).toBe("");
  });
});

const sources: CompanySource[] = [
  { url: "https://en.wikipedia.org/wiki/Code_for_America", title: "Code for America", publisher: "Wikipedia", text: "Code for America is a nonprofit." },
  { url: "https://www.wikidata.org/wiki/Q5140200", title: "Code for America (Wikidata)", publisher: "Wikidata", text: "Employees: 200", website: "https://codeforamerica.org" },
  { url: "https://jobs.example/1", title: "Engineer, job listing", publisher: "Tech Jobs for Gov", text: "Build benefits tools." },
];

const answer = (profile: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(profile) }] } }] });

describe("buildCompanyProfileRequest", () => {
  it("numbers the sources and asks for every list as JSON", () => {
    const request = buildCompanyProfileRequest("Code for America", sources, new Date("2026-11-30T20:00:00Z"));
    const prompt = request.contents[0]!.parts[0]!.text;
    expect(prompt).toMatch(/^Today: 2026-11-30\nNews cutoff date: 2024-11-30\nEmployer: Code for America\n/);
    expect(prompt).toContain("[1] Code for America (Wikipedia) https://en.wikipedia.org/wiki/Code_for_America\nCode for America is a nonprofit.");
    expect(prompt).toContain("[3] Engineer, job listing (Tech Jobs for Gov) https://jobs.example/1");
    expect(request.generationConfig.responseJsonSchema.required)
      .toEqual(["whatTheyDo", "mission", "sizeAndFunding", "recentNews", "great", "knowBefore"]);
  });

  it("caps each source's text", () => {
    const long = [{ ...sources[0]!, text: "x".repeat(10_000) }];
    const prompt = buildCompanyProfileRequest("Code for America", long, new Date()).contents[0]!.parts[0]!.text;
    expect(prompt.match(/x+/)![0]).toHaveLength(4_000);
  });
});

describe("readCompanyProfileAnswer", () => {
  it("keeps only cited sources, renumbered by first citation down the page", () => {
    const profile = readCompanyProfileAnswer(answer({
      whatTheyDo: [{ text: "Builds government services. [3]", sources: [3, 1] }],
      mission: [],
      sizeAndFunding: [{ text: "It has about 200 staff.", sources: [2] }],
      recentNews: [],
      great: [{ text: "Mission-driven work.", sources: [1] }],
      knowBefore: [],
    }), sources);

    expect(profile).toEqual({
      sections: {
        whatTheyDo: [{ text: "Builds government services.", sources: [1, 2] }],
        mission: [],
        sizeAndFunding: [{ text: "It has about 200 staff.", sources: [3] }],
        recentNews: [],
      },
      take: { great: [{ text: "Mission-driven work.", sources: [2] }], knowBefore: [] },
      sources: [
        { url: "https://jobs.example/1", title: "Engineer, job listing", publisher: "Tech Jobs for Gov" },
        { url: "https://en.wikipedia.org/wiki/Code_for_America", title: "Code for America", publisher: "Wikipedia" },
        { url: "https://www.wikidata.org/wiki/Q5140200", title: "Code for America (Wikidata)", publisher: "Wikidata" },
      ],
      website: "https://codeforamerica.org",
    });
  });

  it("drops uncited claims, citations of unknown sources, and blank or malformed claims", () => {
    const profile = readCompanyProfileAnswer(answer({
      whatTheyDo: [
        { text: "No citation at all.", sources: [] },
        { text: "Cites a source that was never given.", sources: [9, 0, -1, 1.5] },
        { text: "   ", sources: [1] },
        { text: 42, sources: [1] },
        "not a claim",
        null,
        { text: "Kept.", sources: [1, 1, 7] },
      ],
      mission: "not a list",
    }), sources)!;

    expect(profile.sections.whatTheyDo).toEqual([{ text: "Kept.", sources: [1] }]);
    expect(profile.sections.mission).toEqual([]);
    expect(profile.sources).toHaveLength(1);
    expect(profile.website).toBeNull();
  });

  it("caps each list's length", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ text: `News ${i}.`, sources: [1] }));
    expect(readCompanyProfileAnswer(answer({ recentNews: many }), sources)!.sections.recentNews).toHaveLength(3);
  });

  it("reads an answer with nothing cited as an empty profile", () => {
    const profile = readCompanyProfileAnswer(answer({ whatTheyDo: [{ text: "Uncited.", sources: [] }] }), sources)!;
    expect(profile).toEqual(emptyCompanyProfile());
    expect(isEmptyCompanyProfile(profile)).toBe(true);
  });

  it("reads malformed, truncated, blocked, or empty answers as unreadable", () => {
    expect(readCompanyProfileAnswer({ candidates: [{ content: { parts: [{ text: "{\"whatTheyDo\": [" }] } }] }, sources)).toBeNull();
    expect(readCompanyProfileAnswer(answer([1, 2]), sources)).toBeNull();
    expect(readCompanyProfileAnswer({ candidates: [{ finishReason: "SAFETY" }] }, sources)).toBeNull();
    expect(readCompanyProfileAnswer(null, sources)).toBeNull();
  });
});
