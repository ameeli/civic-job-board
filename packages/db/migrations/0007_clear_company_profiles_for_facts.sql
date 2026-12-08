-- Drain older profile writers before clearing the cache. See "Company profile cache cutover" in docs/deploy.md.
DELETE FROM "company_profiles";
