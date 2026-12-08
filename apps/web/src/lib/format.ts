// Display helpers with no server dependencies, so client components can use them.

/** Up to two initials for an employer's round badge, from the first two words. */
export function employerInitials(employerName: string): string {
  return employerName
    .split(/\s+/)
    .map(word => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** A date as "Nov 20, 2026", or "Nov 20" without the year, in the reader's time zone unless one is given. */
export function formatDate(date: Date, { year = true, timeZone }: { year?: boolean; timeZone?: "UTC" } = {}): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year && { year: "numeric" }), timeZone });
}

/** A website's address as people say it: its host name without "www.", such as "codeforamerica.org". */
export function websiteHost(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}
