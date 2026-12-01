CREATE TABLE "company_profiles" (
	"employer_key" text PRIMARY KEY NOT NULL,
	"employer_name" text NOT NULL,
	"profile" jsonb NOT NULL,
	"model" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "text_source" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "text_source_job_id" text;--> statement-breakpoint
-- Hand-written: a job with a single listing took its text from that listing, so existing
-- jobs can be cited before the next fetch records where their text came from.
UPDATE "jobs" SET "text_source" = "only"."source", "text_source_job_id" = "only"."source_job_id"
FROM (
	SELECT "job_id", min("source") AS "source", min("source_job_id") AS "source_job_id"
	FROM "job_listings" GROUP BY "job_id" HAVING count(*) = 1
) AS "only"
WHERE "jobs"."id" = "only"."job_id";
