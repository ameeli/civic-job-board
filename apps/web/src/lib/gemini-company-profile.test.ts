import { afterEach, expect, it, vi } from "vitest";
import { requestGeminiCompanyProfile } from "./gemini-company-profile";

afterEach(() => vi.unstubAllGlobals());

const sources = [{ url: "https://tjfg.example/1", title: "Engineer, job listing", publisher: "Tech Jobs for Gov", text: "Nava builds services." }];
const answer = (profile: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(profile) }] } }] });

it("posts the numbered sources to the model with the API key and reads the cited profile", async () => {
  const fetcher = vi.fn(async () => answer({ whatTheyDo: [{ text: "Builds services.", sources: [1] }] }));
  vi.stubGlobal("fetch", fetcher);

  expect(await requestGeminiCompanyProfile("test-key", "Nava PBC", sources)).toMatchObject({
    outcome: "answer",
    profile: { sections: { whatTheyDo: [{ text: "Builds services.", sources: [1] }] }, sources: [{ url: sources[0]!.url }] },
  });
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
  expect(init).toMatchObject({ method: "POST", headers: { "x-goog-api-key": "test-key" } });
  expect(JSON.parse(String(init.body)).contents[0].parts[0].text).toContain("[1] Engineer, job listing (Tech Jobs for Gov)");
});

it("tells an unreadable answer from a failed request", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("not JSON")));
  expect(await requestGeminiCompanyProfile("test-key", "Nava PBC", sources)).toEqual({ outcome: "unreadable" });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ candidates: [{ finishReason: "MAX_TOKENS" }] })));
  expect(await requestGeminiCompanyProfile("test-key", "Nava PBC", sources)).toEqual({ outcome: "unreadable" });

  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429 })));
  expect(await requestGeminiCompanyProfile("test-key", "Nava PBC", sources)).toEqual({ outcome: "failed", error: "Gemini: HTTP 429", status: 429 });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
  expect(await requestGeminiCompanyProfile("test-key", "Nava PBC", sources)).toEqual({ outcome: "failed", error: "fetch failed", status: null });
});
