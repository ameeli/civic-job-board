import { expect, it } from "vitest";
import { findListingSources } from "./company-sources";

const job = (sourceUrl: string, overrides: object = {}) => ({
  title: "Senior Engineer", location: "Remote", source: "tech-jobs-for-gov", sourceUrl,
  description: "Code for America is hiring a senior engineer to build tools that help people get safety-net benefits.",
  ...overrides,
});

it("cites each listing page once, skips listings too short to say anything, and keeps the newest three", async () => {
  const sources = await findListingSources({
    name: "Code for America",
    jobs: [
      job("https://tjfg.example/1", { location: null }),
      job("https://tjfg.example/1", { title: "Designer" }),
      job("https://dscovery.example/2", { description: "Practice: Engineering" }),
      job("https://tjfg.example/3", { source: "diversify-tech" }),
      job("https://tjfg.example/4"),
      job("https://tjfg.example/5"),
    ],
  });

  expect(sources.map(source => source.url)).toEqual(["https://tjfg.example/1", "https://tjfg.example/3", "https://tjfg.example/4"]);
  expect(sources[0]).toEqual({
    url: "https://tjfg.example/1",
    title: "Senior Engineer, job listing",
    publisher: "Tech Jobs for Gov",
    text: `Job at Code for America: Senior Engineer\n${job("").description}`,
  });
  expect(sources[1]!.publisher).toBe("Diversify Tech");
});
