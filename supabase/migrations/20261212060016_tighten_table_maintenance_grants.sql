-- Remove unnecessary MAINTAIN privileges
-- from existing application-facing tables.

REVOKE MAINTAIN
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated, service_role;