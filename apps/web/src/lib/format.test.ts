import { expect, it } from "vitest";
import { employerInitials, formatDate, websiteHost } from "./format";

it("takes initials from the employer's first two words", () => {
  expect(employerInitials("Code for America")).toBe("CF");
  expect(employerInitials("Nava")).toBe("N");
  expect(employerInitials("  (U.S.) Digital Service ")).toBe("UD");
  expect(employerInitials("état de Genève")).toBe("ÉD");
});

it("formats a date with or without the year, in a given time zone", () => {
  const lateUtc = new Date("2026-11-20T23:30:00Z");
  expect(formatDate(lateUtc, { timeZone: "UTC" })).toBe("Nov 20, 2026");
  expect(formatDate(lateUtc, { year: false, timeZone: "UTC" })).toBe("Nov 20");
});

it("shows a website as its host name without www", () => {
  expect(websiteHost("https://www.codeforamerica.org/")).toBe("codeforamerica.org");
  expect(websiteHost("http://navapbc.com/about")).toBe("navapbc.com");
});
