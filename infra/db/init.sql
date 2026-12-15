-- Runs once on first database start (docker-entrypoint-initdb.d).
-- Creates the non-superuser application role so PostgreSQL row-level security applies to the API.
-- Change the password via APP_DB_PASSWORD in production (see docs/DEPLOYMENT.md).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
    CREATE ROLE clinic_app LOGIN PASSWORD 'clinic_app_dev' NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
CREATE DATABASE lm_clinic_test;
