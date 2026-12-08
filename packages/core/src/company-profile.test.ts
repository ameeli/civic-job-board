import { describe, expect, it } from "vitest";
import {
  buildCompanyProfileRequest,
  employerKey,
  isEmptyCompanyProfile,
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
  { url: "https://tjfg.example/1", title: "Engineer, job listing", publisher: "Tech Jobs for Gov", text: "Nava builds benefits tools." },
  { url: "https://ctfg.example/2", title: "Designer, job listing", publisher: "Civic Tech Field Guide", text: "Nava has 600 staff." },
  { url: "https://dt.example/3", title: "Analyst, job listing", publisher: "Diversify Tech", text: "Nava serves states." },
];

const answer = (profile: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(profile) }] } }] });

describe("buildCompanyProfileRequest", () => {
  it("numbers the sources, dates the request, and asks for every section and take list as JSON", () => {
    const request = buildCompanyProfileRequest("Nava PBC", sources, new Date("2026-11-30T20:00:00Z"));
    const prompt = request.contents[0]!.parts[0]!.text;
    expect(prompt).toMatch(/^Today: 2026-11-30\nNews cutoff date: 2024-11-30\nEmployer: Nava PBC\n/);
    expect(prompt).toContain("[1] Engineer, job listing (Tech Jobs for Gov) https://tjfg.example/1\nNava builds benefits tools.");
    expect(prompt).toContain("[3] Analyst, job listing (Diversify Tech) https://dt.example/3");
    expect(request.generationConfig.responseJsonSchema.required).toEqual(["whatTheyDo", "mission", "sizeAndFunding", "recentNews", "great", "knowBefore"]);
  });

  it("caps each source's text", () => {
    const long = [{ ...sources[0]!, text: "x".repeat(10_000) }];
    const prompt = buildCompanyProfileRequest("Nava PBC", long, new Date()).contents[0]!.parts[0]!.text;
    expect(prompt.match(/x{100,}/)![0]).toHaveLength(4_000);
  });
});

describe("readCompanyProfileAnswer", () => {
  it("keeps only cited sources, renumbered by first citation down the page", () => {
    const profile = readCompanyProfileAnswer(answer({
      // The take comes first in the answer but after the sections on the page.
      great: [{ text: "Its work reaches people in every state.", sources: [3] }],
      knowBefore: [{ text: "It is a large team of about 600.", sources: [2] }],
      whatTheyDo: [{ text: "Nava builds benefits tools for states. [3]", sources: [3, 1] }],
      mission: [],
      sizeAndFunding: [{ text: "It has about 600 staff.", sources: [2] }],
      recentNews: [],
    }), sources);

    expect(profile).toEqual({
      sections: {
        whatTheyDo: [{ text: "Nava builds benefits tools for states.", sources: [1, 2] }],
        mission: [],
        sizeAndFunding: [{ text: "It has about 600 staff.", sources: [3] }],
        recentNews: [],
      },
      take: {
        great: [{ text: "Its work reaches people in every state.", sources: [1] }],
        knowBefore: [{ text: "It is a large team of about 600.", sources: [3] }],
      },
      sources: [
        { url: "https://dt.example/3", title: "Analyst, job listing", publisher: "Diversify Tech" },
        { url: "https://tjfg.example/1", title: "Engineer, job listing", publisher: "Tech Jobs for Gov" },
        { url: "https://ctfg.example/2", title: "Designer, job listing", publisher: "Civic Tech Field Guide" },
      ],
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
      knowBefore: [{ text: "An opinion with no citation.", sources: [] }],
    }), sources)!;

    expect(profile.sections.whatTheyDo).toEqual([{ text: "Kept.", sources: [1] }]);
    expect(profile.sections.mission).toEqual([]);
    expect(profile.take).toEqual({ great: [], knowBefore: [] });
    expect(profile.sources).toHaveLength(1);
  });

  it("caps each section's and take list's length", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ text: `Point ${i}.`, sources: [1] }));
    const profile = readCompanyProfileAnswer(answer({ recentNews: many, great: many }), sources)!;
    expect(profile.sections.recentNews).toHaveLength(3);
    expect(profile.take?.great).toHaveLength(3);
  });

  it("reads an answer with nothing cited as an empty profile", () => {
    const profile = readCompanyProfileAnswer(answer({ whatTheyDo: [{ text: "Uncited.", sources: [] }] }), sources)!;
    expect(profile.sources).toEqual([]);
    expect(isEmptyCompanyProfile(profile)).toBe(true);
  });

  it("does not read a profile with only a cited take as empty", () => {
    const profile = readCompanyProfileAnswer(answer({ great: [{ text: "Mission-driven work.", sources: [1] }] }), sources)!;
    expect(isEmptyCompanyProfile(profile)).toBe(false);
  });

  it("reads malformed, truncated, blocked, or empty answers as unreadable", () => {
    expect(readCompanyProfileAnswer({ candidates: [{ content: { parts: [{ text: "{\"whatTheyDo\": [" }] } }] }, sources)).toBeNull();
    expect(readCompanyProfileAnswer(answer([1, 2]), sources)).toBeNull();
    expect(readCompanyProfileAnswer({ candidates: [{ finishReason: "SAFETY" }] }, sources)).toBeNull();
    expect(readCompanyProfileAnswer(null, sources)).toBeNull();
  });
});
