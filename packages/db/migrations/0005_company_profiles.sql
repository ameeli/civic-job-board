CREATE TABLE "company_profiles" (
	"employer_key" text PRIMARY KEY NOT NULL,
	"employer_name" text NOT NULL,
	"profile" jsonb NOT NULL,
	"model" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
