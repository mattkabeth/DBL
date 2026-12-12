-- Remove MAINTAIN from future public tables
-- created by postgres.

ALTER DEFAULT PRIVILEGES
FOR ROLE postgres
IN SCHEMA public
REVOKE MAINTAIN ON TABLES
FROM anon, authenticated, service_role;