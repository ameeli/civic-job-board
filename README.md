# civic-job-board

Unified inbox-style job board for civic tech and tech-for-good roles.

A personal, single-user app that checks civic job boards and newsletters once a
day and merges the jobs it finds into one email-style inbox.

This repository is currently an **early version**: it deploys, has Google sign-in
locked to the owner's account, saves Tech Jobs for Gov, Civic Tech Field
Guide (its job board and its Field Guide Friday newsletter), Diversify Tech, free Tech Jobs for Good, DSCovery, and Diversify Tech newsletter listings on a daily check, tags each new job once with Gemini, and has CI.
After sign-in, the home page is the read-only "Commons" inbox: today's date in
the reader's time zone, the job count, and one card per saved job, ordered by
posted date, newest first, with undated jobs last. A card shows the title,
employer (or "Employer not listed"), location and posted date when available, and the sources that
list it ("via" one, "also on" the others). Tagged jobs also show their seniority,
role and sector tags, omitting `unknown`, and a one-line summary when available.
Clicking a card opens the job's detail sheet from the right (addressable as
`/?job=<id>`, so it survives reload; after opening from the inbox, Back closes it): title,
employer, location, salary, an Apply link (the application link when present,
otherwise the source listing), and two tabs: Role, with the summary, tags, sources,
posted date, and an expandable full description, when available; and Company, an
AI company profile with numbered citations (see [Company tab](#company-tab)).
The sheet opens on Role. Close or a click
outside the sheet returns to the list. While it is open, keyboard focus stays in
the sheet; closing returns focus to the opening title when possible. An unknown
or malformed job ID shows “Job not found” with the same close control.
With no saved jobs, it prompts you to run the daily check. When Civic
Tech Field Guide jobs are listed, a line credits the Field Guide under its CC BY
4.0 license. Read state, starring, archiving, filters, and the Connect tab
are not built yet; the [design reference](docs/design/README.md) shows the planned screens.

Above the inbox cards, a banner names job sources whose latest recorded
check failed, including checks that returned no listings. If that check started
more than 36 hours ago, the source instead appears as "not checked since" its
last check's UTC date, regardless of that check's result. A fresh successful
check removes that source from the banner. Sources with no recorded checks and
Gemini tagging failures are not included.

To put it online, follow [`docs/deploy.md`](docs/deploy.md).

## Stack and why

Hosting must cost **0 USD/month**, so every piece fits a free tier:

| Piece | Choice | Why |
| --- | --- | --- |
| Web app, server functions, daily check | [Vercel](https://vercel.com) Hobby plan, Next.js App Router | Free; one platform runs the UI, the API routes, and the built-in [cron](https://vercel.com/docs/cron-jobs). |
| Database | [Neon](https://neon.com) Free Postgres | Free serverless Postgres that pairs with Vercel. |
| Sign-in | [Better Auth](https://www.better-auth.com) with Google | Free library; sessions live in the app's own Neon database. See [Login](#login). |
| AI | Google Gemini free tier | Free; `gemini-3.1-flash-lite` tags jobs and writes company profiles. Free Google Search grounding (later) is only available on Gemini 2.5 Flash / Flash-Lite. |
| Email-only newsletters (later) | A dedicated Gmail account + Google Apps Script | Free; the script forwards new mail to the app. See [`apps-script/`](apps-script/README.md). |

Supabase, Cloudflare, Render, and GitHub Actions scheduling are deliberately not
used. GitHub Actions only runs CI.

### Repository layout

```
apps/web/        Next.js app deployed to Vercel (sign-in, job inbox, job detail sheet, daily cron routes)
packages/core/   Source adapters, pure job mapping, job tag lists, and shared auth checks
packages/db/     Drizzle schema, SQL migrations, and database helpers
apps-script/     Placeholder for the future Gmail forwarding script
```

It is a pnpm workspace. Workspace packages export their TypeScript source
directly; Next.js compiles them through `transpilePackages`.

### Database access: Drizzle

Typed SQL and migrations use [Drizzle ORM](https://orm.drizzle.team) with
[drizzle-kit](https://orm.drizzle.team/docs/kit-overview), chosen over Kysely
because the TypeScript schema in `packages/db/src/schema.ts` is the single
source of truth: query types come from it and drizzle-kit generates plain,
reviewable SQL migrations from it. Kysely would need its types and its
migrations written or generated separately. Drizzle also has first-class
Postgres drivers for both Neon and local Postgres, and an in-memory
[PGlite](https://pglite.dev) driver the unit tests use to apply the real
migrations without a database server.

The app connects with [node-postgres](https://node-postgres.com) (`pg`). Vercel
Functions run on [Fluid compute](https://vercel.com/docs/fluid-compute), where a
normal connection pool is reused across requests, and `attachDatabasePool` from
`@vercel/functions` closes idle connections before an instance suspends. The same
driver works against Neon and any local Postgres.

## Local setup

Requirements: Node.js 24 (see `.nvmrc`) and pnpm 10. `corepack enable` installs
the pnpm version pinned in `package.json`.

```sh
pnpm install
cp .env.example apps/web/.env.local    # then fill in the values (see below)
```

Commands, all run from the repository root:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the web app at http://localhost:3000 |
| `pnpm build` | Production build of the web app |
| `pnpm lint` | ESLint over the whole repository |
| `pnpm typecheck` | TypeScript in every package |
| `pnpm test` | Vitest unit tests in every package (no database needed) |
| `pnpm db:generate` | Generates a new SQL migration after editing `packages/db/src/schema.ts` |
| `pnpm db:migrate` | Applies pending migrations to `DATABASE_URL` |

Signing in locally needs the Google client from
[`docs/deploy.md`](docs/deploy.md#step-4-create-the-google-oauth-client), whose
redirect URIs include `http://localhost:3000`, and
`BETTER_AUTH_URL=http://localhost:3000`.

`pnpm dev` loads `apps/web/.env.local`; `pnpm db:migrate` does not read any
`.env` file, so export `DATABASE_URL` in your shell (or prefix the command) when
running it. Any Postgres works
locally, for example:

```sh
docker run -d --name civic-pg -e POSTGRES_PASSWORD=pw -p 5432:5432 postgres:17
export DATABASE_URL=postgres://postgres:pw@localhost:5432/postgres
pnpm db:migrate
```

To try the daily check locally (Vercel does not run crons in local dev), set
`CRON_SECRET`, run the app, and call the routes yourself, each source's fetch
first:

```sh
for source in tech-jobs-for-gov civic-tech-field-guide field-guide-friday diversify-tech tech-jobs-for-good dscovery diversify-tech-newsletter; do
  curl -H "Authorization: Bearer $CRON_SECRET" "http://localhost:3000/api/cron/fetch-jobs/$source"
done
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/tag-jobs
```

## Environment variables

Listed in [`.env.example`](.env.example). This repository is public: never
commit real values. Every `.env*` file except `.env.example` is gitignored.

| Variable | Used by | Value |
| --- | --- | --- |
| `DATABASE_URL` | App, `db:migrate` | Postgres connection string. On Neon, use the pooled connection string. |
| `CRON_SECRET` | Daily check | Random string of at least 16 characters. Vercel sends it as `Authorization: Bearer <CRON_SECRET>` on every cron request; the route rejects all requests when it is unset. |
| `ALLOWED_EMAIL` | Sign-in | The one Google account that may sign in, compared case-insensitively. Nobody can sign in when it is unset. |
| `BETTER_AUTH_SECRET` | Sign-in | Random string of at least 32 characters (`openssl rand -base64 32`) that signs session cookies. |
| `BETTER_AUTH_URL` | Sign-in | The app's own address without a trailing slash, such as `http://localhost:3000` or `https://civic-job-board.vercel.app`. Google's redirect URI is this plus `/api/auth/callback/google`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Sign-in | The Google OAuth client; see [`docs/deploy.md`](docs/deploy.md#step-4-create-the-google-oauth-client). |
| `GEMINI_API_KEY` | Daily check, Company tab | Google Gemini API key (free tier) for tagging jobs and writing company profiles. When it is unset, tagging is skipped and recorded while fetching still works; see [Company tab](#company-tab) for profile behavior. |

In production, set them in the Vercel project's environment variables
([`docs/deploy.md`](docs/deploy.md#step-5-set-the-environment-variables-in-vercel)).

## Deploys

Vercel deploys from GitHub. [`docs/deploy.md`](docs/deploy.md) walks through the
first deploy step by step (Neon project, migrations, Vercel project, Google
client, environment variables, and checks). In short:

- Create a Vercel project from this repository and set its **Root Directory**
  to `apps/web`. Vercel detects Next.js and the pnpm workspace and installs from
  the repository root.
- Pushes to `main` create production deployments; pull requests get preview
  deployments.
- Run `pnpm db:migrate` against the Neon database before deploying code that
  needs a schema change. For `0007_clear_company_profiles_for_facts`, follow
  the [Company profile cache cutover](docs/deploy.md#company-profile-cache-cutover).

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs
lint, typecheck, tests, and a build on every pull request and push to `main`.

## The daily check

[`apps/web/vercel.json`](apps/web/vercel.json) schedules nine daily cron jobs,
each doing one thing in its own 300-second run (times in UTC), so a slow or
stuck source cannot use up the other sources' time:

| Schedule | Route | Pacific standard time |
| --- | --- | --- |
| `0 8 * * *` | `GET /api/cron/fetch-jobs/tech-jobs-for-gov` | midnight to 1am |
| `0 8 * * *` | `GET /api/cron/fetch-jobs/civic-tech-field-guide` | midnight to 1am |
| `0 8 * * *` | `GET /api/cron/fetch-jobs/field-guide-friday` | midnight to 1am |
| `0 9 * * *` | `GET /api/cron/fetch-jobs/diversify-tech` | 1am to 2am |
| `0 9 * * *` | `GET /api/cron/fetch-jobs/tech-jobs-for-good` | 1am to 2am |
| `0 10 * * *` | `GET /api/cron/fetch-jobs/dscovery` | 2am to 3am |
| `0 10 * * *` | `GET /api/cron/fetch-jobs/diversify-tech-newsletter` | 2am to 3am |
| `0 11 * * *` | `GET /api/cron/tag-jobs` | around 3am |
| `0 14 * * *` | `GET /api/cron/tag-jobs` | around 6am |

Each fires some time within its hour, and during daylight saving time each
runs an hour later in Pacific time. The second tagging run picks up jobs the
first left untagged, for example after Gemini was overloaded. Untagged jobs
still show in the list.

Both routes check the `CRON_SECRET` bearer header. The fetch route,
`/api/cron/fetch-jobs/<source>`, calls `fetchAndSaveSource` for the source it
names and answers 404 for any other name. Every source's check
saves each listing in `job_listings`, by source and source job id, pointing at
its job in `jobs`, retaining listings that disappear from a board. Listings with
exactly the same apply link and title, from any source or reposted on one
board, are one job, which shows the text of the listing saved last; a listing
with no apply link is always a job of its own. A board's edit to a listing
updates its job in place, or moves the listing to the job it now matches.
Each save records which listing the job's text came from (`jobs.text_source` and
`jobs.text_source_job_id`), so company profiles cite the page that text is on.
When a listing leaves a shared job (for example after its title changes), the job left behind keeps showing the moved listing's text until a remaining listing is saved again, normally on that source's next successful daily fetch. A
fetch, mapping, or save failure ends that source's check
and records the error, while earlier saves remain; other sources are checked by
their own runs. Listing saves run one at a time across connections, so two
sources checked at the same time cannot create the same job twice. Each
source's check then writes one `source_runs` row with
success/failure, listings seen, new jobs (a listing that joins an existing job
is not new), and any error. A source that returns no
listings records a failure, since an empty result usually means its page
changed shape. If writing a
source's run row fails, that fetch answers HTTP 500. The local curl
commands above run these same functions. Other sources come in later slices.

- **Tech Jobs for Gov** (`tech-jobs-for-gov`): its WordPress API, all pages.
  Employer, location, and salary come from `meta._company_name`,
  `meta._job_location`, and `meta._job_salary` and are kept as supplied, or null
  when absent or empty; salary is not parsed or converted. Posted dates use the
  API's UTC timestamp. Deadlines are null because the API no longer publishes
  them. An apply link comes from `meta._application`, with HTML entities decoded,
  or is null when absent or empty.
- **Civic Tech Field Guide** (`civic-tech-field-guide`): the newest 100 items
  of its official jobs feed as JSON
  (`https://civictech.guide/api/v1/feed.json?kind=jobs&limit=100`), the same
  items as its RSS feed with each job's fields kept apart. The title is the
  role; employer, location, salary, and deadline are the board's text; the
  apply link is the item's link and the source link is the job's Field Guide
  page. The posted date is the day the job was added. The description holds the
  board's other text: organization summary, organization type, categories, and
  issues. The data is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  The feed allows 300 requests per minute; one check makes one request.
- **Field Guide Friday** (`field-guide-friday`): the Civic Tech Field Guide's
  weekly newsletter, from its public Mailchimp archive feed
  (`https://us19.campaign-archive.com/feed?u=cdb853c4847acff0d0a09460d&id=ca5a70438b`),
  which carries the 10 newest issues in full; one check makes one request and
  reads all 10 issues.
  Each job is a paragraph starting with 💼, as an issue's "Open Jobs" section
  lists them,
  for example `💼 Program Officer, AI Model Safety, OpenAI Foundation` over
  `$220,000 - $300,000 | Hybrid (San Francisco, CA) | Apply by 10-30-2026`.
  The linked title gives the title and apply link and the text after it the
  employer; the line below gives the salary, location, and deadline as the
  newsletter's text, each optional, and a single part besides the deadline is
  the location. A job listed again with the same apply link and title is one
  listing, from the oldest issue in the feed that lists it: the source link is
  that issue and the posted date is when it was sent, or null if its send date
  is unreadable. There is no description.
- **Diversify Tech** (`diversify-tech`): every job page its jobs sitemap
  (`https://jobs.diversifytech.com/sitemap-jobs.xml`) lists, one request a
  second as its `robots.txt` asks; nothing under the disallowed `/api/` is
  requested. Each job page embeds the board's record of the job as JSON
  (`var job_json`), which supplies the job data. Location and salary are written
  as the board shows them, for example `New York, NY, USA (Hybrid)`,
  `United States (Remote only)`, or `$228,800-308,800 (Monthly)`, with the
  amounts and timeframe as entered and no unit correction. Hybrid locations
  include the remote requirement after `Hybrid:` when supplied. Salary uses
  comma-separated amounts without trailing `.00`, `$` for USD or the currency
  code otherwise; a minimum alone ends in `+`, a maximum alone has no suffix,
  and neither amount gives null. The deadline is the
  employer's "Application Deadline" text, or null when it is empty; the
  board's own expiry, always 45 days after posting, is not kept. The apply link
  is the record's apply URL and the source link is the job page. Its terms of
  service allow a single copy for personal use.
- **Tech Jobs for Good** (`tech-jobs-for-good`): free listings only. It reads
  every page of the free job list (`https://techjobsforgood.com/jobs/`, 30 jobs
  a page, page count from the first page's page links), then each listed job's
  page (`/jobs/<id>/`), one request a second (its `robots.txt` sets no delay).
  The premium jobs, its sitemap, and its RSS feed are never requested. The job
  page's JobPosting data supplies the title, employer, description, and posted
  day; location and salary are the page's displayed text, for example
  `$105,000 - $120,000 Per Year`. The apply link is the employer page or email
  address the page's Apply button opens, even where the board first asks for a
  sign-in or email. The deadline is the page's displayed employer
  "Application deadline:" text, or null when absent or empty; the posting's
  `validThrough`, the board's own expiry, is ignored. About 90 free jobs take
  about two minutes of its fetch run.
- **DSCovery** (`dscovery`): jobs from Digital Services Coalition member
  firms' career pages, read from one request for its home page
  (`https://dscovery.fly.dev/`), whose "All Jobs" tables list every open job,
  one table per employer; its RSS feed, which carries only the 50 newest, is not
  requested. The source job id is the row's DSCovery job id. The title, apply
  link, and location are the row's text and link, with an `Unknown` location
  kept as null; the employer is the table's caption, and the description is the
  row's practice tag, for example `Practice: Engineering & Development`. The
  source link is the job's DSCovery page (`/jobs/<id>/`). The board shows no
  salary or deadline and dates a job only as how long ago it found it, such as
  `About 3 weeks ago`, so posted dates are null.
- **Diversify Tech newsletter** (`diversify-tech-newsletter`): the weekly
  issues of the last 14 days in its public RSS feed
  (`https://rss.beehiiv.com/feeds/C62C2GAygE.xml`, one request), so a week
  whose issue lists no outside jobs still has the week before's. Only the
  JOBS section's "From around the web" lines are kept; its "From our job board"
  lines are the Diversify Tech board's own jobs, which that source saves. Each
  line is `Title, Employer, Location`: the employer is the text up to the
  first comma and the location is the rest. The line's link, without its
  `utm_*` parameters, is the apply link and identifies the job, so a job
  repeated in a later issue is saved once, from the newest issue. The source
  link is the issue and the posted date is the issue's. Salary and deadline
  are null and the description is empty.

A completed run answers HTTP 200 with its part's result: `fetch` from a fetch
route, for its one source, and `tagging` from the tagging route. Top-level
`ok` is true only when that part succeeded, and `runId` identifies the run's
`source_runs` row. `error` appears only on a failed part:

```json
{"ok":true,"runId":4,"fetch":{"source":"tech-jobs-for-gov","ok":true,"seen":319,"new":0}}
{"ok":false,"runId":5,"fetch":{"source":"civic-tech-field-guide","ok":false,"seen":0,"new":0,"error":"Civic Tech Field Guide feed: HTTP 429"}}
{"ok":false,"runId":8,"tagging":{"ok":false,"tagged":0,"defaulted":0,"transient":27,"error":"Gemini: HTTP 503"}}
```

`tagging.defaulted` counts tagged jobs whose answer defaulted to unknown, and
`tagging.transient` counts jobs whose requests or tag saves failed after any
applicable retries, plus selected jobs left unsent when recovery from a 429 or
503 fails. Jobs deferred only by the time budget are excluded. Only a run that
throws (for example, the database is unreachable) answers HTTP 500.

### Job tags

The tagging route sends untagged jobs to Gemini
(`gemini-3.1-flash-lite`, free tier), one job per request, oldest posted first.
Each request sends the title, employer, and the first 4,000 characters of the
description and asks for 1-3 role tags, 1-3 sector tags, one seniority, and a
plain English sentence of 20 words or fewer. The accepted tags and summary
are stored on the job, with `tagged_at` set. Summary length is not enforced
when saving the answer. The fixed tag lists live
in [`packages/core/src/job-tags.ts`](packages/core/src/job-tags.ts); Gemini's
structured output schema enumerates them, and `unknown` is allowed in each.

Each job's tags are saved once. A completed answer can tag the job even when
unusable: off-list tags are dropped, a field with nothing valid left becomes
`unknown`, and an empty summary is stored as null. A failed request
(network error, timeout, or HTTP error such as 429 or 5xx), including a failure
while reading the response body, or a failed tag save leaves the job untagged
for the next run.
An HTTP 429 (rate limited) or 503 (overloaded) retries the same job up to
twice, waiting 30 then 60 seconds. A wait that would run past the run's time
budget is not started. If recovery ends in any request or tag-save failure,
tagging stops for the rest of the run: that job and every remaining selected
job stay untagged for the next run. Successful recovery continues the backlog and does
not count as a failure. Overlapping runs may send
duplicate requests, but saves only apply while `tagged_at` is null, so the
first save wins and completed tags cannot be overwritten.

The free tier allows 10 requests per minute and 500 per day (as of
2026-10-30), so requests are 6.5 seconds apart, at most 35 jobs are tagged per
run, and no request starts later than 260 seconds into tagging, so it ends
inside the 300-second limit. A backlog clears over several days. Each run writes
a `source_runs` row with source `gemini-tagging`: `seen` is jobs sent, plus
jobs left unsent after a 429 or 503 stop, `new` is
jobs tagged, `defaulted_to_unknown` is tagged jobs whose answer lacked a valid
role, sector, or seniority, and `error` is the final error for the first job
that failed after any applicable retries. A save
skipped because another run already tagged the job counts toward neither
`new` nor `defaulted_to_unknown`. Without
`GEMINI_API_KEY`, the row records that tagging was skipped.

### Progress logs

The daily check prints one line per step to the console, which Vercel keeps in
the project's **Logs** (and `pnpm dev` prints in the terminal). Each line starts
with `[daily-check]`, then an event name and `key=value` fields. Each fetch run
prints the `source-` lines for its source, and each tagging run prints the
`tagging-` lines. Examples from the separate runs:

```
[daily-check] source-start source=tech-jobs-for-gov
[daily-check] source-done source=tech-jobs-for-gov ok=true fetched=319 saved=319 new=2 duration_ms=1653
[daily-check] source-start source=civic-tech-field-guide
[daily-check] source-done source=civic-tech-field-guide ok=true fetched=100 saved=100 new=3 duration_ms=870
[daily-check] source-start source=diversify-tech
[daily-check] source-done source=diversify-tech ok=true fetched=16 saved=16 new=1 duration_ms=20851
[daily-check] source-start source=tech-jobs-for-good
[daily-check] source-done source=tech-jobs-for-good ok=true fetched=90 saved=90 new=4 duration_ms=115283
[daily-check] source-start source=dscovery
[daily-check] source-done source=dscovery ok=true fetched=279 saved=279 new=5 duration_ms=6120
[daily-check] tagging-start selected=31 cap=35
[daily-check] tagging-job n=1/31 job_id=<uuid> outcome=tagged attempts=1 duration_ms=1840
[daily-check] tagging-retry job_id=<uuid> attempt=2 status=503 wait_s=30
[daily-check] tagging-retry job_id=<uuid> attempt=3 status=503 wait_s=60
[daily-check] tagging-job n=2/31 job_id=<uuid> outcome=transient-error status=503 error="Gemini: HTTP 503" attempts=3 duration_ms=91340
[daily-check] tagging-stopped reason=overloaded status=503 untagged=29
[daily-check] tagging-done tagged=1 defaulted_to_unknown=0 transient_failures=30 duration_ms=101020
```

A job's `outcome` is `tagged`, `defaulted-to-unknown`, `transient-error`, or
`already-tagged` (an overlapping run saved it first). Each retry wait logs a
`tagging-retry` line, and `tagging-retry-skipped` notes a wait that would have
run past the time budget. `tagging-stopped` gives
`reason=rate-limited`, `overloaded`, or `time-budget`; `tagging-skipped
reason=missing-api-key` replaces the tagging lines when `GEMINI_API_KEY` is
unset. Logs never include secrets, API keys, request headers, or job
descriptions.

Vercel Hobby plan limits that each daily run must fit in, as documented on
2026-10-16 (cron limits checked again on 2026-11-03):

- **Cron frequency:** at most once per day per cron job; a more frequent
  expression fails the deployment. Up to 100 cron jobs per project, and
  several may call the same path on different schedules.
  ([Usage & Pricing for Cron Jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing);
  [Managing Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#reading-the-cron-schedule-header))
- **Timing:** precise only to the hour. `0 12 * * *` may run any time between
  12:00 and 12:59 UTC. ([same page](https://vercel.com/docs/cron-jobs/usage-and-pricing))
- **Maximum function duration:** 300 seconds (5 minutes), which is both the
  default and the maximum on Hobby, so a cron invocation gets at most 300 s.
  ([Vercel Functions Limits](https://vercel.com/docs/functions/limitations#max-duration);
  cron jobs share function limits per
  [Managing Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#cron-job-duration))
- **Delivery:** best effort. Vercel does not retry a failed invocation, can
  occasionally miss a run, and can occasionally deliver the same run twice, so
  the run must be idempotent and catch up on work since the last successful run.
  ([Managing Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#cron-job-delivery-and-idempotency))
- **Production only:** Vercel calls the production deployment URL with
  user agent `vercel-cron/1.0`. ([Cron Jobs](https://vercel.com/docs/cron-jobs#how-cron-jobs-work))
- **Monthly function allowance:** 4 active-CPU hours and 1,000,000 invocations;
  time spent waiting on I/O (for example, AI calls) does not count as active
  CPU. ([Vercel Hobby Plan](https://vercel.com/docs/plans/hobby))

**If one source or tagging outgrows its 300-second run:** Vercel's documented
approach is to split it into separate units or to combine the cron job with regular HTTP
requests to the app's own API
([Managing Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#cron-job-duration)).
So a run can chain to itself: before its time runs out, it makes an
authenticated HTTP request to its own route to continue where it stopped, and
each request gets a fresh 300-second limit.

## Company tab

The job detail sheet's Company tab shows an AI profile of the job's employer:
what they do, mission, size and funding, and recent news, followed by its
sources. Every sentence carries numbered citations linking to its sources; a
section the sources say nothing about says so instead of guessing. Under the
employer's name, a header line shows its type, latest employee count, and
founding year, and a link to its website, each when its Wikidata item states
it; these come straight from Wikidata, not through the AI.

**Sources.** Free, keyless sources only, gathered in
[`apps/web/src/lib/company-sources.ts`](apps/web/src/lib/company-sources.ts):

- The employer's own job listings saved here: select the five newest jobs with
  exactly that employer name whose recorded text listing still belongs to the
  job, then use up to three, skipping descriptions under 80 characters and
  repeated listing pages. Each cites the page of the listing its text came from.
  Text left behind by a departed listing is not used. Jobs saved before text
  provenance was recorded are not used as sources until the next daily check
  re-saves their listing; every daily check re-saves every listing still on its
  board.
- Its English Wikipedia article and the facts of the article's Wikidata item
  (type, founding year, headquarters, latest employee count, revenue in US
  dollars, official website), from
  [`apps/web/src/lib/wikimedia-sources.ts`](apps/web/src/lib/wikimedia-sources.ts).
  A page for another organization is never cited, so when unsure nothing from
  Wikimedia is. The article is the one the employer's exact name leads to
  (following redirects, but not to a section or a disambiguation page), or else
  the first of Wikipedia's top three search results titled with the name. It is
  cited only when its title, or the Wikidata item's English label or English
  aliases, is the employer's name (compared like the cache key below). Only a
  trailing employer acronym such as "(NED)", "(MBTA)", or "(MassDOT)" is ignored;
  other employer parentheticals such as "(Canada)" are preserved. A trailing
  qualifier such as "(organization)" is ignored on article and search-result
  titles, but parentheticals on Wikidata labels and aliases are preserved.
  Multilingual ("mul") labels may supply display names, never identity matches, and
  the item is an instance of a class within four subclass-of steps of Wikidata's
  "organization". That excludes same-named people, art forms, software, ships,
  and places: "State of Florida" leads to the article about the state, which is
  not cited.

The source step is one function type (`FindCompanySources`), so more sources
can be added without changing the prompt, cache, or display.

**Writing.** One Gemini request (`gemini-3.1-flash-lite`) gets the numbered
sources, today's date, and a news cutoff two years back, and answers in a JSON
schema where each sentence lists the source numbers that state it. The app keeps
only sentences citing at least one given source, drops unknown numbers, caps each
section, and renumbers the cited sources in reading order.

**When.** The first open of the Company tab for an employer generates its profile
(typically a few seconds) under a loading state; the Role tab stays usable. The
profile is saved in `company_profiles`, keyed by the normalized employer name
(case, accents, punctuation, `&` versus `and`, a leading "The", and trailing
legal suffixes such as Inc, LLC, or PBC are ignored), with the model and a
`generated_at` timestamp. Every later open, from any job with the same key, reads
it with no AI call. Profiles are never refreshed or expired yet; if two opens
generate at once, the first save wins. Migration `0006_clear_company_profiles`
deleted the profiles written before Wikipedia and Wikidata were sources.
Migration `0007_clear_company_profiles_for_facts` clears profiles saved before
the header facts were kept. After the
[cache cutover](docs/deploy.md#company-profile-cache-cutover), the next open for
each employer tries to generate a new profile.

A Gemini failure (an HTTP error such as 429 or 503, a timeout, or an unreadable
answer), or Wikipedia or Wikidata failing to answer (an HTTP or API error, or a
timeout), saves nothing and shows the reason with a **Try again** button; it
logs one `[company-profile] failed` line with the employer key and error, never
source text or secrets. When neither the listings nor Wikimedia have anything
citable, the tab says there is no company summary, asks Gemini nothing, and
saves nothing. With citable sources but no saved profile, a missing
`GEMINI_API_KEY` also saves nothing and shows an error with **Try again**.
Any Wikidata facts already fetched still appear in the header on a summary
error.
A job with no employer shows "No employer listed".

## Login

Only one person can sign in: the owner, with the Google account named in
`ALLOWED_EMAIL`.

- **Google only.** The sign-in page has one button. Email and password and
  every other method are off.
- **Allowlist.** When Google sends back any other account, or an address
  Google has not verified, the sign-in is refused before anything is written:
  no user, account, or session row is created, and the sign-in page explains
  why. The address is checked again on every request, so changing
  `ALLOWED_EMAIL` locks out an existing session at once.
- **Protected by default.** [`apps/web/src/proxy.ts`](apps/web/src/proxy.ts)
  runs before every route. Without an allowed session, pages redirect to
  `/sign-in` and API routes answer `401`. Only `/sign-in`, Better Auth's own
  routes under `/api/auth/`, and the cron routes `/api/cron/fetch-jobs/<source>` and
  `/api/cron/tag-jobs` (which check
  `CRON_SECRET` itself) are public. Pages also check the session themselves.
- **Per-user data.** The `users` table's `id` (a UUID) is what every per-user
  table will reference: stars, read marks, pipeline stages, notes, and
  reminders. Adding a second person later means allowing another address, not
  changing tables.

### Why Better Auth

The login uses [Better Auth](https://www.better-auth.com) (`better-auth` 1.7)
rather than [Auth.js](https://authjs.dev) v5:

- Auth.js v5 (`next-auth@5`) is still a beta release, and since
  [September 2025](https://www.better-auth.com/blog/authjs-joins-better-auth)
  the Auth.js project is maintained by the Better Auth team, who recommend
  Better Auth for new projects. Better Auth has stable releases, supports
  Next.js 16, and is actively maintained.
- It has a first-party Drizzle adapter, so its tables are ordinary Drizzle
  tables in [`packages/db/src/schema.ts`](packages/db/src/schema.ts) with
  migrations generated like any other.
- Its database hooks can refuse a sign-in before the user row is written,
  which is exactly the allowlist rule.

Sessions are **database sessions**, Better Auth's default: the cookie holds a
signed random token, and the session lives in the `sessions` table, so signing
out deletes it for real. A signed copy of the session is also cached in a
cookie for 5 minutes, so most requests skip the database. Sessions last 30
days and are renewed while in use.

civic-lantern was the intended template, but it has no end-user sign-in (its web
app reaches its API with a server-only key), so this login is new work. The web
stack still matches civic-lantern's (Next.js 16 App Router, React 19,
`eslint-config-next`, Vitest).
