-- =====================================================================
-- SpaceX Agent Hub - Full Project PostgreSQL 17 Database Schema & Seed
-- Exported from project PostgreSQL 17 + pgvector (zero PII / secrets)
-- Generated: 2026-12-25T12:04:18Z
-- Usage: psql -U postgres -v ON_ERROR_STOP=1 -f spacex-hub-database.sql
-- =====================================================================

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------
-- 1. Create roles and databases (idempotent)
-- ---------------------------------------------------------------------
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'identity', 'identity_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'identity')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'identity', 'identity')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'identity')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'org', 'org_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'org')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'org', 'org')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'org')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'catalog', 'catalog_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'catalog')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'catalog', 'catalog')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'catalog')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'class_schedule', 'class_schedule_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'class_schedule')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'class_schedule', 'class_schedule')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'class_schedule')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'crm', 'crm_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'crm', 'crm')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'crm')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'conversation', 'conversation_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'conversation')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'conversation', 'conversation')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'conversation')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'enrollment', 'enrollment_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'enrollment')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'enrollment', 'enrollment')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'enrollment')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'payment', 'payment_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'payment')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'payment', 'payment')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'payment')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'notification', 'notification_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'notification')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'notification', 'notification')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'notification')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'automation_bridge', 'automation_bridge_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'automation_bridge')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'automation_bridge', 'automation_bridge')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'automation_bridge')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'reporting', 'reporting_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'reporting')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'reporting', 'reporting')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'reporting')
\gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'n8n', 'n8n_dev')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'n8n')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I', 'n8n', 'n8n')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'n8n')
\gexec

-- =====================================================================
-- DATABASE: identity
-- =====================================================================
\connect identity
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: access_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_changes (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    branch_ids uuid[] NOT NULL,
    actor_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id uuid NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL,
    branch_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    active boolean DEFAULT true NOT NULL,
    failed_attempts integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT accounts_email_check CHECK ((email = lower(email))),
    CONSTRAINT accounts_role_check CHECK ((role = ANY (ARRAY['center_director'::text, 'branch_director'::text, 'admissions'::text, 'accountant'::text, 'teacher'::text, 'student'::text])))
);


--
-- Name: automation_delegations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.automation_delegations (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    session_id uuid NOT NULL,
    input jsonb NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '08:00:00'::interval) NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: channel_delegations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.channel_delegations (
    id uuid NOT NULL,
    source_id text NOT NULL,
    credential_version integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: checkout_otp_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkout_otp_challenges (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    email text NOT NULL,
    session_binding uuid NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamp with time zone DEFAULT (clock_timestamp() + '00:05:00'::interval) NOT NULL,
    failures integer DEFAULT 0 NOT NULL,
    consumed_at timestamp with time zone,
    delivery_ref uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT checkout_otp_challenges_code_hash_check CHECK ((code_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT checkout_otp_challenges_failures_check CHECK (((failures >= 0) AND (failures <= 5)))
);


--
-- Name: identity_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.identity_audit (
    id uuid NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    target_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: learner_identities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learner_identities (
    account_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    verified_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    enrollment_id uuid
);


--
-- Name: machine_principals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.machine_principals (
    id text NOT NULL,
    secret_hash text NOT NULL,
    grants jsonb NOT NULL,
    workflows text[] NOT NULL,
    credential_version integer DEFAULT 1 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: otp_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.otp_challenges (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    session_binding uuid NOT NULL,
    purpose text NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamp with time zone DEFAULT (clock_timestamp() + '00:05:00'::interval) NOT NULL,
    failures integer DEFAULT 0 NOT NULL,
    consumed_at timestamp with time zone,
    delivery_ref uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT otp_challenges_code_hash_check CHECK ((code_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT otp_challenges_failures_check CHECK (((failures >= 0) AND (failures <= 5))),
    CONSTRAINT otp_challenges_purpose_check CHECK ((purpose = 'STUDENT_LOGIN'::text))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: service_delegations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_delegations (
    id uuid NOT NULL,
    source_id text NOT NULL,
    credential_version integer NOT NULL,
    audience text NOT NULL,
    input jsonb NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    CONSTRAINT service_delegations_audience_check CHECK ((audience = ANY (ARRAY['enrollment'::text, 'payment'::text, 'class-schedule'::text, 'notification'::text])))
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    family_id uuid NOT NULL,
    refresh_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: access_changes access_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_changes
    ADD CONSTRAINT access_changes_pkey PRIMARY KEY (id);


--
-- Name: accounts accounts_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_email_key UNIQUE (email);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: automation_delegations automation_delegations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_delegations
    ADD CONSTRAINT automation_delegations_pkey PRIMARY KEY (id);


--
-- Name: channel_delegations channel_delegations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channel_delegations
    ADD CONSTRAINT channel_delegations_pkey PRIMARY KEY (id);


--
-- Name: checkout_otp_challenges checkout_otp_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_otp_challenges
    ADD CONSTRAINT checkout_otp_challenges_pkey PRIMARY KEY (id);


--
-- Name: identity_audit identity_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.identity_audit
    ADD CONSTRAINT identity_audit_pkey PRIMARY KEY (id);


--
-- Name: learner_identities learner_identities_enrollment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learner_identities
    ADD CONSTRAINT learner_identities_enrollment_id_key UNIQUE (enrollment_id);


--
-- Name: learner_identities learner_identities_learner_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learner_identities
    ADD CONSTRAINT learner_identities_learner_id_key UNIQUE (learner_id);


--
-- Name: learner_identities learner_identities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learner_identities
    ADD CONSTRAINT learner_identities_pkey PRIMARY KEY (account_id, learner_id);


--
-- Name: machine_principals machine_principals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.machine_principals
    ADD CONSTRAINT machine_principals_pkey PRIMARY KEY (id);


--
-- Name: otp_challenges otp_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_challenges
    ADD CONSTRAINT otp_challenges_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: service_delegations service_delegations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_delegations
    ADD CONSTRAINT service_delegations_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_refresh_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_refresh_hash_key UNIQUE (refresh_hash);


--
-- Name: checkout_otp_cleanup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_otp_cleanup ON public.checkout_otp_challenges USING btree (created_at);


--
-- Name: checkout_otp_email_rate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_otp_email_rate ON public.checkout_otp_challenges USING btree (email, created_at);


--
-- Name: otp_rate_limit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX otp_rate_limit ON public.otp_challenges USING btree (account_id, created_at);


--
-- Name: service_delegation_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX service_delegation_event ON public.service_delegations USING btree (source_id, ((input ->> 'eventId'::text)));


--
-- Name: sessions_account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_account ON public.sessions USING btree (account_id);


--
-- Name: access_changes access_changes_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_changes
    ADD CONSTRAINT access_changes_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: access_changes access_changes_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_changes
    ADD CONSTRAINT access_changes_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.accounts(id);


--
-- Name: automation_delegations automation_delegations_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_delegations
    ADD CONSTRAINT automation_delegations_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: automation_delegations automation_delegations_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_delegations
    ADD CONSTRAINT automation_delegations_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions(id);


--
-- Name: channel_delegations channel_delegations_source_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.channel_delegations
    ADD CONSTRAINT channel_delegations_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.machine_principals(id);


--
-- Name: learner_identities learner_identities_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learner_identities
    ADD CONSTRAINT learner_identities_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: learner_identities learner_identities_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learner_identities
    ADD CONSTRAINT learner_identities_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.accounts(id);


--
-- Name: otp_challenges otp_challenges_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.otp_challenges
    ADD CONSTRAINT otp_challenges_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: service_delegations service_delegations_source_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_delegations
    ADD CONSTRAINT service_delegations_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.machine_principals(id);


--
-- Name: sessions sessions_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: identity.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002_machine') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003_channel') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0004_service') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0005_learner') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0006_self_registration') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: org
-- =====================================================================
\connect org
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: access_sync; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_sync (
    id uuid NOT NULL,
    employee_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    role text NOT NULL,
    branch_ids uuid[] NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT access_sync_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'applied'::text, 'rejected'::text])))
);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT branches_kind_check CHECK ((kind = ANY (ARRAY['center'::text, 'branch'::text])))
);


--
-- Name: departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departments (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    department_id uuid,
    name text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    teacher_profile text,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: org_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.org_audit (
    id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    target_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: access_sync access_sync_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_sync
    ADD CONSTRAINT access_sync_pkey PRIMARY KEY (id);


--
-- Name: branches branches_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_code_key UNIQUE (code);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: departments departments_branch_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_branch_id_name_key UNIQUE (branch_id, name);


--
-- Name: departments departments_id_branch_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_id_branch_id_key UNIQUE (id, branch_id);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);


--
-- Name: employees employees_account_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_account_id_key UNIQUE (account_id);


--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);


--
-- Name: org_audit org_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.org_audit
    ADD CONSTRAINT org_audit_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: one_center; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX one_center ON public.branches USING btree (kind) WHERE (kind = 'center'::text);


--
-- Name: one_pending_access; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX one_pending_access ON public.access_sync USING btree (employee_id) WHERE (status = 'pending'::text);


--
-- Name: access_sync access_sync_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_sync
    ADD CONSTRAINT access_sync_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: departments departments_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: employees employees_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: employees employees_department_id_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_department_id_branch_id_fkey FOREIGN KEY (department_id, branch_id) REFERENCES public.departments(id, branch_id);


--
-- PostgreSQL database dump complete
--



-- Non-PII reference seed: org.branches
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: branches; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.branches (id, code, name, kind, active) VALUES ('10000000-0000-4000-8000-000000000001', 'HCM', 'Trung tâm TP.HCM', 'center', true) ON CONFLICT DO NOTHING;
INSERT INTO public.branches (id, code, name, kind, active) VALUES ('10000000-0000-4000-8000-000000000002', 'Q1', 'Quận 1', 'branch', true) ON CONFLICT DO NOTHING;
INSERT INTO public.branches (id, code, name, kind, active) VALUES ('10000000-0000-4000-8000-000000000003', 'TD', 'Thủ Đức', 'branch', true) ON CONFLICT DO NOTHING;
INSERT INTO public.branches (id, code, name, kind, active) VALUES ('10000000-0000-4000-8000-000000000004', 'TB', 'Tân Bình', 'branch', true) ON CONFLICT DO NOTHING;
INSERT INTO public.branches (id, code, name, kind, active) VALUES ('10000000-0000-4000-8000-000000000005', 'BT', 'Bình Thạnh', 'branch', true) ON CONFLICT DO NOTHING;
INSERT INTO public.branches (id, code, name, kind, active) VALUES ('10000000-0000-4000-8000-000000000006', 'Q7', 'Quận 7', 'branch', true) ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: org.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: catalog
-- =====================================================================
\connect catalog
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: drizzle; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA drizzle;


--
-- Name: vector; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;


--
-- Name: EXTENSION vector; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION vector IS 'vector data type and ivfflat and hnsw access methods';


--
-- Name: enforce_paid_package_price(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_paid_package_price() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.price_vnd > 0 THEN
        NEW.price_vnd := 2000;
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: immutable_offer_history(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_offer_history() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Policy history is append only'; END $$;


--
-- Name: offer_snapshot(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.offer_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 INSERT INTO public.offer_history VALUES(TG_TABLE_NAME,NEW.id,NEW.policy_version,NEW.effective_at,to_jsonb(NEW)); RETURN NEW;
END $$;


--
-- Name: offer_version(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.offer_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF TG_OP='UPDATE' THEN NEW.policy_version := OLD.policy_version+1; NEW.effective_at := clock_timestamp(); END IF;
 RETURN NEW;
END $$;


--
-- Name: study_outline(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.study_outline(cid uuid, modules jsonb) RETURNS jsonb
    LANGUAGE sql
    AS $$
  SELECT jsonb_build_object('prerequisites', learning->'prerequisites', 'requires',learning->'requires',
    'skills',learning->'skills','modules',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',m->'id',
      'lessons',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l->'id','skills',l->'skills') ORDER BY j)
        FROM jsonb_array_elements(m->'lessons') WITH ORDINALITY ls(l,j)), '[]'::jsonb)) ORDER BY i)
      FROM jsonb_array_elements(modules) WITH ORDINALITY ms(m,i)), '[]'::jsonb))
  FROM courses WHERE id=cid
$$;


--
-- Name: study_publish(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.study_publish() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.published_version IS NOT NULL THEN
    INSERT INTO study_curricula(course_id,version,outline)
      VALUES(NEW.course_id,NEW.published_version,study_outline(NEW.course_id,NEW.published_modules))
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: __drizzle_migrations; Type: TABLE; Schema: drizzle; Owner: -
--

CREATE TABLE drizzle.__drizzle_migrations (
    id integer NOT NULL,
    hash text NOT NULL,
    created_at bigint
);


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE; Schema: drizzle; Owner: -
--

CREATE SEQUENCE drizzle.__drizzle_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: drizzle; Owner: -
--

ALTER SEQUENCE drizzle.__drizzle_migrations_id_seq OWNED BY drizzle.__drizzle_migrations.id;


--
-- Name: catalog_offer_embeddings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.catalog_offer_embeddings (
    course_id uuid NOT NULL,
    content_hash text NOT NULL,
    model text NOT NULL,
    embedding public.vector(1024) NOT NULL
);


--
-- Name: course_curricula; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_curricula (
    course_id uuid NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    modules jsonb DEFAULT '[]'::jsonb NOT NULL,
    published_version integer,
    published_modules jsonb DEFAULT '[]'::jsonb NOT NULL
);


--
-- Name: course_favorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_favorites (
    account_id uuid NOT NULL,
    course_id uuid NOT NULL,
    active boolean NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    dataset text DEFAULT 'live'::text NOT NULL
);


--
-- Name: course_learning_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_learning_progress (
    course_id uuid NOT NULL,
    account_id uuid NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    progress jsonb DEFAULT '{"lessons": {}}'::jsonb NOT NULL,
    last_change jsonb
);


--
-- Name: course_packages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_packages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    session_count integer NOT NULL,
    price_vnd bigint NOT NULL,
    status character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    policy_version integer DEFAULT 1 NOT NULL,
    effective_at timestamp with time zone DEFAULT now() NOT NULL,
    policy_text text DEFAULT ''::text NOT NULL,
    self_study boolean DEFAULT false NOT NULL,
    CONSTRAINT course_packages_price_vnd_check CHECK ((price_vnd >= 0)),
    CONSTRAINT course_packages_session_count_check CHECK ((session_count > 0)),
    CONSTRAINT course_packages_status_check CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'active'::character varying, 'closed'::character varying])::text[])))
);


--
-- Name: course_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.course_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    account_id uuid NOT NULL,
    reviewer_name character varying(120) NOT NULL,
    rating integer NOT NULL,
    comment text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT course_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- Name: courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.courses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(200) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    goal character varying(500) NOT NULL,
    level character varying(20) NOT NULL,
    delivery_modes text[] NOT NULL,
    branch_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    price_vnd bigint NOT NULL,
    status character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    policy_version integer DEFAULT 1 NOT NULL,
    effective_at timestamp with time zone DEFAULT now() NOT NULL,
    policy_text text DEFAULT ''::text NOT NULL,
    field character varying(80) DEFAULT ''::character varying NOT NULL,
    learning jsonb,
    CONSTRAINT courses_delivery_modes_check CHECK (((cardinality(delivery_modes) >= 1) AND (delivery_modes <@ ARRAY['onsite'::text, 'online'::text]))),
    CONSTRAINT courses_level_check CHECK (((level)::text = ANY ((ARRAY['beginner'::character varying, 'intermediate'::character varying, 'advanced'::character varying])::text[]))),
    CONSTRAINT courses_price_vnd_check CHECK ((price_vnd >= 0)),
    CONSTRAINT courses_status_check CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'active'::character varying, 'closed'::character varying])::text[])))
);


--
-- Name: favorite_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.favorite_events (
    seq bigint NOT NULL,
    account_id uuid NOT NULL,
    course_id uuid NOT NULL,
    active boolean NOT NULL,
    occurred_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    dataset text DEFAULT 'live'::text NOT NULL
);


--
-- Name: favorite_events_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.favorite_events ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.favorite_events_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: interest_started; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.interest_started (
    id boolean DEFAULT true NOT NULL,
    started_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT interest_started_id_check CHECK (id)
);


--
-- Name: interest_views; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.interest_views (
    id uuid NOT NULL,
    course_id uuid NOT NULL,
    package_id uuid NOT NULL,
    account_id uuid,
    visitor_id uuid,
    session_id uuid,
    source text NOT NULL,
    availability text NOT NULL,
    occurred_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    dataset text NOT NULL,
    CONSTRAINT interest_views_check CHECK (((visitor_id IS NULL) = (session_id IS NULL))),
    CONSTRAINT interest_views_dataset_check CHECK ((dataset = ANY (ARRAY['live'::text, 'synthetic'::text])))
);


--
-- Name: offer_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.offer_history (
    entity text NOT NULL,
    entity_id uuid NOT NULL,
    version integer NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    snapshot jsonb NOT NULL
);


--
-- Name: study_account_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_account_links (
    account_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL
);


--
-- Name: study_curricula; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_curricula (
    course_id uuid NOT NULL,
    version integer NOT NULL,
    published_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    outline jsonb NOT NULL
);


--
-- Name: study_days; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_days (
    account_id uuid NOT NULL,
    day date NOT NULL,
    result jsonb NOT NULL
);


--
-- Name: study_erased_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_erased_accounts (
    account_id uuid NOT NULL,
    erased_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: study_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_events (
    seq bigint NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    schema_version integer DEFAULT 1 NOT NULL,
    source text DEFAULT 'server'::text NOT NULL,
    occurred_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    received_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    day date DEFAULT ((clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date NOT NULL,
    course_id uuid,
    lesson_id text,
    plan_version integer,
    session_id uuid,
    payload jsonb NOT NULL
);


--
-- Name: study_events_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.study_events ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.study_events_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: study_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_plans (
    account_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version integer NOT NULL,
    settings jsonb NOT NULL,
    grants jsonb NOT NULL,
    paused boolean DEFAULT false NOT NULL,
    targets jsonb NOT NULL,
    next_day date NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    dataset text DEFAULT 'live'::text NOT NULL,
    CONSTRAINT study_plans_dataset_check CHECK ((dataset = ANY (ARRAY['live'::text, 'synthetic'::text])))
);


--
-- Name: study_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    course_id uuid NOT NULL,
    lesson_id text NOT NULL,
    after_day date NOT NULL,
    suggestion_id uuid NOT NULL,
    completed boolean DEFAULT false NOT NULL
);


--
-- Name: study_suggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_suggestions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    period text NOT NULL,
    plan_version integer NOT NULL,
    source text NOT NULL,
    suggestion jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    decided_at timestamp with time zone,
    applied_version integer,
    outcome jsonb
);


--
-- Name: __drizzle_migrations id; Type: DEFAULT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations ALTER COLUMN id SET DEFAULT nextval('drizzle.__drizzle_migrations_id_seq'::regclass);


--
-- Name: __drizzle_migrations __drizzle_migrations_pkey; Type: CONSTRAINT; Schema: drizzle; Owner: -
--

ALTER TABLE ONLY drizzle.__drizzle_migrations
    ADD CONSTRAINT __drizzle_migrations_pkey PRIMARY KEY (id);


--
-- Name: catalog_offer_embeddings catalog_offer_embeddings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_offer_embeddings
    ADD CONSTRAINT catalog_offer_embeddings_pkey PRIMARY KEY (course_id);


--
-- Name: course_curricula course_curricula_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_curricula
    ADD CONSTRAINT course_curricula_pkey PRIMARY KEY (course_id);


--
-- Name: course_favorites course_favorites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_favorites
    ADD CONSTRAINT course_favorites_pkey PRIMARY KEY (account_id, course_id);


--
-- Name: course_learning_progress course_learning_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_learning_progress
    ADD CONSTRAINT course_learning_progress_pkey PRIMARY KEY (course_id, account_id);


--
-- Name: course_packages course_packages_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_packages
    ADD CONSTRAINT course_packages_code_unique UNIQUE (code);


--
-- Name: course_packages course_packages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_packages
    ADD CONSTRAINT course_packages_pkey PRIMARY KEY (id);


--
-- Name: course_reviews course_reviews_course_id_account_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_course_id_account_id_key UNIQUE (course_id, account_id);


--
-- Name: course_reviews course_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_pkey PRIMARY KEY (id);


--
-- Name: courses courses_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_code_unique UNIQUE (code);


--
-- Name: courses courses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_pkey PRIMARY KEY (id);


--
-- Name: favorite_events favorite_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.favorite_events
    ADD CONSTRAINT favorite_events_pkey PRIMARY KEY (seq);


--
-- Name: interest_started interest_started_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.interest_started
    ADD CONSTRAINT interest_started_pkey PRIMARY KEY (id);


--
-- Name: interest_views interest_views_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.interest_views
    ADD CONSTRAINT interest_views_pkey PRIMARY KEY (id);


--
-- Name: offer_history offer_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.offer_history
    ADD CONSTRAINT offer_history_pkey PRIMARY KEY (entity, entity_id, version);


--
-- Name: study_account_links study_account_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_account_links
    ADD CONSTRAINT study_account_links_pkey PRIMARY KEY (account_id, learner_id, branch_id);


--
-- Name: study_curricula study_curricula_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_curricula
    ADD CONSTRAINT study_curricula_pkey PRIMARY KEY (course_id, version);


--
-- Name: study_days study_days_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_days
    ADD CONSTRAINT study_days_pkey PRIMARY KEY (account_id, day);


--
-- Name: study_erased_accounts study_erased_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_erased_accounts
    ADD CONSTRAINT study_erased_accounts_pkey PRIMARY KEY (account_id);


--
-- Name: study_events study_events_account_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_events
    ADD CONSTRAINT study_events_account_id_id_key UNIQUE (account_id, id);


--
-- Name: study_events study_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_events
    ADD CONSTRAINT study_events_pkey PRIMARY KEY (seq);


--
-- Name: study_plans study_plans_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plans
    ADD CONSTRAINT study_plans_id_key UNIQUE (id);


--
-- Name: study_plans study_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plans
    ADD CONSTRAINT study_plans_pkey PRIMARY KEY (account_id);


--
-- Name: study_reviews study_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_reviews
    ADD CONSTRAINT study_reviews_pkey PRIMARY KEY (id);


--
-- Name: study_reviews study_reviews_suggestion_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_reviews
    ADD CONSTRAINT study_reviews_suggestion_id_key UNIQUE (suggestion_id);


--
-- Name: study_suggestions study_suggestions_account_id_period_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_suggestions
    ADD CONSTRAINT study_suggestions_account_id_period_key UNIQUE (account_id, period);


--
-- Name: study_suggestions study_suggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_suggestions
    ADD CONSTRAINT study_suggestions_pkey PRIMARY KEY (id);


--
-- Name: course_reviews_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_reviews_course_idx ON public.course_reviews USING btree (course_id, updated_at DESC);


--
-- Name: favorite_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX favorite_history ON public.favorite_events USING btree (course_id, occurred_at);


--
-- Name: interest_account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX interest_account ON public.interest_views USING btree (account_id) WHERE (account_id IS NOT NULL);


--
-- Name: interest_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX interest_period ON public.interest_views USING btree (occurred_at, course_id);


--
-- Name: study_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX study_history ON public.study_events USING btree (account_id, kind, seq DESC);


--
-- Name: study_one_reminder; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX study_one_reminder ON public.study_events USING btree (account_id, day) WHERE (kind = 'reminder'::text);


--
-- Name: study_reporting_activity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX study_reporting_activity ON public.study_events USING btree (course_id, received_at) WHERE (kind = 'activity'::text);


--
-- Name: study_reporting_days; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX study_reporting_days ON public.study_days USING btree (day);


--
-- Name: study_rollover; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX study_rollover ON public.study_plans USING btree (next_day);


--
-- Name: study_sessions; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX study_sessions ON public.study_events USING btree (account_id, day) WHERE (kind = 'activity'::text);


--
-- Name: courses course_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER course_snapshot AFTER INSERT OR UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.offer_snapshot();


--
-- Name: courses course_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER course_version BEFORE UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.offer_version();


--
-- Name: offer_history immutable_offer_history; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER immutable_offer_history BEFORE DELETE OR UPDATE ON public.offer_history FOR EACH ROW EXECUTE FUNCTION public.immutable_offer_history();


--
-- Name: course_packages package_paid_price; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER package_paid_price BEFORE INSERT OR UPDATE ON public.course_packages FOR EACH ROW EXECUTE FUNCTION public.enforce_paid_package_price();


--
-- Name: course_packages package_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER package_snapshot AFTER INSERT OR UPDATE ON public.course_packages FOR EACH ROW EXECUTE FUNCTION public.offer_snapshot();


--
-- Name: course_packages package_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER package_version BEFORE UPDATE ON public.course_packages FOR EACH ROW EXECUTE FUNCTION public.offer_version();


--
-- Name: course_curricula study_publication; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER study_publication AFTER INSERT OR UPDATE OF published_version ON public.course_curricula FOR EACH ROW EXECUTE FUNCTION public.study_publish();


--
-- Name: catalog_offer_embeddings catalog_offer_embeddings_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.catalog_offer_embeddings
    ADD CONSTRAINT catalog_offer_embeddings_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: course_curricula course_curricula_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_curricula
    ADD CONSTRAINT course_curricula_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id);


--
-- Name: course_learning_progress course_learning_progress_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_learning_progress
    ADD CONSTRAINT course_learning_progress_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id);


--
-- Name: course_packages course_packages_course_id_courses_id_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_packages
    ADD CONSTRAINT course_packages_course_id_courses_id_fk FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;


--
-- Name: course_reviews course_reviews_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: study_days study_days_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_days
    ADD CONSTRAINT study_days_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.study_plans(account_id) ON DELETE CASCADE;


--
-- Name: study_reviews study_reviews_suggestion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_reviews
    ADD CONSTRAINT study_reviews_suggestion_id_fkey FOREIGN KEY (suggestion_id) REFERENCES public.study_suggestions(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



-- Non-PII reference seed: catalog.courses & catalog.course_packages
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: courses; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('8a7be6fd-6b8b-4af3-8d2a-6d3ca3552477', 'OFFICE-BASIC', 'Tin học văn phòng cơ bản', 'Word, Excel, PowerPoint', 'Sử dụng Office trong công việc', 'beginner', '{onsite,online}', '{}', 1500000, 'draft', '2026-12-07 09:52:23.788301+00', '2026-12-07 09:52:23.788301+00', 2, '2026-12-16 05:14:45.525837+00', '', 'Tin học văn phòng', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('c4f20188-11e7-4383-b681-2a375b7292a1', 'GRAPHIC-DESIGN', 'Thiết kế đồ hoạ với Canva & Photoshop', 'Canva, Photoshop cơ bản, thiết kế banner', 'Tự thiết kế ấn phẩm truyền thông', 'beginner', '{onsite}', '{}', 2000000, 'active', '2026-12-07 09:52:23.905097+00', '2026-12-07 09:52:23.905097+00', 2, '2026-12-16 05:14:45.52623+00', '', 'Thiết kế', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('a9d7b5aa-fb3d-4429-820e-5251d99647f5', 'DATA-ANALYSIS', 'Phân tích dữ liệu với Excel nâng cao', 'Pivot, Power Query, Dashboard', 'Xử lý và trực quan hóa dữ liệu', 'intermediate', '{onsite,online}', '{}', 3000000, 'active', '2026-12-07 09:52:23.947243+00', '2026-12-07 09:52:23.947243+00', 2, '2026-12-16 05:14:45.526249+00', '', 'Dữ liệu', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('7ae0b826-e632-4111-9579-d733b7943500', 'Excel-COURSE-1331', 'Excel cơ bản', '', 'abcd', 'beginner', '{online,onsite}', '{}', 1000, 'active', '2026-12-20 14:19:53.410095+00', '2026-12-22 06:30:55.575+00', 9, '2026-12-22 06:30:55.577264+00', 'Excel-COURSE-1331', 'Tin học văn phòng', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('a8713452-b2e3-469f-ae91-3c42ab5dfa58', 'OER-CODE-CS50X', 'Nhập môn khoa học máy tính', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Học tư duy thuật toán và những bước đầu với C, Python, SQL và web.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:17.701+00', 4, '2026-12-19 18:31:26.305135+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Lập trình', '{"skills": ["Tư duy thuật toán"], "tracks": [{"name": "Computer Science", "order": 1}], "aliases": ["it", "khoa học máy tính", "lập trình", "cs50", "cs50x", "computer science basics", "nhập môn máy tính"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('08b24f90-d1b2-4ae8-8ff5-c9a5716f3a0e', 'OER-CODE-ALGORITHMS-ADV', 'Thiết kế và phân tích thuật toán', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Phân tích độ phức tạp và thiết kế thuật toán cho bài toán nâng cao.', 'advanced', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:21.618+00', 4, '2026-12-19 18:31:26.328226+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Lập trình', '{"skills": ["Phân tích độ phức tạp", "Thiết kế thuật toán"], "tracks": [{"name": "Computer Science", "order": 3}], "aliases": ["it", "khoa học máy tính", "lập trình", "thuật toán nâng cao", "algorithm design"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('82948bfa-a54f-426f-8a10-0248ac5649fc', 'WEB-FULLSTACK', 'Lập trình Web Fullstack', 'HTML, CSS, JS, React, Node.js', 'Xây dựng ứng dụng web hoàn chỉnh', 'advanced', '{online}', '{}', 5000000, 'draft', '2026-12-07 09:52:24.019959+00', '2026-12-07 09:52:24.019959+00', 2, '2026-12-16 05:14:45.52626+00', '', 'Lập trình', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('a961d61b-553d-45f1-ad3a-d4dbf6723e90', 'DEMO-PYTHON', 'Python cơ bản', 'Biến, vòng lặp, hàm và đọc dữ liệu từ tệp CSV.', 'Viết chương trình Python để tự động hóa một công việc đơn giản.', 'beginner', '{online,onsite}', '{}', 1800000, 'active', '2026-12-07 09:52:24.085043+00', '2026-12-07 09:52:24.085043+00', 2, '2026-12-16 05:14:45.526449+00', 'DEMO · Khóa học mẫu dùng trong danh mục thử nghiệm.', 'Lập trình', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('10af4d89-2ab6-49a5-bb0b-50aeeb67ce24', 'DEMO-SQL', 'SQL thực hành', 'Truy vấn PostgreSQL, nối bảng và tổng hợp từ dữ liệu mẫu.', 'Tự truy vấn và kiểm tra số liệu cho một báo cáo nghiệp vụ.', 'beginner', '{online}', '{}', 2100000, 'active', '2026-12-07 09:52:24.085043+00', '2026-12-07 09:52:24.085043+00', 2, '2026-12-16 05:14:45.526534+00', 'DEMO · Khóa học mẫu dùng trong danh mục thử nghiệm.', 'Dữ liệu', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('534dbc09-82ca-459a-8e4a-40ca0b437031', 'DEMO-POWER-BI', 'Phân tích dữ liệu với Power BI', 'Power Query, mô hình dữ liệu, DAX và báo cáo tương tác.', 'Tạo báo cáo Power BI có bộ lọc và các chỉ số từ bộ dữ liệu mẫu.', 'intermediate', '{onsite,online}', '{}', 2800000, 'active', '2026-12-07 09:52:24.085043+00', '2026-12-07 09:52:24.085043+00', 2, '2026-12-16 05:14:45.526574+00', 'DEMO · Khóa học mẫu dùng trong danh mục thử nghiệm.', 'Dữ liệu', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('9a39b6bb-77c1-4472-a7a2-ed2d525cca1a', 'DEMO-FIGMA', 'UI/UX với Figma', 'Luồng người dùng, wireframe, thành phần Figma và prototype.', 'Thiết kế và kiểm thử prototype cho một luồng trên điện thoại.', 'beginner', '{onsite}', '{}', 2400000, 'active', '2026-12-07 09:52:24.085043+00', '2026-12-07 09:52:24.085043+00', 2, '2026-12-16 05:14:45.526612+00', 'DEMO · Khóa học mẫu dùng trong danh mục thử nghiệm.', 'Thiết kế', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('ea0ca9ec-b880-421e-9dd2-bf6438d04f4e', 'QA-COURSE-1330', 'QA Course 1330', '', 'QA goal', 'beginner', '{online}', '{}', 150000, 'draft', '2026-12-15 21:00:34.66788+00', '2026-12-15 21:01:24.92+00', 3, '2026-12-16 05:14:45.529441+00', '', '', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('a0f1a0e5-557c-4985-a0a9-e8e3d8b97559', 'QA-NEG-20261215', 'QA Neg 20261215', 'QA', 'QA goal', 'beginner', '{online}', '{}', 999999999999, 'draft', '2026-12-15 21:17:43.822831+00', '2026-12-15 21:17:43.822831+00', 2, '2026-12-16 05:14:45.529469+00', '', '', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('37b1245f-0a03-4f84-9926-988412f24e0c', 'OER-CODE-CS50P', 'Lập trình Python', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Viết chương trình Python với hàm, kiểm thử, tệp dữ liệu và lớp.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:18.263+00', 4, '2026-12-19 18:31:26.310599+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Lập trình', '{"skills": ["Python"], "tracks": [{"name": "AI Engineer", "order": 1}, {"name": "Data Science", "order": 1}, {"name": "Web Developer", "order": 1}], "aliases": ["ai", "trí tuệ nhân tạo", "machine learning", "khoa học dữ liệu", "web", "lập trình web", "web dev", "py", "pyhton", "phyton", "python cơ bản", "lập trình bằng python", "cs50p", "python programming", "lập trình với python"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('a1990245-94a7-48c4-a7ec-48b46836b6e0', 'OER-DATA-CS50SQL', 'Cơ sở dữ liệu với SQL', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Thiết kế bảng, truy vấn và tối ưu cơ sở dữ liệu quan hệ.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:18.66+00', 4, '2026-12-19 18:31:26.313069+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Dữ liệu', '{"skills": ["SQL"], "tracks": [{"name": "Data Analyst", "order": 1}, {"name": "Web Developer", "order": 2}], "aliases": ["da", "phân tích dữ liệu", "data analysis", "web", "lập trình web", "web dev", "database", "sql cơ bản", "cơ sở dữ liệu", "truy vấn dữ liệu", "thiết kế bảng", "cơ sở dữ liệu quan hệ"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('e0c2932a-b64b-4a9f-a534-195649ec37ae', 'OER-CODE-CS50WEB', 'Lập trình web với Python và JavaScript', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Xây dựng ứng dụng web với Django, JavaScript, SQL và kiểm thử.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:19.067+00', 4, '2026-12-19 18:31:26.315555+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Lập trình', '{"skills": ["Django", "JavaScript"], "tracks": [{"name": "Web Developer", "order": 3}], "aliases": ["web", "lập trình web", "web dev", "web development", "làm website", "xây dựng trang mạng", "trang mạng", "thiết kế ứng dụng web", "js"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('6d9ee68f-653b-4ced-bfdf-d8a6fd2a63c7', 'OER-DATA-CS50AI', 'Nhập môn AI với Python', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Ứng dụng tìm kiếm, xác suất, tối ưu và học máy với Python.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:19.402+00', 4, '2026-12-19 18:31:26.319818+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Dữ liệu', '{"skills": ["Tìm kiếm", "Học máy"], "tracks": [{"name": "AI Engineer", "order": 3}], "aliases": ["ai", "trí tuệ nhân tạo", "machine learning", "artificial intelligence", "ai với python", "cs50ai", "máy học"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('214c0b4d-5a03-4b6d-8787-64390da7eccb', 'OER-DATA-CS50R', 'Lập trình và phân tích dữ liệu với R', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Xử lý, biến đổi và trực quan hóa dữ liệu bằng R.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:19.886+00', 4, '2026-12-19 18:31:26.321557+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Dữ liệu', '{"skills": ["R", "Trực quan hóa dữ liệu"], "tracks": [{"name": "Data Analyst", "order": 2}], "aliases": ["da", "phân tích dữ liệu", "data analysis", "data visualization", "r programming", "xử lý dữ liệu", "phân tích số liệu"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('8cb2eb17-14c2-46cc-9cfe-a99083e2c486', 'OER-CODE-CS50CYBER', 'Nhập môn an ninh mạng', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Hiểu cách bảo vệ tài khoản, dữ liệu và hệ thống.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:20.272+00', 4, '2026-12-19 18:31:26.322718+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Lập trình', '{"skills": ["Bảo vệ tài khoản", "Bảo vệ dữ liệu"], "tracks": [{"name": "An ninh mạng", "order": 1}], "aliases": ["cybersecurity", "bảo mật", "cyber security", "an toàn thông tin", "bảo mật tài khoản", "an toàn mạng"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('48d304bd-643e-4db5-b4fa-9202ab62242c', 'OER-BIZ-CS50BUSINESS', 'Khoa học máy tính cho người làm kinh doanh', 'Video và tài liệu tiếng Anh từ Harvard CS50.', 'Nắm các khái niệm công nghệ để trao đổi và ra quyết định trong doanh nghiệp.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:20.676+00', 4, '2026-12-19 18:31:26.324184+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Kinh doanh', '{"skills": ["Ra quyết định trong doanh nghiệp"], "tracks": [{"name": "Kinh doanh và công nghệ", "order": 1}], "aliases": ["kinh doanh", "công nghệ cho kinh doanh", "công nghệ trong doanh nghiệp"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('792e070b-f073-4a7f-855a-90a030e95452', 'OER-DATA-COMPUTATIONAL', 'Tư duy tính toán và khoa học dữ liệu', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Mô hình hóa dữ liệu và giải quyết bài toán thực tế với Python.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:21.018+00', 4, '2026-12-19 18:31:26.325666+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Dữ liệu', '{"skills": ["Mô hình hóa dữ liệu", "Tư duy tính toán"], "tracks": [{"name": "Data Science", "order": 3}], "aliases": ["khoa học dữ liệu", "computational thinking", "mô hình dữ liệu với python"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('53a314d4-83a7-4f5b-8877-1c8d466edf0e', 'OER-CODE-ALGORITHMS', 'Nhập môn thuật toán', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Vận dụng cấu trúc dữ liệu, sắp xếp, đồ thị và quy hoạch động.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:21.314+00', 4, '2026-12-19 18:31:26.327033+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Lập trình', '{"skills": ["Cấu trúc dữ liệu", "Sắp xếp", "Đồ thị", "Quy hoạch động"], "tracks": [{"name": "Computer Science", "order": 2}], "aliases": ["it", "khoa học máy tính", "lập trình", "algorithms", "dsa", "thuật toán cơ bản"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('6721dca9-4d23-44dc-8fc5-6d09c42705db', 'OER-DATA-DEEP-LEARNING', 'Học sâu', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Tìm hiểu kiến trúc mạng nơ-ron, huấn luyện và ứng dụng học sâu.', 'advanced', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.043+00', 4, '2026-12-19 18:31:26.329115+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Dữ liệu', '{"skills": ["Mạng nơ-ron", "Huấn luyện mạng nơ-ron"], "tracks": [{"name": "AI Engineer", "order": 4}], "aliases": ["ai", "trí tuệ nhân tạo", "machine learning", "deep learning", "neural networks", "mạng nơ ron", "mạng neuron"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('4db4cec0-afd3-4c2e-b41f-c817ea3300d1', 'OER-MATH-LINEAR-ALGEBRA', 'Đại số tuyến tính', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Làm việc với ma trận, không gian vector, trị riêng và phân rã ma trận.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.351+00', 4, '2026-12-19 18:31:26.330077+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Toán', '{"skills": ["Ma trận", "Không gian vector", "Trị riêng", "Phân rã ma trận"], "tracks": [{"name": "AI Engineer", "order": 2}, {"name": "Toán cho AI", "order": 1}], "aliases": ["ai", "trí tuệ nhân tạo", "machine learning", "toán", "math", "linear algebra", "đại số ma trận", "vector"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('962ae590-fae7-4c5f-8012-bea3edaecf52', 'OER-MATH-CALCULUS', 'Giải tích một biến', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Vận dụng đạo hàm, tích phân và chuỗi số.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.668+00', 4, '2026-12-19 18:31:26.331006+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Toán', '{"skills": ["Đạo hàm", "Tích phân", "Chuỗi số"], "tracks": [{"name": "Toán cho AI", "order": 2}], "aliases": ["toán", "math", "calculus", "giải tích", "vi tích phân"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('531bce83-5bb1-49f2-8a7f-7e7c5d0ac3c7', 'OER-MATH-PROBABILITY', 'Xác suất ứng dụng', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Mô hình hóa biến ngẫu nhiên và suy luận từ dữ liệu có bất định.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.924+00', 4, '2026-12-19 18:31:26.331926+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Toán', '{"skills": ["Biến ngẫu nhiên", "Suy luận xác suất"], "tracks": [{"name": "Data Science", "order": 2}, {"name": "Toán cho AI", "order": 3}], "aliases": ["khoa học dữ liệu", "toán", "math", "probability", "xác suất"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('68763f6b-7ea4-4a4a-8990-f46cc3cd204c', 'OER-DATA-STATISTICS', 'Thống kê ứng dụng', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Ước lượng, kiểm định giả thuyết và xây dựng mô hình hồi quy.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:23.232+00', 4, '2026-12-19 18:31:26.332893+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Dữ liệu', '{"skills": ["Ước lượng", "Kiểm định giả thuyết", "Hồi quy"], "tracks": [{"name": "Data Analyst", "order": 3}], "aliases": ["da", "phân tích dữ liệu", "data analysis", "statistics", "thống kê", "regression", "mô hình hồi quy", "dự đoán bằng dữ liệu", "kỹ thuật dự đoán bằng dữ liệu"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('6c22298b-d432-4873-b41b-db9034f06dd6', 'OER-BIZ-MICROECONOMICS', 'Kinh tế vi mô', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Phân tích cung cầu, hành vi người tiêu dùng và cấu trúc thị trường.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:23.484+00', 4, '2026-12-19 18:31:26.333917+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Kinh doanh', '{"skills": ["Phân tích cung cầu", "Hành vi người tiêu dùng"], "tracks": [{"name": "Kinh doanh và công nghệ", "order": 2}], "aliases": ["kinh doanh", "microeconomics", "kinh tế học vi mô", "cung cầu"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('03af1fb8-dd34-4724-b87f-ae2832945bae', 'OER-BIZ-FINANCE', 'Lý thuyết tài chính', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Phân tích dòng tiền, định giá và quản lý rủi ro đầu tư.', 'advanced', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:23.735+00', 4, '2026-12-19 18:31:26.334764+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Kinh doanh', '{"skills": ["Phân tích dòng tiền", "Định giá", "Quản lý rủi ro đầu tư"], "tracks": [{"name": "Kinh doanh và công nghệ", "order": 3}], "aliases": ["kinh doanh", "finance", "tài chính", "dòng tiền", "tài chính doanh nghiệp"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('f84db1f4-883e-4d1c-ac65-528592fb4c2f', 'OER-BIZ-STARTUP', 'Khởi nghiệp thực hành', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Xác định khách hàng, chọn mô hình kinh doanh và lập dự báo tài chính.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:24.02+00', 4, '2026-12-19 18:31:26.335664+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Kinh doanh', '{"skills": ["Mô hình kinh doanh", "Dự báo tài chính"], "tracks": [{"name": "Kinh doanh và công nghệ", "order": 4}], "aliases": ["kinh doanh", "startup", "khởi nghiệp", "start up"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('ef30c238-8812-4c07-a450-a0954475537f', 'OER-BIZ-VENTURES', 'Xây dựng doanh nghiệp mới', 'Video và tài liệu tiếng Anh từ MIT OpenCourseWare.', 'Phát triển ý tưởng, phân khúc khách hàng và lập kế hoạch kinh doanh.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:24.352+00', 4, '2026-12-19 18:31:26.336556+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', 'Kinh doanh', '{"skills": ["Phân khúc khách hàng", "Lập kế hoạch kinh doanh"], "tracks": [{"name": "Kinh doanh và công nghệ", "order": 5}], "aliases": ["kinh doanh", "business plan", "kế hoạch kinh doanh", "mở doanh nghiệp"], "language": "Tiếng Anh"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('64e85cf7-42c4-426f-b448-c1b858744746', 'OER-CODE-REST', 'Thiết kế REST API cho ứng dụng quản lý công việc', 'Người đã hiểu JSON và muốn thiết kế giao tiếp giữa ứng dụng web với máy chủ. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Thiết kế tài nguyên, chọn phương thức HTTP, mô tả lỗi và kiểm tra hợp đồng API cho danh sách công việc.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["REST API", "HTTP", "JSON"], "tracks": [{"name": "Backend", "order": 3}, {"name": "Backend Java", "order": 2}, {"name": "Fullstack", "order": 4}], "aliases": ["rest", "restful", "restful api", "api", "api design", "thiết kế api", "viết api", "xây dựng api", "http api", "lập trình api"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('ad9874c6-bda0-47ad-93f1-a288abda3582', 'OER-CODE-NODE', 'Node.js thực hành với máy chủ HTTP', 'Người biết hàm và mảng JavaScript, có thể chạy Node.js trên máy cá nhân. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Viết máy chủ Node.js đọc dữ liệu JSON, xử lý bất đồng bộ, trả kết quả theo đường dẫn và chạy kiểm thử tự động.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["Node.js", "Bất đồng bộ", "HTTP server"], "tracks": [{"name": "Backend", "order": 2}, {"name": "Fullstack", "order": 3}], "aliases": ["node", "nodejs", "node js", "node.js", "backend javascript", "lập trình node", "máy chủ javascript"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('8cfefa53-a7f6-4272-b89c-981690efbe41', 'OER-CODE-SPRING', 'Java Spring Boot cho dịch vụ quản lý sách', 'Người biết Java cơ bản, có JDK phù hợp với dự án và biết dùng Maven. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Xây dịch vụ Java bằng Spring Boot, ánh xạ yêu cầu, kiểm tra dữ liệu, lưu bằng JPA và kiểm thử tầng web.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["Spring Boot", "Java", "Spring MVC", "JPA"], "tracks": [{"name": "Backend Java", "order": 1}], "aliases": ["spring", "java", "springboot", "spring boot", "java spring", "java spring boot", "backend java", "spring mvc", "lập trình java"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('54f179b7-4fb2-484a-9c68-3c29e97c4999', 'OER-CODE-HTML', 'HTML từ cấu trúc trang đến biểu mẫu', 'Người mới học làm website, cần trình duyệt và trình soạn thảo văn bản. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Dựng trang giới thiệu câu lạc bộ bằng HTML có cấu trúc rõ ràng, liên kết nội bộ và biểu mẫu sử dụng được bằng bàn phím.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["HTML", "HTML ngữ nghĩa", "Biểu mẫu"], "tracks": [{"name": "Frontend", "order": 1}], "aliases": ["html", "html5", "cấu trúc trang web", "biểu mẫu html", "làm trang web"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('4aa9c97b-aec1-4e64-a68f-63ba34d8cc1f', 'OER-CODE-CSS', 'CSS thực hành bố cục responsive', 'Người có thể viết một trang HTML đơn giản và muốn tự tạo bố cục. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Dùng CSS, Flexbox, Grid và media query để bố trí danh sách khóa học thích ứng với điện thoại và máy tính.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["CSS", "Flexbox", "CSS Grid", "Responsive"], "tracks": [{"name": "Frontend", "order": 2}], "aliases": ["css", "css3", "flexbox", "css grid", "responsive", "bố cục web", "giao diện responsive"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('6c759fd2-c11f-45d1-b474-d1d3493c9664', 'OER-CODE-JS', 'JavaScript cơ bản qua ứng dụng danh sách việc', 'Người biết HTML cơ bản và muốn thêm hành vi cho giao diện hoặc học JavaScript trước khi lập trình máy chủ. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Dùng biến, mảng, hàm và sự kiện JavaScript để xây danh sách công việc có lọc trạng thái trên trình duyệt.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["JavaScript", "DOM", "Xử lý sự kiện"], "tracks": [{"name": "Frontend", "order": 3}, {"name": "Backend", "order": 1}, {"name": "Fullstack", "order": 1}], "aliases": ["js", "javascript", "java script", "javascript căn bản", "lập trình js", "dom", "es6"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('0726fe33-625c-487b-bfc8-93ee5f56ef77', 'OER-CODE-REACT', 'React thực hành xây giao diện tìm kiếm', 'Người đã biết hàm, đối tượng và các phương thức xử lý mảng JavaScript. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Tách giao diện thành component React, truyền props và đồng bộ trạng thái cho bộ lọc danh sách sản phẩm.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Lập trình', '{"skills": ["React", "JSX", "Props", "State"], "tracks": [{"name": "Frontend", "order": 4}, {"name": "Fullstack", "order": 2}], "aliases": ["react", "reactjs", "react.js", "react js", "component react", "hooks", "useState"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('d83e2f02-0e43-46ab-bfe8-200400140709', 'OER-CODE-LINUX', 'Linux cơ bản cho người vận hành ứng dụng', 'Người mới dùng terminal trên Linux hoặc WSL. Mọi bài tập chạy trong thư mục cá nhân riêng. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Di chuyển giữa các thư mục Linux, đọc tệp nhật ký giả lập, lọc dòng và tạo báo cáo bằng Bash.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'DevOps', '{"skills": ["Linux", "Bash", "Xử lý văn bản"], "tracks": [{"name": "DevOps", "order": 1}], "aliases": ["linux", "ubuntu", "bash", "shell", "terminal", "dòng lệnh", "linux cơ bản", "quản trị linux", "dev ops", "vận hành ứng dụng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('487e5244-4218-44cb-9742-dda1e10512b7', 'OER-CODE-DOCKER', 'Docker thực hành đóng gói ứng dụng web', 'Người biết dùng terminal, đã có Docker và một trang HTML mẫu trên máy. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Tạo image từ Dockerfile, chạy container trên máy cá nhân, quản lý volume và mô tả dịch vụ bằng Docker Compose.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'DevOps', '{"skills": ["Docker", "Dockerfile", "Docker Compose"], "tracks": [{"name": "Backend", "order": 4}, {"name": "Backend Java", "order": 3}, {"name": "DevOps", "order": 2}], "aliases": ["docker", "dockerfile", "container", "docker compose", "đóng gói ứng dụng", "container hóa", "dev ops", "vận hành ứng dụng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('9041d890-2416-4dad-b451-8efe062090d0', 'OER-CODE-CICD', 'CI/CD với GitHub Actions', 'Người đã dùng Git, biết lệnh chạy kiểm thử của dự án. Có thể làm bài bằng tệp YAML và dữ liệu giả, không cần triển khai thật. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Thiết kế workflow GitHub Actions để chạy kiểm thử, lưu kết quả build và kiểm soát bước phát hành thử.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'DevOps', '{"skills": ["CI/CD", "GitHub Actions", "Workflow YAML"], "tracks": [{"name": "DevOps", "order": 3}], "aliases": ["ci/cd", "ci cd", "cicd", "github actions", "pipeline", "tích hợp liên tục", "triển khai liên tục", "tự động triển khai", "dev ops", "vận hành ứng dụng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('dd24d838-c176-4869-80fa-92cd9456ce82', 'OER-CODE-CLOUD', 'Cloud cơ bản với tình huống trên Azure', 'Người muốn tìm hiểu điện toán đám mây mà chưa cần mở tài khoản trả phí hoặc thuê máy chủ. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'So sánh IaaS, PaaS, SaaS và lập phương án tài nguyên, khả năng mở rộng, dự toán giả lập cho một ứng dụng nhỏ.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'DevOps', '{"skills": ["Cloud", "Azure", "IaaS", "PaaS", "SaaS"], "tracks": [{"name": "DevOps", "order": 4}], "aliases": ["cloud", "điện toán đám mây", "cloud computing", "azure", "microsoft azure", "dịch vụ đám mây", "hạ tầng cloud", "dev ops", "vận hành ứng dụng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('041c61a2-8934-48b9-b4ca-9cead500eddc', 'OER-DATA-EXCEL', 'Excel thực hành báo cáo đơn hàng', 'Người mới dùng Excel hoặc cần tự làm báo cáo bán hàng. Cần Excel có chức năng bảng và PivotTable. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Tổ chức bảng đơn hàng trong Excel, tính doanh thu bằng công thức, tổng hợp với SUMIF và kiểm tra PivotTable.', 'beginner', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Dữ liệu', '{"skills": ["Excel", "SUMIF", "PivotTable"], "tracks": [{"name": "Báo cáo dữ liệu", "order": 1}], "aliases": ["excel", "microsoft excel", "bảng tính", "hàm excel", "excel cơ bản", "pivot table", "pivottable", "sumif", "tin học văn phòng", "báo cáo bán hàng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('ca275579-806e-4072-9c23-931308201a60', 'OER-DATA-POWERBI', 'Power BI từ bảng thô đến báo cáo tương tác', 'Người đã quen dữ liệu dạng bảng và có Power BI Desktop trên Windows. Bài thực hành lưu cục bộ. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Làm sạch bảng bán hàng với Power Query, viết thước đo DAX và dựng báo cáo Power BI có bộ lọc kiểm chứng được.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Dữ liệu', '{"skills": ["Power BI", "Power Query", "DAX", "Trực quan hóa"], "tracks": [{"name": "Báo cáo dữ liệu", "order": 2}], "aliases": ["power bi", "powerbi", "microsoft power bi", "pbi", "power query", "dax", "báo cáo tương tác", "dashboard power bi", "báo cáo bán hàng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, code, name, description, goal, level, delivery_modes, branch_ids, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, field, learning) VALUES ('e6f730ec-888c-4cce-9fdc-a7ced3597bdf', 'OER-DATA-PANDAS', 'Phân tích dữ liệu bằng pandas trong Python', 'Người đã biết Python cơ bản và có môi trường Python cài pandas. Khóa tự học gồm 5 bài thực hành tiếng Việt với tiêu chí tự kiểm tra và liên kết đọc thêm bằng tiếng Anh. Tài liệu tham khảo gốc được truy cập miễn phí.', 'Đọc CSV vào DataFrame, chọn dòng, tạo cột, tổng hợp và ghép bảng bằng pandas để kiểm tra báo cáo bán hàng.', 'intermediate', '{online}', '{}', 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', 'Dữ liệu', '{"skills": ["pandas", "DataFrame", "groupby", "Ghép bảng"], "tracks": [{"name": "Báo cáo dữ liệu", "order": 3}], "aliases": ["pandas", "python pandas", "pandas python", "dataframe", "thư viện pandas", "phân tích dữ liệu bằng python", "phân tích csv", "báo cáo bán hàng"], "language": "Tiếng Việt"}') ON CONFLICT DO NOTHING;


--
-- Data for Name: course_packages; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c97126e4-95e9-4fa7-8f33-9f8292affcf2', 'a8713452-b2e3-469f-ae91-3c42ab5dfa58', 'OER-CODE-CS50X-ONLINE', 'Gói tự học online', 11, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:17.745+00', 3, '2026-12-15 06:12:17.748338+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('d8f9b360-408b-4f4a-a835-9347f376f6b4', '37b1245f-0a03-4f84-9926-988412f24e0c', 'OER-CODE-CS50P-ONLINE', 'Gói tự học online', 10, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:18.295+00', 3, '2026-12-15 06:12:18.297836+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('25798fba-9511-4408-ad82-3c19669a1f27', 'a1990245-94a7-48c4-a7ec-48b46836b6e0', 'OER-DATA-CS50SQL-ONLINE', 'Gói tự học online', 7, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:18.698+00', 3, '2026-12-15 06:12:18.700897+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c36d9cd9-7343-439f-9734-461f8fe9b520', 'e0c2932a-b64b-4a9f-a534-195649ec37ae', 'OER-CODE-CS50WEB-ONLINE', 'Gói tự học online', 9, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:19.095+00', 3, '2026-12-15 06:12:19.097305+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('525b86c0-1f12-498c-ad76-3be398f35e2d', '6d9ee68f-653b-4ced-bfdf-d8a6fd2a63c7', 'OER-DATA-CS50AI-ONLINE', 'Gói tự học online', 7, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:19.431+00', 3, '2026-12-15 06:12:19.434073+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c982bc11-8f05-4c95-8052-f9184291ad9a', '214c0b4d-5a03-4b6d-8787-64390da7eccb', 'OER-DATA-CS50R-ONLINE', 'Gói tự học online', 7, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:19.91+00', 3, '2026-12-15 06:12:19.912256+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('74bf1444-b512-4700-952c-0236303d4200', '8a7be6fd-6b8b-4af3-8d2a-6d3ca3552477', 'OFFICE-12', 'Gói 12 buổi', 12, 2000, 'draft', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223204+00', 3, '2026-12-15 05:58:21.223212+00', '', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('ffbec95e-0026-41b1-91ea-9a607bcf5df0', 'c4f20188-11e7-4383-b681-2a375b7292a1', 'GRAPHIC-8', 'Gói 8 buổi', 8, 2000, 'closed', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223217+00', 4, '2026-12-15 05:58:21.223222+00', '', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('bc30f07a-e04e-4cf8-8b98-128ab8d29ed5', 'a9d7b5aa-fb3d-4429-820e-5251d99647f5', 'DATA-16', 'Gói 16 buổi chuyên sâu', 16, 2000, 'closed', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223234+00', 4, '2026-12-15 05:58:21.223239+00', '', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c3b82998-3a06-48c7-812c-8894f356fdc2', '10af4d89-2ab6-49a5-bb0b-50aeeb67ce24', 'DEMO-SQL-10', 'Gói 10 buổi', 10, 2000, 'closed', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223249+00', 4, '2026-12-15 05:58:21.223254+00', 'DEMO · Học phí áp dụng cho toàn bộ số buổi của gói.', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c360ed0b-b90e-4785-9f6f-826106bf89ed', '534dbc09-82ca-459a-8e4a-40ca0b437031', 'DEMO-POWER-BI-12', 'Gói 12 buổi', 12, 2000, 'closed', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223263+00', 4, '2026-12-15 05:58:21.223268+00', 'DEMO · Học phí áp dụng cho toàn bộ số buổi của gói.', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('ee677f25-07ae-40f8-b972-aae8f499c23b', '9a39b6bb-77c1-4472-a7a2-ed2d525cca1a', 'DEMO-FIGMA-10', 'Gói 10 buổi', 10, 2000, 'closed', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223278+00', 4, '2026-12-15 05:58:21.223283+00', 'DEMO · Học phí áp dụng cho toàn bộ số buổi của gói.', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('520d6c91-3687-4df5-b4e0-a71cdb3c1512', 'a961d61b-553d-45f1-ad3a-d4dbf6723e90', 'DEMO-PYTHON-8', 'Gói 8 buổi', 8, 2000, 'closed', '2026-12-07 09:52:24.173153+00', '2026-12-15 05:58:21.223293+00', 6, '2026-12-15 05:58:21.223307+00', 'DEMO · Học phí áp dụng cho toàn bộ số buổi của gói.', false) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('0d0919e4-9e0d-4d84-963f-991edf582def', '8cb2eb17-14c2-46cc-9cfe-a99083e2c486', 'OER-CODE-CS50CYBER-ONLINE', 'Gói tự học online', 5, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:20.321+00', 3, '2026-12-15 06:12:20.326891+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('da51c41b-86a1-4f86-8c10-60124ceceefa', '48d304bd-643e-4db5-b4fa-9202ab62242c', 'OER-BIZ-CS50BUSINESS-ONLINE', 'Gói tự học online', 9, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:20.701+00', 3, '2026-12-15 06:12:20.703934+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('f43ef69e-c4d7-427c-beb5-f5d09b678eb6', '792e070b-f073-4a7f-855a-90a030e95452', 'OER-DATA-COMPUTATIONAL-ONLINE', 'Gói tự học online', 15, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:21.047+00', 3, '2026-12-15 06:12:21.049414+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('6a9756c1-dbc8-470f-bb4d-4f2050a012d1', '53a314d4-83a7-4f5b-8877-1c8d466edf0e', 'OER-CODE-ALGORITHMS-ONLINE', 'Gói tự học online', 32, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:21.34+00', 3, '2026-12-15 06:12:21.342201+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('e28fdb23-9ac9-47ca-8d66-d9ccfd1a2989', '08b24f90-d1b2-4ae8-8ff5-c9a5716f3a0e', 'OER-CODE-ALGORITHMS-ADV-ONLINE', 'Gói tự học online', 34, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:21.651+00', 3, '2026-12-15 06:12:21.653043+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('4deb6f2b-fa2d-4444-996a-1cfc20f6957b', '6721dca9-4d23-44dc-8fc5-6d09c42705db', 'OER-DATA-DEEP-LEARNING-ONLINE', 'Gói tự học online', 24, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.077+00', 3, '2026-12-15 06:12:22.079977+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('50267b11-8e0c-45aa-90e5-ac263639e5e0', '4db4cec0-afd3-4c2e-b41f-c817ea3300d1', 'OER-MATH-LINEAR-ALGEBRA-ONLINE', 'Gói tự học online', 78, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.385+00', 3, '2026-12-15 06:12:22.387114+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('52924f82-1448-4148-b71b-660116ae69c5', '962ae590-fae7-4c5f-8012-bea3edaecf52', 'OER-MATH-CALCULUS-ONLINE', 'Gói tự học online', 120, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.693+00', 3, '2026-12-15 06:12:22.694878+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('4ded3337-271e-4136-937d-50760bdd7d37', '531bce83-5bb1-49f2-8a7f-7e7c5d0ac3c7', 'OER-MATH-PROBABILITY-ONLINE', 'Gói tự học online', 76, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:22.95+00', 3, '2026-12-15 06:12:22.952085+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('b73e15f4-eab6-4f7e-b1db-bf1abd6a4c74', '68763f6b-7ea4-4a4a-8990-f46cc3cd204c', 'OER-DATA-STATISTICS-ONLINE', 'Gói tự học online', 22, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:23.255+00', 3, '2026-12-15 06:12:23.257518+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('9b0ed0e4-f5c8-47a8-b188-6aa85de34ad5', '6c22298b-d432-4873-b41b-db9034f06dd6', 'OER-BIZ-MICROECONOMICS-ONLINE', 'Gói tự học online', 26, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:23.508+00', 3, '2026-12-15 06:12:23.509856+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('eb2df43f-27d4-4de6-90ae-9c7cb4f16138', '03af1fb8-dd34-4724-b87f-ae2832945bae', 'OER-BIZ-FINANCE-ONLINE', 'Gói tự học online', 20, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:23.765+00', 3, '2026-12-15 06:12:23.767093+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c6fe8714-cc81-46ec-b25e-295bf90e7628', 'f84db1f4-883e-4d1c-ac65-528592fb4c2f', 'OER-BIZ-STARTUP-ONLINE', 'Gói tự học online', 12, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:24.045+00', 3, '2026-12-15 06:12:24.047151+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('b3fc2dca-64d1-4ecb-a7d1-9bb694bfbcb6', 'ef30c238-8812-4c07-a450-a0954475537f', 'OER-BIZ-VENTURES-ONLINE', 'Gói tự học online', 12, 2000, 'active', '2026-12-07 09:52:30.035555+00', '2026-12-15 06:12:24.382+00', 3, '2026-12-15 06:12:24.385072+00', 'Gói tự học online trong phạm vi đồ án. Học viên xác minh email để mở học liệu sau khi thanh toán.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('4ab1ed07-31c6-46c6-bdb6-71ba0600ae0f', '64e85cf7-42c4-426f-b448-c1b858744746', 'OER-CODE-REST-ONLINE', 'Tự học · REST API', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('14c346bd-2d07-4692-98cd-5be0691b033c', 'ad9874c6-bda0-47ad-93f1-a288abda3582', 'OER-CODE-NODE-ONLINE', 'Tự học · Node.js', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('ad10ee70-5196-45f3-a499-cc7ab1d51015', '8cfefa53-a7f6-4272-b89c-981690efbe41', 'OER-CODE-SPRING-ONLINE', 'Tự học · Spring Boot', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('ff04131f-9d28-49f2-b3de-6c5ffba968b8', '54f179b7-4fb2-484a-9c68-3c29e97c4999', 'OER-CODE-HTML-ONLINE', 'Tự học · HTML', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('8e118428-ab63-4312-a085-b7c206365c75', '4aa9c97b-aec1-4e64-a68f-63ba34d8cc1f', 'OER-CODE-CSS-ONLINE', 'Tự học · CSS', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('260dde29-11ca-4800-b6d2-77ff046cf309', '6c759fd2-c11f-45d1-b474-d1d3493c9664', 'OER-CODE-JS-ONLINE', 'Tự học · JavaScript', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('c44fee10-47ce-4f19-9f6c-9034f61b95d9', '0726fe33-625c-487b-bfc8-93ee5f56ef77', 'OER-CODE-REACT-ONLINE', 'Tự học · React', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('0468f159-8347-496e-b31f-3ba8253d17bb', 'd83e2f02-0e43-46ab-bfe8-200400140709', 'OER-CODE-LINUX-ONLINE', 'Tự học · Linux', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('4707b260-1c1e-40c5-80e8-e5e5315d7b05', '487e5244-4218-44cb-9742-dda1e10512b7', 'OER-CODE-DOCKER-ONLINE', 'Tự học · Docker', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('9661962c-f293-4bdc-bd25-86d18bfef37e', '9041d890-2416-4dad-b451-8efe062090d0', 'OER-CODE-CICD-ONLINE', 'Tự học · CI/CD', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('8645c41b-213f-4c79-87a5-b2c5f24deef3', 'dd24d838-c176-4869-80fa-92cd9456ce82', 'OER-CODE-CLOUD-ONLINE', 'Tự học · Cloud', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('4d1cab15-b7b0-43af-b153-3b06aa282afb', '041c61a2-8934-48b9-b4ca-9cead500eddc', 'OER-DATA-EXCEL-ONLINE', 'Tự học · Excel', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('420dfb9d-a931-44f3-956b-8cb664235874', 'ca275579-806e-4072-9c23-931308201a60', 'OER-DATA-POWERBI-ONLINE', 'Tự học · Power BI', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;
INSERT INTO public.course_packages (id, course_id, code, name, session_count, price_vnd, status, created_at, updated_at, policy_version, effective_at, policy_text, self_study) VALUES ('f9c77f18-26e7-4c7e-ad36-003ce9df8889', 'e6f730ec-888c-4cce-9fdc-a7ced3597bdf', 'OER-DATA-PANDAS-ONLINE', 'Tự học · pandas', 5, 2000, 'active', '2026-12-20 18:29:24.314482+00', '2026-12-20 18:29:24.314482+00', 1, '2026-12-20 18:29:24.314482+00', 'Phí gói tự học áp dụng cho bài thực hành tiếng Việt. Tài liệu tham khảo bên ngoài được liên kết miễn phí. Xác minh email sau khi thanh toán để mở bài.', true) ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- Non-PII Drizzle migrations tracking
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: __drizzle_migrations; Type: TABLE DATA; Schema: drizzle; Owner: -
--

INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (1, '70ead963faab62a9a45310d757487c837b4015b7ac8e4254e97efc0a771e8c97', 1792334619118) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (2, '0931d77663bd9a84cd3f008c97f67b677cf062a0951d7d481dc9744029df04da', 1793610000000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (3, '857b4c6ec58758695c1e78927ea8bf652ad01159d81bceb0925ac60eb6c35fbc', 1793700000000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (4, '88e3685e13ea9d123a50dd7c8b9025ae1a0799b4defadbb90ab9b68de8204331', 1795824000000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (5, '58028b2ca243d2b3cc16523e56e819ccd809bca40e0a6e88c3d96bd03b1e1826', 1797312000000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (6, 'bff0d8a33634106932851a42e637dd7442fef8b3a8562173d20176aaa959ea58', 1797312000001) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (7, 'c5321926765487a3c286e3d4b67c6a86e3e56cb463691de16010b10e9cb574cb', 1797312000002) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (8, '500ad7e81e15fadea15c7c9a38b7f54f5c199e8ae84576268dd020e749b047cf', 1797379200000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (9, '19094e93b51a5e13ccc9d3b51f721862158aed1a672f67378affcee338202d4a', 1797379200001) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (10, 'd72ed41ba7301396ea780f496a4e82fcc3a1d056068b4baa26fd9ecde380dcbb', 1797520400000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (11, 'e0144f2e5faec59f7e9fbd70314dd0993388f6af470ddefe18e4d53a9ddcdf88', 1797900000000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (12, '2d50b6d20ac0311f2cfcb001952fe66676626e5b595c2763a4db59768182b36a', 1797986400000) ON CONFLICT DO NOTHING;
INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (13, '6424e482e5e989c9de33b02823d28d70538bb3cf66dc6bd6a097549307e37720', 1798072800000) ON CONFLICT DO NOTHING;


--
-- Name: __drizzle_migrations_id_seq; Type: SEQUENCE SET; Schema: drizzle; Owner: -
--

SELECT pg_catalog.setval('drizzle.__drizzle_migrations_id_seq', 13, true);


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: class_schedule
-- =====================================================================
\connect class_schedule
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: immutable_class_audit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_class_audit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Audit is append only'; END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: class_adjustment_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_adjustment_operations (
    operation_key text NOT NULL,
    adjustment_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: class_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_audit (
    id uuid NOT NULL,
    actor_id text NOT NULL,
    action text NOT NULL,
    target_id uuid NOT NULL,
    correlation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: class_cancellation_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_cancellation_requests (
    id uuid NOT NULL,
    class_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_session_id uuid NOT NULL,
    context_id uuid NOT NULL,
    event_id uuid NOT NULL,
    payload jsonb NOT NULL,
    approver_id uuid,
    approver_session_id uuid,
    expires_at timestamp with time zone DEFAULT (clock_timestamp() + '00:05:00'::interval) NOT NULL,
    revoked_at timestamp with time zone,
    consumed_at timestamp with time zone,
    result jsonb,
    job_id uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: class_change_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_change_decisions (
    id uuid NOT NULL,
    change_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    reason text NOT NULL,
    version integer NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: class_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_changes (
    id uuid NOT NULL,
    class_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_session_id uuid NOT NULL,
    operation_key uuid NOT NULL,
    kind text NOT NULL,
    payload jsonb NOT NULL,
    class_version integer NOT NULL,
    impact jsonb NOT NULL,
    status text DEFAULT 'REQUESTED'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    policy_version text NOT NULL,
    approver_id uuid,
    approver_session_id uuid,
    approver_role text,
    decision_reason text,
    context_id uuid NOT NULL,
    event_id uuid NOT NULL,
    correlation_id text NOT NULL,
    job_id uuid,
    result jsonb,
    deadline_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT class_changes_kind_check CHECK ((kind = ANY (ARRAY['RESCHEDULE'::text, 'MAKEUP'::text, 'POSTPONE'::text, 'CANCEL'::text, 'MINIMUM_SIZE'::text]))),
    CONSTRAINT class_changes_status_check CHECK ((status = ANY (ARRAY['REQUESTED'::text, 'APPROVED'::text, 'REJECTED'::text, 'REVOKED'::text, 'EXECUTED'::text, 'EXPIRED'::text, 'FAILED'::text])))
);


--
-- Name: class_enrollment_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_enrollment_operations (
    operation_key text NOT NULL,
    enrollment_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT class_enrollment_operations_action_check CHECK ((action = ANY (ARRAY['hold'::text, 'commit'::text, 'release'::text])))
);


--
-- Name: class_event_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_event_receipts (
    event_id uuid NOT NULL,
    event_type text NOT NULL,
    target_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: class_status_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_status_changes (
    id uuid NOT NULL,
    class_id uuid NOT NULL,
    version integer NOT NULL,
    previous_status text NOT NULL,
    status text NOT NULL,
    reason text NOT NULL,
    actor_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: classes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.classes (
    id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    course_id uuid NOT NULL,
    package_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    teacher_id uuid,
    teacher_account_id uuid,
    mode text NOT NULL,
    room_id uuid,
    online_url text,
    capacity integer NOT NULL,
    minimum_size integer NOT NULL,
    registration_closes_at timestamp with time zone NOT NULL,
    decision_at timestamp with time zone NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    session_count integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    minimum_policy_version text,
    preserve_schedule_history boolean DEFAULT false NOT NULL,
    self_paced boolean DEFAULT false NOT NULL,
    CONSTRAINT classes_capacity_check CHECK (((capacity >= 1) AND (capacity <= 500))),
    CONSTRAINT classes_check CHECK (((minimum_size >= 0) AND (minimum_size <= capacity))),
    CONSTRAINT classes_mode_check CHECK ((mode = ANY (ARRAY['onsite'::text, 'online'::text]))),
    CONSTRAINT classes_self_paced_online CHECK (((NOT self_paced) OR ((mode = 'online'::text) AND (teacher_id IS NULL) AND (room_id IS NULL) AND (minimum_size = 0)))),
    CONSTRAINT classes_session_count_check CHECK ((session_count > 0)),
    CONSTRAINT classes_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PLANNED'::text, 'OPEN'::text, 'IN_PROGRESS'::text, 'COMPLETED'::text, 'CANCELLED'::text])))
);


--
-- Name: demo_fixtures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demo_fixtures (
    id uuid NOT NULL,
    learner_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    label text NOT NULL,
    branch_id uuid NOT NULL
);


--
-- Name: demo_import_rows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demo_import_rows (
    source text NOT NULL,
    source_ref text NOT NULL,
    batch_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    digest text NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT demo_import_rows_source_check CHECK ((source = 'C12-SYNTHETIC-V1'::text)),
    CONSTRAINT demo_import_rows_status_check CHECK ((status = ANY (ARRAY['APPLIED'::text, 'ROLLED_BACK'::text, 'MANUAL_REVIEW'::text])))
);


--
-- Name: demo_import_manual_review; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.demo_import_manual_review AS
 SELECT source,
    source_ref,
    batch_id,
    branch_id,
    target_id,
    actor_id,
    created_at
   FROM public.demo_import_rows
  WHERE (status = 'MANUAL_REVIEW'::text);


--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: holds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.holds (
    id uuid NOT NULL,
    class_id uuid NOT NULL,
    package_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    status text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    operation_key uuid NOT NULL,
    request_payload jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holds_status_check CHECK ((status = ANY (ARRAY['HELD'::text, 'CANCELLED'::text, 'EXPIRED'::text, 'COMMITTED'::text])))
);


--
-- Name: operation_replays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operation_replays (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    consumer text,
    reason text NOT NULL,
    actor_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: rooms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rooms (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    name text NOT NULL,
    capacity integer NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT rooms_capacity_check CHECK (((capacity >= 1) AND (capacity <= 500)))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id uuid NOT NULL,
    class_id uuid NOT NULL,
    teacher_id uuid,
    room_id uuid,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    active boolean DEFAULT true NOT NULL,
    schedule_revision integer DEFAULT 1 NOT NULL,
    retired_revision integer,
    CONSTRAINT sessions_check CHECK ((ends_at > starts_at))
);


--
-- Name: teacher_time; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teacher_time (
    id uuid NOT NULL,
    teacher_id uuid NOT NULL,
    account_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    kind text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    status text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    decision_reason text DEFAULT ''::text NOT NULL,
    decided_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    operation_key uuid NOT NULL,
    input_payload jsonb NOT NULL,
    CONSTRAINT teacher_time_check CHECK ((ends_at > starts_at)),
    CONSTRAINT teacher_time_kind_check CHECK ((kind = ANY (ARRAY['AVAILABLE'::text, 'LEAVE'::text]))),
    CONSTRAINT teacher_time_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'CANCELLED'::text])))
);


--
-- Name: teacher_time_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teacher_time_config (
    teacher_id uuid NOT NULL,
    configured_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: class_adjustment_operations class_adjustment_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_adjustment_operations
    ADD CONSTRAINT class_adjustment_operations_pkey PRIMARY KEY (operation_key);


--
-- Name: class_audit class_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_audit
    ADD CONSTRAINT class_audit_pkey PRIMARY KEY (id);


--
-- Name: class_cancellation_requests class_cancellation_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_cancellation_requests
    ADD CONSTRAINT class_cancellation_requests_pkey PRIMARY KEY (id);


--
-- Name: class_change_decisions class_change_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_change_decisions
    ADD CONSTRAINT class_change_decisions_pkey PRIMARY KEY (id);


--
-- Name: class_changes class_changes_actor_id_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_changes
    ADD CONSTRAINT class_changes_actor_id_operation_key_key UNIQUE (actor_id, operation_key);


--
-- Name: class_changes class_changes_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_changes
    ADD CONSTRAINT class_changes_event_id_key UNIQUE (event_id);


--
-- Name: class_changes class_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_changes
    ADD CONSTRAINT class_changes_pkey PRIMARY KEY (id);


--
-- Name: class_enrollment_operations class_enrollment_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_enrollment_operations
    ADD CONSTRAINT class_enrollment_operations_pkey PRIMARY KEY (operation_key);


--
-- Name: class_event_receipts class_event_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_event_receipts
    ADD CONSTRAINT class_event_receipts_pkey PRIMARY KEY (event_id);


--
-- Name: class_status_changes class_status_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_status_changes
    ADD CONSTRAINT class_status_changes_pkey PRIMARY KEY (id);


--
-- Name: classes classes_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_code_key UNIQUE (code);


--
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (id);


--
-- Name: demo_fixtures demo_fixtures_enrollment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_fixtures
    ADD CONSTRAINT demo_fixtures_enrollment_id_key UNIQUE (enrollment_id);


--
-- Name: demo_fixtures demo_fixtures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_fixtures
    ADD CONSTRAINT demo_fixtures_pkey PRIMARY KEY (id);


--
-- Name: demo_import_rows demo_import_rows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_import_rows
    ADD CONSTRAINT demo_import_rows_pkey PRIMARY KEY (source, source_ref);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: holds holds_actor_id_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holds
    ADD CONSTRAINT holds_actor_id_operation_key_key UNIQUE (actor_id, operation_key);


--
-- Name: holds holds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holds
    ADD CONSTRAINT holds_pkey PRIMARY KEY (id);


--
-- Name: operation_replays operation_replays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operation_replays
    ADD CONSTRAINT operation_replays_pkey PRIMARY KEY (id);


--
-- Name: rooms rooms_branch_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_branch_id_name_key UNIQUE (branch_id, name);


--
-- Name: rooms rooms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: sessions session_class_overlap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT session_class_overlap EXCLUDE USING gist (class_id WITH =, tstzrange(starts_at, ends_at, '[)'::text) WITH &&) WHERE (active);


--
-- Name: sessions session_room_overlap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT session_room_overlap EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[)'::text) WITH &&) WHERE ((active AND (room_id IS NOT NULL)));


--
-- Name: sessions session_teacher_overlap; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT session_teacher_overlap EXCLUDE USING gist (teacher_id WITH =, tstzrange(starts_at, ends_at, '[)'::text) WITH &&) WHERE ((active AND (teacher_id IS NOT NULL)));


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: teacher_time teacher_time_account_id_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_time
    ADD CONSTRAINT teacher_time_account_id_operation_key_key UNIQUE (account_id, operation_key);


--
-- Name: teacher_time_config teacher_time_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_time_config
    ADD CONSTRAINT teacher_time_config_pkey PRIMARY KEY (teacher_id);


--
-- Name: teacher_time teacher_time_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_time
    ADD CONSTRAINT teacher_time_pkey PRIMARY KEY (id);


--
-- Name: teacher_time teacher_time_teacher_id_tstzrange_excl; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_time
    ADD CONSTRAINT teacher_time_teacher_id_tstzrange_excl EXCLUDE USING gist (teacher_id WITH =, tstzrange(starts_at, ends_at, '[)'::text) WITH &&) WHERE (((kind = 'AVAILABLE'::text) AND (status = 'APPROVED'::text)));


--
-- Name: class_enrollment_operations_enrollment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX class_enrollment_operations_enrollment ON public.class_enrollment_operations USING btree (enrollment_id);


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: holds_class_id_status_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX holds_class_id_status_expires_at_idx ON public.holds USING btree (class_id, status, expires_at);


--
-- Name: holds_one_enrollment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX holds_one_enrollment ON public.holds USING btree (enrollment_id) WHERE (status = ANY (ARRAY['HELD'::text, 'COMMITTED'::text]));


--
-- Name: holds_one_learner; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX holds_one_learner ON public.holds USING btree (class_id, learner_id) WHERE (status = ANY (ARRAY['HELD'::text, 'COMMITTED'::text]));


--
-- Name: sessions_class_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_class_id_idx ON public.sessions USING btree (class_id);


--
-- Name: teacher_time_teacher; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX teacher_time_teacher ON public.teacher_time USING btree (teacher_id, starts_at);


--
-- Name: class_adjustment_operations class_adjustment_operations_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER class_adjustment_operations_immutable BEFORE DELETE OR UPDATE ON public.class_adjustment_operations FOR EACH ROW EXECUTE FUNCTION public.immutable_class_audit();


--
-- Name: class_audit class_audit_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER class_audit_immutable BEFORE DELETE OR UPDATE ON public.class_audit FOR EACH ROW EXECUTE FUNCTION public.immutable_class_audit();


--
-- Name: class_change_decisions class_change_decisions_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER class_change_decisions_immutable BEFORE DELETE OR UPDATE ON public.class_change_decisions FOR EACH ROW EXECUTE FUNCTION public.immutable_class_audit();


--
-- Name: class_enrollment_operations class_enrollment_operations_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER class_enrollment_operations_immutable BEFORE DELETE OR UPDATE ON public.class_enrollment_operations FOR EACH ROW EXECUTE FUNCTION public.immutable_class_audit();


--
-- Name: class_status_changes class_status_changes_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER class_status_changes_immutable BEFORE DELETE OR UPDATE ON public.class_status_changes FOR EACH ROW EXECUTE FUNCTION public.immutable_class_audit();


--
-- Name: operation_replays operation_replays_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER operation_replays_immutable BEFORE DELETE OR UPDATE ON public.operation_replays FOR EACH ROW EXECUTE FUNCTION public.immutable_class_audit();


--
-- Name: class_cancellation_requests class_cancellation_requests_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_cancellation_requests
    ADD CONSTRAINT class_cancellation_requests_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id);


--
-- Name: class_change_decisions class_change_decisions_change_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_change_decisions
    ADD CONSTRAINT class_change_decisions_change_id_fkey FOREIGN KEY (change_id) REFERENCES public.class_changes(id);


--
-- Name: class_changes class_changes_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_changes
    ADD CONSTRAINT class_changes_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id);


--
-- Name: class_status_changes class_status_changes_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_status_changes
    ADD CONSTRAINT class_status_changes_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id);


--
-- Name: classes classes_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id);


--
-- Name: holds holds_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.holds
    ADD CONSTRAINT holds_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id);


--
-- Name: sessions sessions_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id);


--
-- Name: sessions sessions_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: class_schedule.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002_teacher_time') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003_messaging') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0004_lifecycle') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0005_automation') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0006_enrollment') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0007_changes') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0010_demo_import') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0011_self_paced') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: crm
-- =====================================================================
\connect crm
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: crm_automation_payload_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_automation_payload_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF pg_trigger_depth()=2 AND OLD.erasure_request_id IS NULL AND NEW.erasure_request_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM crm_erasure_tombstones WHERE request_id=NEW.erasure_request_id)
  AND NEW.payload=crm_erased_payload(OLD.payload)
  AND to_jsonb(NEW)-ARRAY['payload','erasure_request_id']=to_jsonb(OLD)-ARRAY['payload','erasure_request_id']
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'CRM audit is append only';
END
$$;


--
-- Name: crm_erased_payload(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_erased_payload(payload jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
 SELECT CASE payload->>'action'
  WHEN 'resolve-channel' THEN payload-'contact'-'consent'
  WHEN 'lead.create' THEN jsonb_set(payload,'{lead,notes}','""')
  WHEN 'lead.update' THEN jsonb_set(payload,'{update,notes}','""')
  ELSE payload END
$$;


--
-- Name: crm_erasure_scrub_history(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_erasure_scrub_history() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM crm_erasure_requests r JOIN crm_people p ON p.id=r.person_id
  WHERE r.id=NEW.request_id AND r.person_id=NEW.person_id AND r.branch_id=NEW.branch_id
   AND r.status='VERIFIED' AND r.verified_by IS NOT NULL AND p.status='ERASED')
 THEN RAISE EXCEPTION 'Verified CRM anonymization required'; END IF;
 PERFORM crm_scrub_automation_history(NEW.person_id,NEW.request_id);
 RETURN NEW;
END
$$;


--
-- Name: crm_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'CRM audit is append only'; END $$;


--
-- Name: crm_merge_payload_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_merge_payload_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF pg_trigger_depth()=2 AND OLD.erasure_request_id IS NULL AND NEW.erasure_request_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM crm_erasure_tombstones WHERE request_id=NEW.erasure_request_id)
  AND NEW.report='{"erased":true}'::jsonb
  AND NEW.status=(CASE WHEN OLD.status IN ('PLANNED','APPROVED') THEN 'REVOKED' ELSE OLD.status END)
  AND to_jsonb(NEW)-ARRAY['report','status','erasure_request_id']=to_jsonb(OLD)-ARRAY['report','status','erasure_request_id']
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'CRM audit is append only';
END
$$;


--
-- Name: crm_ml_consents_append_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_ml_consents_append_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner_row crm_people%ROWTYPE;
  prior crm_ml_consents%ROWTYPE;
BEGIN
  SELECT * INTO owner_row FROM crm_people WHERE id = NEW.person_id FOR UPDATE;
  IF NOT FOUND OR owner_row.branch_id <> NEW.branch_id OR owner_row.kind <> 'LEARNER' THEN
    RAISE EXCEPTION 'ML consent subject scope mismatch' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO prior FROM crm_ml_consents
    WHERE person_id = NEW.person_id
      AND branch_id = NEW.branch_id
      AND enrollment_id = NEW.enrollment_id
      AND class_id = NEW.class_id
      AND model_key = NEW.model_key
      AND purpose = NEW.purpose
    ORDER BY scope_seq DESC
    LIMIT 1;

  IF NEW.scope_seq <> COALESCE(prior.scope_seq, 0) + 1
     OR NEW.prior_event_id IS DISTINCT FROM prior.event_id THEN
    RAISE EXCEPTION 'ML consent scope head mismatch' USING ERRCODE = '23514';
  END IF;

  IF NEW.action = 'GRANT' THEN
    IF NEW.method = 'ERASURE_SYSTEM'
       OR prior.action = 'GRANT'
       OR owner_row.status <> 'ACTIVE'
       OR owner_row.merged_into IS NOT NULL
       OR owner_row.version <> NEW.person_version
       OR EXISTS (SELECT 1 FROM crm_erasure_tombstones WHERE person_id = NEW.person_id)
       OR EXISTS (SELECT 1 FROM crm_erasure_requests WHERE person_id = NEW.person_id AND status <> 'REJECTED') THEN
      RAISE EXCEPTION 'ML consent grant unavailable' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.action = 'REVOKE' THEN
    IF prior.action IS DISTINCT FROM 'GRANT'
       OR NEW.grant_event_id IS DISTINCT FROM prior.event_id
       OR (NEW.person_version, NEW.statement_version, NEW.statement_sha256, NEW.valid_from, NEW.valid_until)
          IS DISTINCT FROM
          (prior.person_version, prior.statement_version, prior.statement_sha256, prior.valid_from, prior.valid_until) THEN
      RAISE EXCEPTION 'ML consent revoke must bind exact active grant' USING ERRCODE = '23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown ML consent action' USING ERRCODE = '23514';
  END IF;

  NEW.recorded_at = clock_timestamp();
  RETURN NEW;
END
$$;


--
-- Name: crm_ml_consents_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_ml_consents_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'CRM ML consent ledger is append only' USING ERRCODE = '55000';
END
$$;


--
-- Name: crm_scrub_automation_history(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.crm_scrub_automation_history(person uuid, request uuid) RETURNS void
    LANGUAGE plpgsql
    AS $_$
BEGIN
 UPDATE crm_merge_plans SET report='{"erased":true}',erasure_request_id=request,
  status=CASE WHEN status IN ('PLANNED','APPROVED') THEN 'REVOKED' ELSE status END
 WHERE erasure_request_id IS NULL AND (
  source_id=person OR target_id=person
  OR jsonb_path_exists(report,'$.** ? (@ == $person)',jsonb_build_object('person',person::text))
  OR EXISTS (SELECT 1 FROM crm_leads l WHERE (l.contact_id=person OR l.learner_id=person OR l.payer_id=person)
   AND report @> jsonb_build_object('leads',jsonb_build_array(jsonb_build_object('id',l.id))))
  OR EXISTS (SELECT 1 FROM crm_relationships r WHERE (r.from_person_id=person OR r.learner_id=person)
   AND report @> jsonb_build_object('relationships',jsonb_build_array(jsonb_build_object('id',r.id))))
 );
 UPDATE crm_automation_requests a SET payload=crm_erased_payload(payload),erasure_request_id=request
 WHERE erasure_request_id IS NULL AND (
  payload->'lead'->>'contactId'=person::text OR payload->'lead'->>'learnerId'=person::text OR payload->'lead'->>'payerId'=person::text
  OR result->>'contactId'=person::text OR result->>'sourceId'=person::text OR result->>'targetId'=person::text
  OR EXISTS (SELECT 1 FROM crm_leads l WHERE (l.contact_id=person OR l.learner_id=person OR l.payer_id=person)
   AND (payload->>'leadId'=l.id::text OR result->>'leadId'=l.id::text))
  OR EXISTS (SELECT 1 FROM crm_channel_identities i WHERE i.contact_id=person
   AND source->>'provider'=i.provider AND source->>'accountRef'=i.account_ref::text AND source->>'subjectRef'=i.subject_ref::text)
  OR EXISTS (SELECT 1 FROM crm_merge_plans p WHERE p.erasure_request_id=request AND a.payload->>'planId'=p.id::text)
 );
END
$_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: crm_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_audit (
    id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    target_id uuid,
    branch_id uuid,
    correlation_id text NOT NULL,
    version integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: crm_automation_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_automation_requests (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_session_id uuid NOT NULL,
    event_id uuid NOT NULL,
    context_id uuid NOT NULL,
    payload jsonb NOT NULL,
    source jsonb,
    status text DEFAULT 'PENDING'::text NOT NULL,
    result jsonb,
    job_id uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    erasure_request_id uuid,
    CONSTRAINT crm_automation_requests_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'PARTIAL'::text, 'DONE'::text])))
);


--
-- Name: crm_channel_identities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_channel_identities (
    id uuid NOT NULL,
    provider text NOT NULL,
    account_ref uuid NOT NULL,
    subject_ref uuid NOT NULL,
    branch_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    source_ref uuid NOT NULL,
    source_version integer NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT crm_channel_identities_provider_check CHECK ((provider = 'WEB_CHAT'::text))
);


--
-- Name: crm_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_consents (
    id uuid NOT NULL,
    person_id uuid NOT NULL,
    purpose text NOT NULL,
    status text NOT NULL,
    statement_version text NOT NULL,
    statement_text text NOT NULL,
    method text NOT NULL,
    actor_id uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    sequence bigint NOT NULL,
    CONSTRAINT crm_consents_method_check CHECK ((method = ANY (ARRAY['WRITTEN'::text, 'VERBAL'::text, 'WEB_FORM'::text]))),
    CONSTRAINT crm_consents_purpose_check CHECK ((purpose = ANY (ARRAY['ADMISSIONS'::text, 'MARKETING'::text, 'COURSE_NOTICES'::text]))),
    CONSTRAINT crm_consents_status_check CHECK ((status = ANY (ARRAY['GRANTED'::text, 'REVOKED'::text])))
);


--
-- Name: crm_consents_sequence_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.crm_consents ALTER COLUMN sequence ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.crm_consents_sequence_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: crm_erasure_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_erasure_requests (
    id uuid NOT NULL,
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'PENDING_VERIFICATION'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    requested_by uuid NOT NULL,
    verified_by uuid,
    verification_method text,
    evidence_ref text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    retry_at timestamp with time zone,
    CONSTRAINT crm_erasure_requests_status_check CHECK ((status = ANY (ARRAY['PENDING_VERIFICATION'::text, 'VERIFIED'::text, 'PROCESSING'::text, 'COMPLETED'::text, 'REJECTED'::text])))
);


--
-- Name: crm_erasure_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_erasure_tasks (
    request_id uuid NOT NULL,
    service text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    evidence_ref text DEFAULT ''::text NOT NULL,
    actor_id uuid,
    version integer DEFAULT 1 NOT NULL,
    outcome_code text,
    CONSTRAINT crm_erasure_tasks_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'NOT_APPLICABLE'::text, 'BLOCKED'::text])))
);


--
-- Name: crm_erasure_tombstones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_erasure_tombstones (
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    request_id uuid NOT NULL,
    erased_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: crm_event_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_event_receipts (
    event_id uuid NOT NULL,
    event_type text NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: crm_leads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_leads (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    contact_id uuid NOT NULL,
    learner_id uuid,
    payer_id uuid,
    course_id uuid,
    source text NOT NULL,
    owner_id uuid,
    stage text DEFAULT 'NEW'::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT crm_leads_source_check CHECK ((source = ANY (ARRAY['WALK_IN'::text, 'PHONE'::text, 'WEB_CHAT'::text, 'REFERRAL'::text, 'FACEBOOK'::text, 'ZALO'::text, 'OTHER'::text]))),
    CONSTRAINT crm_leads_stage_check CHECK ((stage = ANY (ARRAY['NEW'::text, 'CONTACTED'::text, 'QUALIFIED'::text, 'LOST'::text])))
);


--
-- Name: crm_merge_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_merge_plans (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_session_id uuid NOT NULL,
    payload jsonb NOT NULL,
    report jsonb NOT NULL,
    report_hash text NOT NULL,
    approver_id uuid,
    approver_session_id uuid,
    evidence_ref text,
    job_id uuid,
    result jsonb,
    status text DEFAULT 'PLANNED'::text NOT NULL,
    expires_at timestamp with time zone DEFAULT (clock_timestamp() + '24:00:00'::interval) NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    erasure_request_id uuid,
    CONSTRAINT crm_merge_plans_status_check CHECK ((status = ANY (ARRAY['PLANNED'::text, 'APPROVED'::text, 'EXECUTED'::text, 'REVOKED'::text])))
);


--
-- Name: crm_ml_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_ml_consents (
    event_id uuid NOT NULL,
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    class_id uuid NOT NULL,
    model_key text NOT NULL,
    purpose text NOT NULL,
    scope_seq bigint NOT NULL,
    action text NOT NULL,
    prior_event_id uuid,
    grant_event_id uuid,
    person_version integer NOT NULL,
    statement_version text NOT NULL,
    statement_sha256 text NOT NULL,
    method text NOT NULL,
    actor_id uuid NOT NULL,
    valid_from timestamp with time zone NOT NULL,
    valid_until timestamp with time zone NOT NULL,
    head_digest text NOT NULL,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT crm_ml_consents_action_check CHECK ((action = ANY (ARRAY['GRANT'::text, 'REVOKE'::text]))),
    CONSTRAINT crm_ml_consents_check CHECK ((valid_from < valid_until)),
    CONSTRAINT crm_ml_consents_check1 CHECK ((((action = 'GRANT'::text) AND (grant_event_id IS NULL)) OR ((action = 'REVOKE'::text) AND (grant_event_id IS NOT NULL)))),
    CONSTRAINT crm_ml_consents_check2 CHECK ((((scope_seq = 1) AND (prior_event_id IS NULL)) OR ((scope_seq > 1) AND (prior_event_id IS NOT NULL)))),
    CONSTRAINT crm_ml_consents_head_digest_check CHECK ((head_digest ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT crm_ml_consents_method_check CHECK ((method = ANY (ARRAY['STUDENT_PORTAL'::text, 'WRITTEN'::text, 'VERIFIED_REPRESENTATIVE'::text, 'ERASURE_SYSTEM'::text]))),
    CONSTRAINT crm_ml_consents_model_key_check CHECK ((model_key = ANY (ARRAY['nlu'::text, 'knowledge-tracing'::text, 'duration-estimator'::text, 'pace-reminder-bandit'::text, 'course-ranker'::text]))),
    CONSTRAINT crm_ml_consents_person_version_check CHECK ((person_version > 0)),
    CONSTRAINT crm_ml_consents_purpose_check CHECK ((purpose = ANY (ARRAY['ML_PERSONALIZED_INFERENCE'::text, 'ML_DATA_COLLECTION'::text, 'ML_MODEL_TRAINING'::text]))),
    CONSTRAINT crm_ml_consents_scope_seq_check CHECK ((scope_seq > 0)),
    CONSTRAINT crm_ml_consents_statement_sha256_check CHECK ((statement_sha256 ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: crm_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_operations (
    actor_id uuid NOT NULL,
    namespace text NOT NULL,
    operation_key uuid NOT NULL,
    request_hash text NOT NULL,
    resource_id uuid NOT NULL
);


--
-- Name: crm_people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_people (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    kind text NOT NULL,
    full_name text NOT NULL,
    phone text DEFAULT ''::text NOT NULL,
    email text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    merged_into uuid,
    merged_at timestamp with time zone,
    CONSTRAINT crm_people_kind_check CHECK ((kind = ANY (ARRAY['CONTACT'::text, 'LEARNER'::text, 'PAYER'::text]))),
    CONSTRAINT crm_people_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'ERASED'::text])))
);


--
-- Name: crm_relationships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crm_relationships (
    id uuid NOT NULL,
    from_person_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    kind text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    evidence_ref text DEFAULT ''::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    actor_id uuid NOT NULL,
    CONSTRAINT crm_relationships_check CHECK ((from_person_id <> learner_id)),
    CONSTRAINT crm_relationships_kind_check CHECK ((kind = ANY (ARRAY['SELF'::text, 'PARENT'::text, 'GUARDIAN'::text, 'OTHER'::text]))),
    CONSTRAINT crm_relationships_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'VERIFIED'::text, 'REJECTED'::text])))
);


--
-- Name: demo_import_rows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demo_import_rows (
    source text NOT NULL,
    source_ref text NOT NULL,
    batch_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    digest text NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT demo_import_rows_source_check CHECK ((source = 'C12-SYNTHETIC-V1'::text)),
    CONSTRAINT demo_import_rows_status_check CHECK ((status = ANY (ARRAY['APPLIED'::text, 'ROLLED_BACK'::text, 'MANUAL_REVIEW'::text])))
);


--
-- Name: demo_import_manual_review; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.demo_import_manual_review AS
 SELECT source,
    source_ref,
    batch_id,
    branch_id,
    target_id,
    actor_id,
    created_at
   FROM public.demo_import_rows
  WHERE (status = 'MANUAL_REVIEW'::text);


--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: crm_audit crm_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_audit
    ADD CONSTRAINT crm_audit_pkey PRIMARY KEY (id);


--
-- Name: crm_automation_requests crm_automation_requests_context_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_automation_requests
    ADD CONSTRAINT crm_automation_requests_context_id_key UNIQUE (context_id);


--
-- Name: crm_automation_requests crm_automation_requests_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_automation_requests
    ADD CONSTRAINT crm_automation_requests_event_id_key UNIQUE (event_id);


--
-- Name: crm_automation_requests crm_automation_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_automation_requests
    ADD CONSTRAINT crm_automation_requests_pkey PRIMARY KEY (id);


--
-- Name: crm_channel_identities crm_channel_identities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_channel_identities
    ADD CONSTRAINT crm_channel_identities_pkey PRIMARY KEY (id);


--
-- Name: crm_channel_identities crm_channel_identities_provider_account_ref_subject_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_channel_identities
    ADD CONSTRAINT crm_channel_identities_provider_account_ref_subject_ref_key UNIQUE (provider, account_ref, subject_ref);


--
-- Name: crm_consents crm_consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_consents
    ADD CONSTRAINT crm_consents_pkey PRIMARY KEY (id);


--
-- Name: crm_erasure_requests crm_erasure_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_erasure_requests
    ADD CONSTRAINT crm_erasure_requests_pkey PRIMARY KEY (id);


--
-- Name: crm_erasure_tasks crm_erasure_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_erasure_tasks
    ADD CONSTRAINT crm_erasure_tasks_pkey PRIMARY KEY (request_id, service);


--
-- Name: crm_erasure_tombstones crm_erasure_tombstones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_erasure_tombstones
    ADD CONSTRAINT crm_erasure_tombstones_pkey PRIMARY KEY (person_id);


--
-- Name: crm_event_receipts crm_event_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_event_receipts
    ADD CONSTRAINT crm_event_receipts_pkey PRIMARY KEY (event_id);


--
-- Name: crm_leads crm_leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_leads
    ADD CONSTRAINT crm_leads_pkey PRIMARY KEY (id);


--
-- Name: crm_merge_plans crm_merge_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_merge_plans
    ADD CONSTRAINT crm_merge_plans_pkey PRIMARY KEY (id);


--
-- Name: crm_ml_consents crm_ml_consents_person_id_branch_id_enrollment_id_class_id__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_ml_consents
    ADD CONSTRAINT crm_ml_consents_person_id_branch_id_enrollment_id_class_id__key UNIQUE (person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq);


--
-- Name: crm_ml_consents crm_ml_consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_ml_consents
    ADD CONSTRAINT crm_ml_consents_pkey PRIMARY KEY (event_id);


--
-- Name: crm_operations crm_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_operations
    ADD CONSTRAINT crm_operations_pkey PRIMARY KEY (actor_id, namespace, operation_key);


--
-- Name: crm_people crm_people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_people
    ADD CONSTRAINT crm_people_pkey PRIMARY KEY (id);


--
-- Name: crm_relationships crm_relationships_from_person_id_learner_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_relationships
    ADD CONSTRAINT crm_relationships_from_person_id_learner_id_key UNIQUE (from_person_id, learner_id);


--
-- Name: crm_relationships crm_relationships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_relationships
    ADD CONSTRAINT crm_relationships_pkey PRIMARY KEY (id);


--
-- Name: demo_import_rows demo_import_rows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_import_rows
    ADD CONSTRAINT demo_import_rows_pkey PRIMARY KEY (source, source_ref);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: crm_consents_person_id_purpose_sequence_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_consents_person_id_purpose_sequence_idx ON public.crm_consents USING btree (person_id, purpose, sequence DESC);


--
-- Name: crm_erasure_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX crm_erasure_active ON public.crm_erasure_requests USING btree (person_id) WHERE (status <> ALL (ARRAY['COMPLETED'::text, 'REJECTED'::text]));


--
-- Name: crm_erasure_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_erasure_due ON public.crm_erasure_requests USING btree (retry_at, created_at, id) WHERE (status = ANY (ARRAY['VERIFIED'::text, 'PROCESSING'::text]));


--
-- Name: crm_lead_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX crm_lead_active ON public.crm_leads USING btree (branch_id, contact_id, COALESCE(learner_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(course_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE (stage <> 'LOST'::text);


--
-- Name: crm_leads_branch_id_stage_owner_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_leads_branch_id_stage_owner_id_created_at_idx ON public.crm_leads USING btree (branch_id, stage, owner_id, created_at);


--
-- Name: crm_ml_consents_person_recorded; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_ml_consents_person_recorded ON public.crm_ml_consents USING btree (person_id, recorded_at DESC);


--
-- Name: crm_ml_consents_scope_head; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_ml_consents_scope_head ON public.crm_ml_consents USING btree (person_id, branch_id, enrollment_id, class_id, model_key, purpose, scope_seq DESC);


--
-- Name: crm_people_branch_id_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_people_branch_id_email_idx ON public.crm_people USING btree (branch_id, email) WHERE ((email <> ''::text) AND (status = 'ACTIVE'::text));


--
-- Name: crm_people_branch_id_kind_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_people_branch_id_kind_created_at_idx ON public.crm_people USING btree (branch_id, kind, created_at);


--
-- Name: crm_people_branch_id_phone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX crm_people_branch_id_phone_idx ON public.crm_people USING btree (branch_id, phone) WHERE ((phone <> ''::text) AND (status = 'ACTIVE'::text));


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: crm_audit crm_audit_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_audit_immutable BEFORE DELETE OR UPDATE ON public.crm_audit FOR EACH ROW EXECUTE FUNCTION public.crm_immutable();


--
-- Name: crm_automation_requests crm_automation_payload_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_automation_payload_immutable BEFORE UPDATE OF payload, source, branch_id, actor_id, actor_session_id, event_id, context_id, erasure_request_id ON public.crm_automation_requests FOR EACH ROW EXECUTE FUNCTION public.crm_automation_payload_guard();


--
-- Name: crm_erasure_tombstones crm_erasure_scrub_history; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_erasure_scrub_history AFTER INSERT ON public.crm_erasure_tombstones FOR EACH ROW EXECUTE FUNCTION public.crm_erasure_scrub_history();


--
-- Name: crm_erasure_tombstones crm_erasure_tombstones_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_erasure_tombstones_immutable BEFORE DELETE OR UPDATE ON public.crm_erasure_tombstones FOR EACH ROW EXECUTE FUNCTION public.crm_immutable();


--
-- Name: crm_merge_plans crm_merge_payload_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_merge_payload_immutable BEFORE UPDATE OF payload, report, report_hash, source_id, target_id, branch_id, actor_id, actor_session_id, erasure_request_id ON public.crm_merge_plans FOR EACH ROW EXECUTE FUNCTION public.crm_merge_payload_guard();


--
-- Name: crm_ml_consents crm_ml_consents_append_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_ml_consents_append_trigger BEFORE INSERT ON public.crm_ml_consents FOR EACH ROW EXECUTE FUNCTION public.crm_ml_consents_append_guard();


--
-- Name: crm_ml_consents crm_ml_consents_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_ml_consents_no_truncate BEFORE TRUNCATE ON public.crm_ml_consents FOR EACH STATEMENT EXECUTE FUNCTION public.crm_ml_consents_immutable();


--
-- Name: crm_ml_consents crm_ml_consents_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER crm_ml_consents_no_update_delete BEFORE DELETE OR UPDATE ON public.crm_ml_consents FOR EACH ROW EXECUTE FUNCTION public.crm_ml_consents_immutable();


--
-- Name: crm_automation_requests crm_automation_requests_erasure_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_automation_requests
    ADD CONSTRAINT crm_automation_requests_erasure_request_id_fkey FOREIGN KEY (erasure_request_id) REFERENCES public.crm_erasure_requests(id);


--
-- Name: crm_channel_identities crm_channel_identities_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_channel_identities
    ADD CONSTRAINT crm_channel_identities_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.crm_people(id);


--
-- Name: crm_consents crm_consents_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_consents
    ADD CONSTRAINT crm_consents_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.crm_people(id);


--
-- Name: crm_erasure_requests crm_erasure_requests_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_erasure_requests
    ADD CONSTRAINT crm_erasure_requests_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.crm_people(id);


--
-- Name: crm_erasure_tasks crm_erasure_tasks_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_erasure_tasks
    ADD CONSTRAINT crm_erasure_tasks_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.crm_erasure_requests(id);


--
-- Name: crm_leads crm_leads_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_leads
    ADD CONSTRAINT crm_leads_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.crm_people(id);


--
-- Name: crm_leads crm_leads_learner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_leads
    ADD CONSTRAINT crm_leads_learner_id_fkey FOREIGN KEY (learner_id) REFERENCES public.crm_people(id);


--
-- Name: crm_leads crm_leads_payer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_leads
    ADD CONSTRAINT crm_leads_payer_id_fkey FOREIGN KEY (payer_id) REFERENCES public.crm_people(id);


--
-- Name: crm_merge_plans crm_merge_plans_erasure_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_merge_plans
    ADD CONSTRAINT crm_merge_plans_erasure_request_id_fkey FOREIGN KEY (erasure_request_id) REFERENCES public.crm_erasure_requests(id);


--
-- Name: crm_merge_plans crm_merge_plans_source_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_merge_plans
    ADD CONSTRAINT crm_merge_plans_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.crm_people(id);


--
-- Name: crm_merge_plans crm_merge_plans_target_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_merge_plans
    ADD CONSTRAINT crm_merge_plans_target_id_fkey FOREIGN KEY (target_id) REFERENCES public.crm_people(id);


--
-- Name: crm_ml_consents crm_ml_consents_grant_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_ml_consents
    ADD CONSTRAINT crm_ml_consents_grant_event_id_fkey FOREIGN KEY (grant_event_id) REFERENCES public.crm_ml_consents(event_id);


--
-- Name: crm_ml_consents crm_ml_consents_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_ml_consents
    ADD CONSTRAINT crm_ml_consents_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.crm_people(id);


--
-- Name: crm_ml_consents crm_ml_consents_prior_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_ml_consents
    ADD CONSTRAINT crm_ml_consents_prior_event_id_fkey FOREIGN KEY (prior_event_id) REFERENCES public.crm_ml_consents(event_id);


--
-- Name: crm_people crm_people_merged_into_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_people
    ADD CONSTRAINT crm_people_merged_into_fkey FOREIGN KEY (merged_into) REFERENCES public.crm_people(id);


--
-- Name: crm_relationships crm_relationships_from_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_relationships
    ADD CONSTRAINT crm_relationships_from_person_id_fkey FOREIGN KEY (from_person_id) REFERENCES public.crm_people(id);


--
-- Name: crm_relationships crm_relationships_learner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.crm_relationships
    ADD CONSTRAINT crm_relationships_learner_id_fkey FOREIGN KEY (learner_id) REFERENCES public.crm_people(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: crm.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002_automation') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003_erasure_history') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0004_erasure_proof') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0010_demo_import') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0005_ml_consents') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: conversation
-- =====================================================================
\connect conversation
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: chat_contexts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_contexts (
    id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    session_id uuid NOT NULL,
    input jsonb NOT NULL,
    watermark integer NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '00:05:00'::interval) NOT NULL
);


--
-- Name: chat_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_messages (
    id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    dedup_key text NOT NULL,
    direction text NOT NULL,
    sender text NOT NULL,
    text text NOT NULL,
    sources jsonb DEFAULT '[]'::jsonb NOT NULL,
    model text,
    delivery text NOT NULL,
    conversation_version integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_receipt text,
    CONSTRAINT chat_messages_delivery_check CHECK ((delivery = ANY (ARRAY['RECEIVED'::text, 'QUEUED'::text, 'DELIVERED'::text, 'CANCELLED'::text, 'META_ACCEPTED'::text, 'ZALO_ACCEPTED'::text, 'SEND_FAILED'::text, 'SEND_UNKNOWN'::text]))),
    CONSTRAINT chat_messages_direction_check CHECK ((direction = ANY (ARRAY['IN'::text, 'OUT'::text]))),
    CONSTRAINT chat_messages_sender_check CHECK ((sender = ANY (ARRAY['GUEST'::text, 'STAFF'::text, 'AI'::text, 'SYSTEM'::text])))
);


--
-- Name: chat_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_sessions (
    id uuid NOT NULL,
    token_hash text NOT NULL,
    branch_id uuid NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '08:00:00'::interval) NOT NULL,
    revoked_at timestamp with time zone
);


--
-- Name: conversation_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversation_audit (
    id uuid NOT NULL,
    conversation_id uuid NOT NULL,
    actor text NOT NULL,
    action text NOT NULL,
    version integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversations (
    id uuid NOT NULL,
    session_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    mode text DEFAULT 'AI'::text NOT NULL,
    owner_id uuid,
    version integer DEFAULT 1 NOT NULL,
    watermark integer DEFAULT 0 NOT NULL,
    error_code text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    erased_at timestamp with time zone,
    local_reply_pending boolean DEFAULT false NOT NULL,
    external_account_id text,
    external_user_id text,
    external_last_inbound_at timestamp with time zone,
    channel text DEFAULT 'WEB_CHAT'::text NOT NULL,
    CONSTRAINT conversations_channel_check CHECK ((channel = ANY (ARRAY['WEB_CHAT'::text, 'FACEBOOK'::text, 'ZALO'::text]))),
    CONSTRAINT conversations_mode_check CHECK ((mode = ANY (ARRAY['AI'::text, 'HUMAN'::text])))
);


--
-- Name: erasure_proofs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.erasure_proofs (
    request_id uuid NOT NULL,
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    evidence_ref uuid NOT NULL,
    status text NOT NULL,
    code text NOT NULL,
    checked_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT erasure_proofs_status_check CHECK ((status = ANY (ARRAY['DONE'::text, 'NOT_APPLICABLE'::text, 'BLOCKED'::text])))
);


--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: chat_contexts chat_contexts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_contexts
    ADD CONSTRAINT chat_contexts_pkey PRIMARY KEY (id);


--
-- Name: chat_messages chat_messages_conversation_id_dedup_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT chat_messages_conversation_id_dedup_key_key UNIQUE (conversation_id, dedup_key);


--
-- Name: chat_messages chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT chat_messages_pkey PRIMARY KEY (id);


--
-- Name: chat_sessions chat_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_sessions
    ADD CONSTRAINT chat_sessions_pkey PRIMARY KEY (id);


--
-- Name: chat_sessions chat_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_sessions
    ADD CONSTRAINT chat_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: conversation_audit conversation_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation_audit
    ADD CONSTRAINT conversation_audit_pkey PRIMARY KEY (id);


--
-- Name: conversations conversations_channel_external_account_id_external_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_channel_external_account_id_external_user_id_key UNIQUE (channel, external_account_id, external_user_id);


--
-- Name: conversations conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (id);


--
-- Name: conversations conversations_session_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_session_id_key UNIQUE (session_id);


--
-- Name: erasure_proofs erasure_proofs_evidence_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_evidence_ref_key UNIQUE (evidence_ref);


--
-- Name: erasure_proofs erasure_proofs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_pkey PRIMARY KEY (request_id);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: chat_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_history ON public.chat_messages USING btree (conversation_id, created_at, id);


--
-- Name: conversations_local_reply_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX conversations_local_reply_pending ON public.conversations USING btree (updated_at) WHERE local_reply_pending;


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: chat_contexts chat_contexts_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_contexts
    ADD CONSTRAINT chat_contexts_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id);


--
-- Name: chat_contexts chat_contexts_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_contexts
    ADD CONSTRAINT chat_contexts_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.chat_sessions(id);


--
-- Name: chat_messages chat_messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT chat_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id);


--
-- Name: conversation_audit conversation_audit_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation_audit
    ADD CONSTRAINT conversation_audit_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id);


--
-- Name: conversations conversations_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.chat_sessions(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: conversation.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0004') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0005') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: enrollment
-- =====================================================================
\connect enrollment
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: immutable_enrollment_snapshot(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_enrollment_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF NEW.snapshot IS DISTINCT FROM OLD.snapshot THEN RAISE EXCEPTION 'Immutable confirmed snapshot'; END IF;
 RETURN NEW; END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: adjustment_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.adjustment_history (
    id uuid NOT NULL,
    adjustment_id uuid NOT NULL,
    version integer NOT NULL,
    action text NOT NULL,
    actor_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: adjustment_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.adjustment_operations (
    key text NOT NULL,
    adjustment_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: confirmations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.confirmations (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    session_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    snapshot jsonb NOT NULL,
    payload jsonb NOT NULL,
    operation_key uuid NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '00:05:00'::interval) NOT NULL,
    event_id uuid NOT NULL,
    context_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT confirmations_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'CONFIRMED'::text, 'CONSUMED'::text, 'REVOKED'::text])))
);


--
-- Name: demo_import_rows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demo_import_rows (
    source text NOT NULL,
    source_ref text NOT NULL,
    batch_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    digest text NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT demo_import_rows_source_check CHECK ((source = 'C12-SYNTHETIC-V1'::text)),
    CONSTRAINT demo_import_rows_status_check CHECK ((status = ANY (ARRAY['APPLIED'::text, 'ROLLED_BACK'::text, 'MANUAL_REVIEW'::text])))
);


--
-- Name: demo_import_manual_review; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.demo_import_manual_review AS
 SELECT source,
    source_ref,
    batch_id,
    branch_id,
    target_id,
    actor_id,
    created_at
   FROM public.demo_import_rows
  WHERE (status = 'MANUAL_REVIEW'::text);


--
-- Name: enrollment_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_adjustments (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    kind text NOT NULL,
    state text DEFAULT 'REQUESTED'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    source_version integer NOT NULL,
    source jsonb NOT NULL,
    target jsonb,
    policy_version text NOT NULL,
    amount_delta bigint DEFAULT 0 NOT NULL,
    refund_mode text,
    remaining_sessions integer NOT NULL,
    deadline_at timestamp with time zone NOT NULL,
    actor_id uuid NOT NULL,
    actor_session uuid NOT NULL,
    reason text NOT NULL,
    operation_key uuid NOT NULL,
    payload jsonb NOT NULL,
    approved_by uuid,
    approved_session uuid,
    choice_by uuid,
    choice_session uuid,
    choice_version integer,
    choice_at timestamp with time zone,
    target_seat_id uuid NOT NULL,
    correlation_id text NOT NULL,
    context_id uuid,
    event_id uuid,
    error_code text,
    class_change_id uuid,
    class_change_correlation text,
    source_released_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT enrollment_adjustments_check CHECK (((approved_by IS NULL) OR (approved_by <> actor_id))),
    CONSTRAINT enrollment_adjustments_check1 CHECK (((approved_by IS NULL) = (approved_session IS NULL))),
    CONSTRAINT enrollment_adjustments_check2 CHECK (((choice_by IS NULL) = (choice_session IS NULL))),
    CONSTRAINT enrollment_adjustments_check3 CHECK (((choice_by IS NULL) = (choice_version IS NULL))),
    CONSTRAINT enrollment_adjustments_check4 CHECK (((choice_by IS NULL) = (choice_at IS NULL))),
    CONSTRAINT enrollment_adjustments_check5 CHECK (((kind = ANY (ARRAY['TRANSFER'::text, 'RESUME'::text, 'WAITLIST'::text])) = (target IS NOT NULL))),
    CONSTRAINT enrollment_adjustments_check6 CHECK (((kind = 'REFUND'::text) = (refund_mode IS NOT NULL))),
    CONSTRAINT enrollment_adjustments_check7 CHECK (((kind <> 'REFUND'::text) OR (amount_delta < 0))),
    CONSTRAINT enrollment_adjustments_check8 CHECK (((kind <> 'SUSPEND'::text) OR (amount_delta = 0))),
    CONSTRAINT enrollment_adjustments_kind_check CHECK ((kind = ANY (ARRAY['REFUND'::text, 'TRANSFER'::text, 'SUSPEND'::text, 'RESUME'::text, 'WAITLIST'::text]))),
    CONSTRAINT enrollment_adjustments_refund_mode_check CHECK (((refund_mode IS NULL) OR (refund_mode = ANY (ARRAY['EXCESS'::text, 'CANCEL'::text])))),
    CONSTRAINT enrollment_adjustments_remaining_sessions_check CHECK ((remaining_sessions >= 0)),
    CONSTRAINT enrollment_adjustments_source_version_check CHECK ((source_version > 0)),
    CONSTRAINT enrollment_adjustments_state_check CHECK ((state = ANY (ARRAY['REQUESTED'::text, 'APPROVED'::text, 'PREPARED'::text, 'COMMITTING'::text, 'TARGET_COMMITTED'::text, 'APPLIED'::text, 'EXECUTED'::text, 'FAILED'::text, 'REVOKED'::text, 'EXPIRED'::text, 'UNKNOWN'::text]))),
    CONSTRAINT enrollment_adjustments_version_check CHECK ((version > 0))
);


--
-- Name: enrollment_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_audit (
    id uuid NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    correlation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: enrollment_cancellations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_cancellations (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    session_id uuid NOT NULL,
    payload jsonb NOT NULL,
    event_id uuid NOT NULL,
    context_id uuid NOT NULL
);


--
-- Name: enrollment_entitlements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_entitlements (
    enrollment_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    class_id uuid NOT NULL,
    seat_id uuid NOT NULL,
    hold_id uuid,
    package_id uuid NOT NULL,
    state text NOT NULL,
    amount bigint NOT NULL,
    remaining_sessions integer NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    expires_at timestamp with time zone,
    adjustment_id uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT enrollment_entitlements_amount_check CHECK ((amount >= 0)),
    CONSTRAINT enrollment_entitlements_remaining_sessions_check CHECK ((remaining_sessions >= 0)),
    CONSTRAINT enrollment_entitlements_state_check CHECK ((state = ANY (ARRAY['ACTIVE'::text, 'SUSPENDED'::text, 'CANCELLED'::text, 'EXPIRED'::text]))),
    CONSTRAINT enrollment_entitlements_version_check CHECK ((version > 0))
);


--
-- Name: enrollment_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_operations (
    key text NOT NULL,
    enrollment_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb NOT NULL
);


--
-- Name: enrollment_schedule_choices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_schedule_choices (
    change_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    change_version integer NOT NULL,
    source_version integer NOT NULL,
    actor_id uuid NOT NULL,
    session_id uuid NOT NULL,
    accepted_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: enrollment_waitlist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_waitlist (
    id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    class_id uuid NOT NULL,
    package_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    actor_session uuid NOT NULL,
    consent boolean NOT NULL,
    status text DEFAULT 'WAITING'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    invited_at timestamp with time zone,
    expires_at timestamp with time zone,
    adjustment_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT enrollment_waitlist_consent_check CHECK (consent),
    CONSTRAINT enrollment_waitlist_status_check CHECK ((status = ANY (ARRAY['WAITING'::text, 'INVITED'::text, 'ACCEPTED'::text, 'DECLINED'::text, 'REVOKED'::text, 'EXPIRED'::text])))
);


--
-- Name: enrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollments (
    id uuid NOT NULL,
    confirmation_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    class_id uuid NOT NULL,
    snapshot jsonb NOT NULL,
    status text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    hold_id uuid,
    expires_at timestamp with time zone,
    payment_id uuid,
    match_ref uuid,
    correlation_id text NOT NULL,
    deadline_version integer,
    release_authorized boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    confirmed_at timestamp with time zone,
    CONSTRAINT enrollments_status_check CHECK ((status = ANY (ARRAY['PENDING_HOLD'::text, 'HELD'::text, 'CONFIRMING'::text, 'CONFIRMED'::text, 'PAYMENT_REVIEW'::text, 'EXPIRED'::text, 'CANCELLED'::text, 'REFUND_PENDING'::text, 'NEEDS_CONFIRMATION'::text])))
);


--
-- Name: erasure_proofs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.erasure_proofs (
    request_id uuid NOT NULL,
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    evidence_ref uuid NOT NULL,
    status text NOT NULL,
    code text NOT NULL,
    checked_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT erasure_proofs_status_check CHECK ((status = ANY (ARRAY['DONE'::text, 'NOT_APPLICABLE'::text, 'BLOCKED'::text])))
);


--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: imported_course_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.imported_course_grants (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    class_id uuid NOT NULL,
    package_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    remaining_sessions integer NOT NULL,
    CONSTRAINT imported_course_grants_remaining_sessions_check CHECK ((remaining_sessions > 0))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: self_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.self_registrations (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    browser_key_hash text NOT NULL,
    event_id uuid NOT NULL,
    offer jsonb NOT NULL,
    email_hash text,
    expires_at timestamp with time zone DEFAULT (clock_timestamp() + '00:05:00'::interval) NOT NULL,
    cart_items jsonb,
    created_at timestamp with time zone DEFAULT clock_timestamp()
);


--
-- Name: adjustment_history adjustment_history_adjustment_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adjustment_history
    ADD CONSTRAINT adjustment_history_adjustment_id_version_key UNIQUE (adjustment_id, version);


--
-- Name: adjustment_history adjustment_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adjustment_history
    ADD CONSTRAINT adjustment_history_pkey PRIMARY KEY (id);


--
-- Name: adjustment_operations adjustment_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adjustment_operations
    ADD CONSTRAINT adjustment_operations_pkey PRIMARY KEY (key);


--
-- Name: confirmations confirmations_actor_id_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_actor_id_operation_key_key UNIQUE (actor_id, operation_key);


--
-- Name: confirmations confirmations_enrollment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_enrollment_id_key UNIQUE (enrollment_id);


--
-- Name: confirmations confirmations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.confirmations
    ADD CONSTRAINT confirmations_pkey PRIMARY KEY (id);


--
-- Name: demo_import_rows demo_import_rows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_import_rows
    ADD CONSTRAINT demo_import_rows_pkey PRIMARY KEY (source, source_ref);


--
-- Name: enrollment_adjustments enrollment_adjustments_actor_id_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_adjustments
    ADD CONSTRAINT enrollment_adjustments_actor_id_operation_key_key UNIQUE (actor_id, operation_key);


--
-- Name: enrollment_adjustments enrollment_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_adjustments
    ADD CONSTRAINT enrollment_adjustments_pkey PRIMARY KEY (id);


--
-- Name: enrollment_adjustments enrollment_adjustments_target_seat_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_adjustments
    ADD CONSTRAINT enrollment_adjustments_target_seat_id_key UNIQUE (target_seat_id);


--
-- Name: enrollment_audit enrollment_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_audit
    ADD CONSTRAINT enrollment_audit_pkey PRIMARY KEY (id);


--
-- Name: enrollment_cancellations enrollment_cancellations_enrollment_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_cancellations
    ADD CONSTRAINT enrollment_cancellations_enrollment_id_id_key UNIQUE (enrollment_id, id);


--
-- Name: enrollment_cancellations enrollment_cancellations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_cancellations
    ADD CONSTRAINT enrollment_cancellations_pkey PRIMARY KEY (id);


--
-- Name: enrollment_entitlements enrollment_entitlements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_entitlements
    ADD CONSTRAINT enrollment_entitlements_pkey PRIMARY KEY (enrollment_id);


--
-- Name: enrollment_entitlements enrollment_entitlements_seat_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_entitlements
    ADD CONSTRAINT enrollment_entitlements_seat_id_key UNIQUE (seat_id);


--
-- Name: enrollment_operations enrollment_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_operations
    ADD CONSTRAINT enrollment_operations_pkey PRIMARY KEY (key);


--
-- Name: enrollment_schedule_choices enrollment_schedule_choices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_schedule_choices
    ADD CONSTRAINT enrollment_schedule_choices_pkey PRIMARY KEY (change_id, enrollment_id, change_version);


--
-- Name: enrollment_waitlist enrollment_waitlist_adjustment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_waitlist
    ADD CONSTRAINT enrollment_waitlist_adjustment_id_key UNIQUE (adjustment_id);


--
-- Name: enrollment_waitlist enrollment_waitlist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_waitlist
    ADD CONSTRAINT enrollment_waitlist_pkey PRIMARY KEY (id);


--
-- Name: enrollments enrollments_confirmation_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_confirmation_id_key UNIQUE (confirmation_id);


--
-- Name: enrollments enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_pkey PRIMARY KEY (id);


--
-- Name: erasure_proofs erasure_proofs_evidence_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_evidence_ref_key UNIQUE (evidence_ref);


--
-- Name: erasure_proofs erasure_proofs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_pkey PRIMARY KEY (request_id);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: imported_course_grants imported_course_grants_learner_id_class_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imported_course_grants
    ADD CONSTRAINT imported_course_grants_learner_id_class_id_key UNIQUE (learner_id, class_id);


--
-- Name: imported_course_grants imported_course_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imported_course_grants
    ADD CONSTRAINT imported_course_grants_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: self_registrations self_registrations_browser_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_registrations
    ADD CONSTRAINT self_registrations_browser_key_hash_key UNIQUE (browser_key_hash);


--
-- Name: self_registrations self_registrations_enrollment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_registrations
    ADD CONSTRAINT self_registrations_enrollment_id_key UNIQUE (enrollment_id);


--
-- Name: self_registrations self_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_registrations
    ADD CONSTRAINT self_registrations_pkey PRIMARY KEY (id);


--
-- Name: enrollment_active_learner; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX enrollment_active_learner ON public.enrollments USING btree (learner_id, class_id) WHERE (status = ANY (ARRAY['PENDING_HOLD'::text, 'HELD'::text, 'CONFIRMING'::text, 'CONFIRMED'::text, 'PAYMENT_REVIEW'::text]));


--
-- Name: entitlement_active_learner; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX entitlement_active_learner ON public.enrollment_entitlements USING btree (learner_id, class_id) WHERE (state = 'ACTIVE'::text);


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: one_active_adjustment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX one_active_adjustment ON public.enrollment_adjustments USING btree (enrollment_id) WHERE (state = ANY (ARRAY['REQUESTED'::text, 'APPROVED'::text, 'PREPARED'::text, 'COMMITTING'::text, 'TARGET_COMMITTED'::text, 'APPLIED'::text, 'UNKNOWN'::text]));


--
-- Name: waitlist_active_learner; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX waitlist_active_learner ON public.enrollment_waitlist USING btree (learner_id, class_id) WHERE (status = ANY (ARRAY['WAITING'::text, 'INVITED'::text]));


--
-- Name: confirmations confirmation_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER confirmation_snapshot BEFORE UPDATE ON public.confirmations FOR EACH ROW EXECUTE FUNCTION public.immutable_enrollment_snapshot();


--
-- Name: enrollments enrollment_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER enrollment_snapshot BEFORE UPDATE ON public.enrollments FOR EACH ROW EXECUTE FUNCTION public.immutable_enrollment_snapshot();


--
-- Name: adjustment_history adjustment_history_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adjustment_history
    ADD CONSTRAINT adjustment_history_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.enrollment_adjustments(id);


--
-- Name: adjustment_operations adjustment_operations_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.adjustment_operations
    ADD CONSTRAINT adjustment_operations_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.enrollment_adjustments(id);


--
-- Name: enrollment_adjustments enrollment_adjustments_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_adjustments
    ADD CONSTRAINT enrollment_adjustments_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id);


--
-- Name: enrollment_cancellations enrollment_cancellations_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_cancellations
    ADD CONSTRAINT enrollment_cancellations_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id);


--
-- Name: enrollment_entitlements enrollment_entitlements_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_entitlements
    ADD CONSTRAINT enrollment_entitlements_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id);


--
-- Name: enrollment_operations enrollment_operations_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_operations
    ADD CONSTRAINT enrollment_operations_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id);


--
-- Name: enrollment_schedule_choices enrollment_schedule_choices_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_schedule_choices
    ADD CONSTRAINT enrollment_schedule_choices_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id);


--
-- Name: enrollment_waitlist enrollment_waitlist_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_waitlist
    ADD CONSTRAINT enrollment_waitlist_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.enrollment_adjustments(id);


--
-- Name: enrollment_waitlist enrollment_waitlist_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_waitlist
    ADD CONSTRAINT enrollment_waitlist_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id);


--
-- Name: enrollments enrollments_confirmation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_confirmation_id_fkey FOREIGN KEY (confirmation_id) REFERENCES public.confirmations(id);


--
-- Name: enrollment_entitlements entitlement_adjustment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_entitlements
    ADD CONSTRAINT entitlement_adjustment FOREIGN KEY (adjustment_id) REFERENCES public.enrollment_adjustments(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: enrollment.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0004') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0010_demo_import') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0005_online_checkout') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0005') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: payment
-- =====================================================================
\connect payment
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: immutable_payment_ledger(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_payment_ledger() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Append only payment ledger'; END $$;


--
-- Name: immutable_synthetic_execution(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_synthetic_execution() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Append only synthetic execution'; END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: demo_import_rows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demo_import_rows (
    source text NOT NULL,
    source_ref text NOT NULL,
    batch_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    digest text NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT demo_import_rows_source_check CHECK ((source = 'C12-SYNTHETIC-V1'::text)),
    CONSTRAINT demo_import_rows_status_check CHECK ((status = ANY (ARRAY['APPLIED'::text, 'ROLLED_BACK'::text, 'MANUAL_REVIEW'::text])))
);


--
-- Name: demo_import_manual_review; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.demo_import_manual_review AS
 SELECT source,
    source_ref,
    batch_id,
    branch_id,
    target_id,
    actor_id,
    created_at
   FROM public.demo_import_rows
  WHERE (status = 'MANUAL_REVIEW'::text);


--
-- Name: erasure_proofs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.erasure_proofs (
    request_id uuid NOT NULL,
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    evidence_ref uuid NOT NULL,
    status text NOT NULL,
    code text NOT NULL,
    checked_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT erasure_proofs_status_check CHECK ((status = ANY (ARRAY['DONE'::text, 'NOT_APPLICABLE'::text, 'BLOCKED'::text])))
);


--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: imported_payment_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.imported_payment_history (
    id uuid NOT NULL,
    branch_id uuid NOT NULL,
    document text NOT NULL,
    amount bigint NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    kind text NOT NULL,
    CONSTRAINT imported_payment_history_amount_check CHECK ((amount > 0)),
    CONSTRAINT imported_payment_history_kind_check CHECK ((kind = ANY (ARRAY['RECEIPT'::text, 'REFUND'::text])))
);


--
-- Name: payment_adjustment_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_adjustment_history (
    id uuid NOT NULL,
    adjustment_id uuid NOT NULL,
    version integer NOT NULL,
    action text NOT NULL,
    actor_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_adjustment_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_adjustment_operations (
    key text NOT NULL,
    adjustment_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_adjustments (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    amount_delta bigint NOT NULL,
    refund_mode text,
    source_version integer NOT NULL,
    policy_version text NOT NULL,
    source jsonb NOT NULL,
    status text DEFAULT 'WAITING'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    actor_id uuid NOT NULL,
    actor_session uuid NOT NULL,
    approved_by uuid,
    approved_session uuid,
    execution_by uuid,
    execution_session uuid,
    deadline_at timestamp with time zone NOT NULL,
    receipt_id uuid,
    error_code text,
    correlation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_adjustments_check CHECK (((approved_by IS NULL) OR (approved_by <> actor_id))),
    CONSTRAINT payment_adjustments_check1 CHECK (((approved_by IS NULL) = (approved_session IS NULL))),
    CONSTRAINT payment_adjustments_check2 CHECK (((execution_by IS NULL) = (execution_session IS NULL))),
    CONSTRAINT payment_adjustments_check3 CHECK (((execution_by IS NULL) OR (approved_by IS DISTINCT FROM execution_by))),
    CONSTRAINT payment_adjustments_check4 CHECK (((status <> 'EXECUTED'::text) OR (receipt_id IS NOT NULL))),
    CONSTRAINT payment_adjustments_check5 CHECK (((status <> 'RESERVED'::text) OR (amount_delta < 0))),
    CONSTRAINT payment_adjustments_source_version_check CHECK ((source_version > 0)),
    CONSTRAINT payment_adjustments_status_check CHECK ((status = ANY (ARRAY['WAITING'::text, 'AUTHORIZED'::text, 'RESERVED'::text, 'UNKNOWN'::text, 'EXECUTED'::text, 'FAILED'::text, 'REVOKED'::text]))),
    CONSTRAINT payment_adjustments_version_check CHECK ((version > 0))
);


--
-- Name: payment_allocations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_allocations (
    ledger_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    amount bigint NOT NULL,
    CONSTRAINT payment_allocations_amount_check CHECK ((amount > 0))
);


--
-- Name: payment_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_audit (
    id uuid NOT NULL,
    target_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    correlation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_closures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_closures (
    enrollment_id uuid NOT NULL,
    reason text NOT NULL,
    job_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_closures_reason_check CHECK ((reason = ANY (ARRAY['EXPIRE'::text, 'CANCEL'::text, 'FAILED'::text])))
);


--
-- Name: payment_invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_invoices (
    id uuid NOT NULL,
    payment_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    payload jsonb NOT NULL,
    amount bigint NOT NULL,
    operation_key uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_invoices_amount_check CHECK ((amount > 0))
);


--
-- Name: payment_ledger; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_ledger (
    id uuid NOT NULL,
    provider text NOT NULL,
    account text NOT NULL,
    transaction_id text NOT NULL,
    payload jsonb NOT NULL,
    amount bigint NOT NULL,
    reference text NOT NULL,
    payment_id uuid,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_ledger_amount_check CHECK ((amount > 0))
);


--
-- Name: payment_matches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_matches (
    id uuid NOT NULL,
    payment_id uuid NOT NULL,
    ledger_id uuid NOT NULL,
    amount bigint NOT NULL,
    late boolean NOT NULL,
    event_id uuid NOT NULL,
    context_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_operations (
    key text NOT NULL,
    enrollment_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb NOT NULL
);


--
-- Name: payment_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_requests (
    id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    snapshot jsonb NOT NULL,
    amount_due bigint NOT NULL,
    reference text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    operation_key text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_requests_amount_due_check CHECK ((amount_due > 0)),
    CONSTRAINT payment_requests_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'EXPIRED'::text, 'CANCELLED'::text, 'SETTLED'::text, 'REVIEW'::text])))
);


--
-- Name: payment_review_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_review_decisions (
    id uuid NOT NULL,
    review_id uuid NOT NULL,
    version integer NOT NULL,
    payload jsonb NOT NULL,
    proposed_by uuid NOT NULL,
    approved_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_review_proposals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_review_proposals (
    id uuid NOT NULL,
    review_id uuid NOT NULL,
    version integer NOT NULL,
    payload jsonb NOT NULL,
    actor_id uuid NOT NULL,
    session_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_reviews (
    id uuid NOT NULL,
    payment_id uuid,
    ledger_id uuid,
    branch_id uuid,
    owner_id uuid NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    deadline_at timestamp with time zone DEFAULT (now() + '24:00:00'::interval) NOT NULL,
    extended boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    proposed_by uuid,
    proposed_session uuid,
    decision jsonb,
    approved_by uuid,
    approved_session uuid,
    CONSTRAINT payment_reviews_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'ESCALATED'::text, 'EXTENDED'::text, 'REFUND_PENDING'::text, 'EXCESS_PENDING'::text])))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: synthetic_payment_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.synthetic_payment_executions (
    id uuid NOT NULL,
    adjustment_id uuid NOT NULL,
    direction text NOT NULL,
    amount bigint NOT NULL,
    adapter text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT synthetic_payment_executions_adapter_check CHECK ((adapter = 'SYNTHETIC'::text)),
    CONSTRAINT synthetic_payment_executions_amount_check CHECK ((amount >= 0)),
    CONSTRAINT synthetic_payment_executions_check CHECK (((amount = 0) = (direction = 'ZERO'::text))),
    CONSTRAINT synthetic_payment_executions_direction_check CHECK ((direction = ANY (ARRAY['REFUND'::text, 'CHARGE'::text, 'ZERO'::text, 'REVERSAL'::text])))
);


--
-- Name: demo_import_rows demo_import_rows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demo_import_rows
    ADD CONSTRAINT demo_import_rows_pkey PRIMARY KEY (source, source_ref);


--
-- Name: erasure_proofs erasure_proofs_evidence_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_evidence_ref_key UNIQUE (evidence_ref);


--
-- Name: erasure_proofs erasure_proofs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_pkey PRIMARY KEY (request_id);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: imported_payment_history imported_payment_history_document_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imported_payment_history
    ADD CONSTRAINT imported_payment_history_document_key UNIQUE (document);


--
-- Name: imported_payment_history imported_payment_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imported_payment_history
    ADD CONSTRAINT imported_payment_history_pkey PRIMARY KEY (id);


--
-- Name: payment_adjustment_history payment_adjustment_history_adjustment_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustment_history
    ADD CONSTRAINT payment_adjustment_history_adjustment_id_version_key UNIQUE (adjustment_id, version);


--
-- Name: payment_adjustment_history payment_adjustment_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustment_history
    ADD CONSTRAINT payment_adjustment_history_pkey PRIMARY KEY (id);


--
-- Name: payment_adjustment_operations payment_adjustment_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustment_operations
    ADD CONSTRAINT payment_adjustment_operations_pkey PRIMARY KEY (key);


--
-- Name: payment_adjustments payment_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustments
    ADD CONSTRAINT payment_adjustments_pkey PRIMARY KEY (id);


--
-- Name: payment_allocations payment_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT payment_allocations_pkey PRIMARY KEY (ledger_id, payment_id);


--
-- Name: payment_audit payment_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_audit
    ADD CONSTRAINT payment_audit_pkey PRIMARY KEY (id);


--
-- Name: payment_closures payment_closures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_closures
    ADD CONSTRAINT payment_closures_pkey PRIMARY KEY (enrollment_id);


--
-- Name: payment_invoices payment_invoices_actor_id_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_invoices
    ADD CONSTRAINT payment_invoices_actor_id_operation_key_key UNIQUE (actor_id, operation_key);


--
-- Name: payment_invoices payment_invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_invoices
    ADD CONSTRAINT payment_invoices_pkey PRIMARY KEY (id);


--
-- Name: payment_ledger payment_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_ledger
    ADD CONSTRAINT payment_ledger_pkey PRIMARY KEY (id);


--
-- Name: payment_ledger payment_ledger_provider_account_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_ledger
    ADD CONSTRAINT payment_ledger_provider_account_transaction_id_key UNIQUE (provider, account, transaction_id);


--
-- Name: payment_matches payment_matches_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_matches
    ADD CONSTRAINT payment_matches_payment_id_key UNIQUE (payment_id);


--
-- Name: payment_matches payment_matches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_matches
    ADD CONSTRAINT payment_matches_pkey PRIMARY KEY (id);


--
-- Name: payment_operations payment_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_operations
    ADD CONSTRAINT payment_operations_pkey PRIMARY KEY (key);


--
-- Name: payment_requests payment_requests_enrollment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_requests
    ADD CONSTRAINT payment_requests_enrollment_id_key UNIQUE (enrollment_id);


--
-- Name: payment_requests payment_requests_operation_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_requests
    ADD CONSTRAINT payment_requests_operation_key_key UNIQUE (operation_key);


--
-- Name: payment_requests payment_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_requests
    ADD CONSTRAINT payment_requests_pkey PRIMARY KEY (id);


--
-- Name: payment_requests payment_requests_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_requests
    ADD CONSTRAINT payment_requests_reference_key UNIQUE (reference);


--
-- Name: payment_review_decisions payment_review_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_review_decisions
    ADD CONSTRAINT payment_review_decisions_pkey PRIMARY KEY (id);


--
-- Name: payment_review_decisions payment_review_decisions_review_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_review_decisions
    ADD CONSTRAINT payment_review_decisions_review_id_version_key UNIQUE (review_id, version);


--
-- Name: payment_review_proposals payment_review_proposals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_review_proposals
    ADD CONSTRAINT payment_review_proposals_pkey PRIMARY KEY (id);


--
-- Name: payment_review_proposals payment_review_proposals_review_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_review_proposals
    ADD CONSTRAINT payment_review_proposals_review_id_version_key UNIQUE (review_id, version);


--
-- Name: payment_reviews payment_reviews_ledger_id_payment_id_reason_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reviews
    ADD CONSTRAINT payment_reviews_ledger_id_payment_id_reason_key UNIQUE NULLS NOT DISTINCT (ledger_id, payment_id, reason);


--
-- Name: payment_reviews payment_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reviews
    ADD CONSTRAINT payment_reviews_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: synthetic_payment_executions synthetic_payment_executions_adjustment_id_direction_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.synthetic_payment_executions
    ADD CONSTRAINT synthetic_payment_executions_adjustment_id_direction_key UNIQUE (adjustment_id, direction);


--
-- Name: synthetic_payment_executions synthetic_payment_executions_adjustment_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.synthetic_payment_executions
    ADD CONSTRAINT synthetic_payment_executions_adjustment_id_id_key UNIQUE (adjustment_id, id);


--
-- Name: synthetic_payment_executions synthetic_payment_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.synthetic_payment_executions
    ADD CONSTRAINT synthetic_payment_executions_pkey PRIMARY KEY (id);


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: payment_allocations_payment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_allocations_payment_idx ON public.payment_allocations USING btree (payment_id);


--
-- Name: payment_requests_online_checkout_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_requests_online_checkout_idx ON public.payment_requests USING btree ((((snapshot -> 'onlineCheckout'::text) ->> 'id'::text))) WHERE (snapshot ? 'onlineCheckout'::text);


--
-- Name: payment_ledger payment_ledger_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_ledger_immutable BEFORE DELETE OR UPDATE ON public.payment_ledger FOR EACH ROW EXECUTE FUNCTION public.immutable_payment_ledger();


--
-- Name: synthetic_payment_executions synthetic_execution_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER synthetic_execution_immutable BEFORE DELETE OR UPDATE ON public.synthetic_payment_executions FOR EACH ROW EXECUTE FUNCTION public.immutable_synthetic_execution();


--
-- Name: payment_adjustments payment_adapter_receipt; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustments
    ADD CONSTRAINT payment_adapter_receipt FOREIGN KEY (id, receipt_id) REFERENCES public.synthetic_payment_executions(adjustment_id, id);


--
-- Name: payment_adjustment_history payment_adjustment_history_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustment_history
    ADD CONSTRAINT payment_adjustment_history_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.payment_adjustments(id);


--
-- Name: payment_adjustment_operations payment_adjustment_operations_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustment_operations
    ADD CONSTRAINT payment_adjustment_operations_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.payment_adjustments(id);


--
-- Name: payment_adjustments payment_adjustments_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_adjustments
    ADD CONSTRAINT payment_adjustments_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment_requests(id);


--
-- Name: payment_allocations payment_allocations_ledger_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT payment_allocations_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.payment_ledger(id);


--
-- Name: payment_allocations payment_allocations_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT payment_allocations_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment_requests(id);


--
-- Name: payment_invoices payment_invoices_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_invoices
    ADD CONSTRAINT payment_invoices_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment_requests(id);


--
-- Name: payment_ledger payment_ledger_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_ledger
    ADD CONSTRAINT payment_ledger_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment_requests(id);


--
-- Name: payment_matches payment_matches_ledger_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_matches
    ADD CONSTRAINT payment_matches_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.payment_ledger(id);


--
-- Name: payment_matches payment_matches_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_matches
    ADD CONSTRAINT payment_matches_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment_requests(id);


--
-- Name: payment_review_decisions payment_review_decisions_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_review_decisions
    ADD CONSTRAINT payment_review_decisions_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.payment_reviews(id);


--
-- Name: payment_review_proposals payment_review_proposals_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_review_proposals
    ADD CONSTRAINT payment_review_proposals_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.payment_reviews(id);


--
-- Name: payment_reviews payment_reviews_ledger_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reviews
    ADD CONSTRAINT payment_reviews_ledger_id_fkey FOREIGN KEY (ledger_id) REFERENCES public.payment_ledger(id);


--
-- Name: payment_reviews payment_reviews_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_reviews
    ADD CONSTRAINT payment_reviews_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payment_requests(id);


--
-- Name: synthetic_payment_executions synthetic_payment_executions_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.synthetic_payment_executions
    ADD CONSTRAINT synthetic_payment_executions_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.payment_adjustments(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: payment.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0010_demo_import') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0011_excess_review') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0012_online_checkout') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: notification
-- =====================================================================
\connect notification
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: immutable_notification_receipt(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_notification_receipt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Append only delivery receipt'; END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: notification_adapter_faults; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_adapter_faults (
    intent_id uuid NOT NULL,
    mode text NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT notification_adapter_faults_mode_check CHECK ((mode = ANY (ARRAY['REJECT'::text, 'TIMEOUT_BEFORE'::text, 'TIMEOUT_AFTER'::text, 'UNKNOWN_NO_LOOKUP'::text])))
);


--
-- Name: notification_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_attempts (
    id uuid NOT NULL,
    intent_id uuid NOT NULL,
    number integer NOT NULL,
    job_id uuid NOT NULL,
    outcome text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: notification_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_audit (
    id uuid NOT NULL,
    intent_id uuid NOT NULL,
    action text NOT NULL,
    actor_id uuid NOT NULL,
    correlation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: notification_class_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_class_versions (
    class_id uuid NOT NULL,
    version integer NOT NULL,
    CONSTRAINT notification_class_versions_version_check CHECK ((version > 0))
);


--
-- Name: notification_intents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_intents (
    id uuid NOT NULL,
    dedup_key text NOT NULL,
    enrollment_id uuid,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    class_id uuid,
    template text NOT NULL,
    source_version integer NOT NULL,
    source_event_id uuid,
    challenge_id uuid,
    session_starts_at timestamp with time zone,
    correlation_id text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    due_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    expires_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    receipt_id uuid,
    owner_id uuid NOT NULL,
    error_code text,
    event_id uuid,
    context_id uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT notification_intents_source_version_check CHECK ((source_version > 0)),
    CONSTRAINT notification_intents_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'WAITING'::text, 'SENT'::text, 'SUPERSEDED'::text, 'FAILED'::text, 'UNKNOWN'::text]))),
    CONSTRAINT notification_intents_template_check CHECK ((template = ANY (ARRAY['ENROLLMENT_CONFIRMED'::text, 'CLASS_CHANGED'::text, 'ENTITLEMENT_CHANGED'::text, 'REMINDER'::text, 'OTP'::text])))
);


--
-- Name: notification_mailbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_mailbox (
    id uuid NOT NULL,
    intent_id uuid NOT NULL,
    recipient text NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    adapter text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT notification_mailbox_adapter_check CHECK ((adapter = 'SYNTHETIC_LOCAL_MAILBOX'::text))
);


--
-- Name: notification_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_memberships (
    enrollment_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    class_id uuid NOT NULL,
    entitlement_version integer NOT NULL,
    state text NOT NULL,
    CONSTRAINT notification_memberships_entitlement_version_check CHECK ((entitlement_version > 0)),
    CONSTRAINT notification_memberships_state_check CHECK ((state = ANY (ARRAY['ACTIVE'::text, 'SUSPENDED'::text, 'CANCELLED'::text])))
);


--
-- Name: notification_portal_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_portal_messages (
    id uuid NOT NULL,
    intent_id uuid NOT NULL,
    learner_id uuid NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    read_at timestamp with time zone
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: notification_adapter_faults notification_adapter_faults_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_adapter_faults
    ADD CONSTRAINT notification_adapter_faults_pkey PRIMARY KEY (intent_id);


--
-- Name: notification_attempts notification_attempts_intent_id_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_attempts
    ADD CONSTRAINT notification_attempts_intent_id_number_key UNIQUE (intent_id, number);


--
-- Name: notification_attempts notification_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_attempts
    ADD CONSTRAINT notification_attempts_pkey PRIMARY KEY (id);


--
-- Name: notification_audit notification_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_audit
    ADD CONSTRAINT notification_audit_pkey PRIMARY KEY (id);


--
-- Name: notification_class_versions notification_class_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_class_versions
    ADD CONSTRAINT notification_class_versions_pkey PRIMARY KEY (class_id);


--
-- Name: notification_intents notification_intents_challenge_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_intents
    ADD CONSTRAINT notification_intents_challenge_id_key UNIQUE (challenge_id);


--
-- Name: notification_intents notification_intents_dedup_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_intents
    ADD CONSTRAINT notification_intents_dedup_key_key UNIQUE (dedup_key);


--
-- Name: notification_intents notification_intents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_intents
    ADD CONSTRAINT notification_intents_pkey PRIMARY KEY (id);


--
-- Name: notification_mailbox notification_mailbox_intent_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_mailbox
    ADD CONSTRAINT notification_mailbox_intent_id_key UNIQUE (intent_id);


--
-- Name: notification_mailbox notification_mailbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_mailbox
    ADD CONSTRAINT notification_mailbox_pkey PRIMARY KEY (id);


--
-- Name: notification_memberships notification_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_memberships
    ADD CONSTRAINT notification_memberships_pkey PRIMARY KEY (enrollment_id);


--
-- Name: notification_portal_messages notification_portal_messages_intent_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_portal_messages
    ADD CONSTRAINT notification_portal_messages_intent_id_key UNIQUE (intent_id);


--
-- Name: notification_portal_messages notification_portal_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_portal_messages
    ADD CONSTRAINT notification_portal_messages_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: notification_class_members; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_class_members ON public.notification_memberships USING btree (class_id, branch_id);


--
-- Name: notification_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_due ON public.notification_intents USING btree (due_at, id) WHERE ((event_id IS NULL) AND (template <> 'OTP'::text));


--
-- Name: notification_mailbox notification_mailbox_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER notification_mailbox_immutable BEFORE DELETE OR UPDATE ON public.notification_mailbox FOR EACH ROW EXECUTE FUNCTION public.immutable_notification_receipt();


--
-- Name: notification_adapter_faults notification_adapter_faults_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_adapter_faults
    ADD CONSTRAINT notification_adapter_faults_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.notification_intents(id);


--
-- Name: notification_attempts notification_attempts_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_attempts
    ADD CONSTRAINT notification_attempts_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.notification_intents(id);


--
-- Name: notification_mailbox notification_mailbox_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_mailbox
    ADD CONSTRAINT notification_mailbox_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.notification_intents(id);


--
-- Name: notification_portal_messages notification_portal_messages_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_portal_messages
    ADD CONSTRAINT notification_portal_messages_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.notification_intents(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: notification.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: automation_bridge
-- =====================================================================
\connect automation_bridge
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: automation_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.automation_audit (
    id uuid NOT NULL,
    job_id uuid NOT NULL,
    action text NOT NULL,
    actor_id text NOT NULL,
    reason text,
    attempt integer NOT NULL,
    version integer NOT NULL,
    correlation_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: automation_incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.automation_incidents (
    job_id uuid NOT NULL,
    failed_at timestamp with time zone NOT NULL,
    failed_step text NOT NULL,
    failed_attempt integer NOT NULL,
    error_code text,
    owner_role text DEFAULT 'center_director'::text NOT NULL,
    alerted_at timestamp with time zone,
    CONSTRAINT automation_incidents_owner_role_check CHECK ((owner_role = 'center_director'::text))
);


--
-- Name: automation_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.automation_jobs (
    id uuid NOT NULL,
    event_id uuid NOT NULL,
    correlation_id text NOT NULL,
    causation_id uuid,
    workflow_id text NOT NULL,
    workflow_version integer NOT NULL,
    input_schema_version integer NOT NULL,
    entity jsonb NOT NULL,
    context_ref text NOT NULL,
    input_ref text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    step text DEFAULT 'start'::text NOT NULL,
    attempt integer DEFAULT 0 NOT NULL,
    failure_count integer DEFAULT 0 NOT NULL,
    replay_count integer DEFAULT 0 NOT NULL,
    lease_token uuid,
    lease_owner text,
    lease_expires_at timestamp with time zone,
    operation_refs jsonb DEFAULT '[]'::jsonb NOT NULL,
    wait_for jsonb,
    deadline_at timestamp with time zone,
    wake_event_id uuid,
    wake_reason text,
    next_attempt_at timestamp with time zone,
    result_ref text,
    error_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT automation_jobs_check CHECK (((status = 'RUNNING'::text) = ((lease_token IS NOT NULL) AND (lease_owner IS NOT NULL) AND (lease_expires_at IS NOT NULL)))),
    CONSTRAINT automation_jobs_input_schema_version_check CHECK ((input_schema_version = 1)),
    CONSTRAINT automation_jobs_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'RUNNING'::text, 'WAITING'::text, 'RETRY'::text, 'DONE'::text, 'DEAD'::text]))),
    CONSTRAINT automation_jobs_wake_reason_check CHECK ((wake_reason = ANY (ARRAY['EVENT'::text, 'DEADLINE'::text]))),
    CONSTRAINT automation_jobs_workflow_version_check CHECK ((workflow_version > 0))
);


--
-- Name: automation_wakeups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.automation_wakeups (
    job_id uuid NOT NULL,
    event_id uuid NOT NULL
);


--
-- Name: event_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_inbox (
    consumer text NOT NULL,
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_inbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text])))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    id uuid NOT NULL,
    event jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    last_error text,
    CONSTRAINT event_outbox_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DEAD'::text])))
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: automation_audit automation_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_audit
    ADD CONSTRAINT automation_audit_pkey PRIMARY KEY (id);


--
-- Name: automation_incidents automation_incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_incidents
    ADD CONSTRAINT automation_incidents_pkey PRIMARY KEY (job_id);


--
-- Name: automation_jobs automation_jobs_event_id_workflow_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_jobs
    ADD CONSTRAINT automation_jobs_event_id_workflow_id_key UNIQUE (event_id, workflow_id);


--
-- Name: automation_jobs automation_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_jobs
    ADD CONSTRAINT automation_jobs_pkey PRIMARY KEY (id);


--
-- Name: automation_wakeups automation_wakeups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_wakeups
    ADD CONSTRAINT automation_wakeups_pkey PRIMARY KEY (job_id, event_id);


--
-- Name: event_inbox event_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_inbox
    ADD CONSTRAINT event_inbox_pkey PRIMARY KEY (consumer, id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: automation_audit_job; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX automation_audit_job ON public.automation_audit USING btree (job_id, created_at);


--
-- Name: automation_incidents_unalerted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX automation_incidents_unalerted ON public.automation_incidents USING btree (failed_at, job_id) WHERE (alerted_at IS NULL);


--
-- Name: automation_jobs_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX automation_jobs_due ON public.automation_jobs USING btree (status, next_attempt_at, created_at);


--
-- Name: event_inbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_inbox_pending ON public.event_inbox USING btree (consumer, next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: event_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending ON public.event_outbox USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: automation_audit automation_audit_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_audit
    ADD CONSTRAINT automation_audit_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.automation_jobs(id);


--
-- Name: automation_incidents automation_incidents_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_incidents
    ADD CONSTRAINT automation_incidents_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.automation_jobs(id);


--
-- Name: automation_wakeups automation_wakeups_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_wakeups
    ADD CONSTRAINT automation_wakeups_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.automation_jobs(id);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: automation_bridge.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: reporting
-- =====================================================================
\connect reporting
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: erasure_proofs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.erasure_proofs (
    request_id uuid NOT NULL,
    person_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    evidence_ref uuid NOT NULL,
    status text NOT NULL,
    code text NOT NULL,
    checked_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT erasure_proofs_status_check CHECK ((status = ANY (ARRAY['DONE'::text, 'NOT_APPLICABLE'::text, 'BLOCKED'::text])))
);


--
-- Name: report_daily; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_daily (
    day date NOT NULL,
    branch_key text NOT NULL,
    confirmed bigint DEFAULT 0 NOT NULL,
    received bigint DEFAULT 0 NOT NULL,
    refunded bigint DEFAULT 0 NOT NULL,
    leads bigint,
    audit_writes bigint,
    capacity bigint,
    seats bigint,
    conversations bigint,
    responses bigint,
    response_ms bigint,
    ai_replies bigint,
    CONSTRAINT report_daily_confirmed_check CHECK ((confirmed >= 0)),
    CONSTRAINT report_daily_received_check CHECK ((received >= 0)),
    CONSTRAINT report_daily_refunded_check CHECK ((refunded >= 0))
);


--
-- Name: report_day_checkpoints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_day_checkpoints (
    day date NOT NULL,
    projected_at timestamp with time zone NOT NULL
);


--
-- Name: report_event_checkpoints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_event_checkpoints (
    event_id uuid NOT NULL,
    day date NOT NULL,
    projected_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL
);


--
-- Name: erasure_proofs erasure_proofs_evidence_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_evidence_ref_key UNIQUE (evidence_ref);


--
-- Name: erasure_proofs erasure_proofs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.erasure_proofs
    ADD CONSTRAINT erasure_proofs_pkey PRIMARY KEY (request_id);


--
-- Name: report_daily report_daily_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_daily
    ADD CONSTRAINT report_daily_pkey PRIMARY KEY (day, branch_key);


--
-- Name: report_day_checkpoints report_day_checkpoints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_day_checkpoints
    ADD CONSTRAINT report_day_checkpoints_pkey PRIMARY KEY (day);


--
-- Name: report_event_checkpoints report_event_checkpoints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_event_checkpoints
    ADD CONSTRAINT report_event_checkpoints_pkey PRIMARY KEY (event_id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- PostgreSQL database dump complete
--



-- Schema migration tracking seed: reporting.schema_migrations
SET search_path TO public;
--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.schema_migrations (version) VALUES ('0001') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0002') ON CONFLICT DO NOTHING;
INSERT INTO public.schema_migrations (version) VALUES ('0003_activity') ON CONFLICT DO NOTHING;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- DATABASE: n8n
-- =====================================================================
\connect n8n
CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.11 (Debian 17.11-1.pgdg12+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg12+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path TO '';
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: increment_workflow_version(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.increment_workflow_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
			BEGIN
				IF NEW."versionCounter" IS NOT DISTINCT FROM OLD."versionCounter"
					AND (NEW."nodes"::text IS DISTINCT FROM OLD."nodes"::text
						OR NEW."settings"::text IS DISTINCT FROM OLD."settings"::text) THEN
					NEW."versionCounter" = OLD."versionCounter" + 1;
				END IF;
				RETURN NEW;
			END;
			$$;


--
-- Name: prevent_deployment_key_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_deployment_key_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
			BEGIN
				RAISE EXCEPTION 'Deployment keys must not be deleted';
			END;
			$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activity_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_event (
    id integer NOT NULL,
    category character varying(32) NOT NULL,
    action character varying(64) NOT NULL,
    "typeVersion" integer DEFAULT 1 NOT NULL,
    "userId" uuid,
    "projectId" character varying(36) NOT NULL,
    "resourceType" character varying(32),
    "resourceId" character varying(36),
    "resourceName" text,
    data json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN activity_event.category; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event.category IS 'Kind of happening, not kind of resource — see ActivityEventCategory in @n8n/db. The unit a reader caps and collapses by: workflow, credential. Executions are absent on purpose; execution_entity already records and indexes them';


--
-- Name: COLUMN activity_event.action; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event.action IS 'What happened, as a verb: created, saved, published, unpublished, deleted, archived, unarchived, version-updated';


--
-- Name: COLUMN activity_event."typeVersion"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event."typeVersion" IS 'Schema version of `data` for this category/action pair';


--
-- Name: COLUMN activity_event."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event."userId" IS 'Who acted. Never NULL on insert — every event carries a user. Goes NULL when that user is deleted';


--
-- Name: COLUMN activity_event."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event."projectId" IS 'The access boundary; every read filters on it, so an entry without a project could never be shown and is not worth writing';


--
-- Name: COLUMN activity_event."resourceType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event."resourceType" IS 'What `resourceId` points at; see ActivityResourceType in @n8n/db. NULL when an entry is about the instance rather than a resource';


--
-- Name: COLUMN activity_event."resourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event."resourceId" IS 'Id of the resource, for fetching the full record. No FK: entries outlive it';


--
-- Name: COLUMN activity_event."resourceName"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event."resourceName" IS 'Name at the time of the entry, denormalised so a row reads without a join and survives the resource being deleted. Truncated on write';


--
-- Name: COLUMN activity_event.data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.activity_event.data IS 'Minimal detail that makes an entry meaningful unexpanded (a save node delta, and whether the assistant or the user changed it). Size-capped on write; no user ids';


--
-- Name: activity_event_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.activity_event ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.activity_event_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: agent_background_job; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_background_job (
    id character varying(36) NOT NULL,
    kind character varying(16) NOT NULL,
    status character varying(16) NOT NULL,
    "parentAgentId" character varying(36) NOT NULL,
    "parentThreadId" character varying(128) NOT NULL,
    title character varying(255) NOT NULL,
    "subAgentId" character varying(36),
    "childThreadId" character varying(128),
    "childExecutionId" character varying(36),
    "workflowId" character varying(36),
    "timeoutAt" timestamp(3) with time zone,
    result text,
    error text,
    "settledAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "notifiedAt" timestamp(3) with time zone,
    "parentResourceId" character varying(255) NOT NULL,
    "parentPrincipalHash" character varying(64) NOT NULL,
    "pauseRequestId" uuid,
    "sourceExecutionId" character varying(36),
    "planId" uuid,
    "planTaskId" uuid,
    CONSTRAINT "CHK_agent_background_job_kind" CHECK (((kind)::text = ANY ((ARRAY['subagent'::character varying, 'workflow'::character varying])::text[]))),
    CONSTRAINT "CHK_agent_background_job_status" CHECK (((status)::text = ANY ((ARRAY['running'::character varying, 'suspended'::character varying, 'paused'::character varying, 'completed'::character varying, 'failed'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: COLUMN agent_background_job.kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job.kind IS 'What the job tracks: a detached sub-agent run or a workflow execution';


--
-- Name: COLUMN agent_background_job.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job.status IS 'running: child works; suspended: child awaits approval; paused: user stopped the child; completed, failed, cancelled: terminal';


--
-- Name: COLUMN agent_background_job.title; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job.title IS 'Task name or workflow name, echoed in status-check listings';


--
-- Name: COLUMN agent_background_job."subAgentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."subAgentId" IS 'Sub-agent jobs only';


--
-- Name: COLUMN agent_background_job."childThreadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."childThreadId" IS 'Sub-agent jobs only; minted at dispatch, links to agent_execution_threads';


--
-- Name: COLUMN agent_background_job."childExecutionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."childExecutionId" IS 'Workflow jobs only';


--
-- Name: COLUMN agent_background_job."workflowId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."workflowId" IS 'Workflow jobs only; scopes cancellation';


--
-- Name: COLUMN agent_background_job."timeoutAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."timeoutAt" IS 'When reconciliation fails the job as timed out; NULL means no timeout';


--
-- Name: COLUMN agent_background_job.result; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job.result IS 'Final answer of a settled sub-agent job';


--
-- Name: COLUMN agent_background_job."notifiedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."notifiedAt" IS 'Time when the parent received the latest result or approval request';


--
-- Name: COLUMN agent_background_job."parentResourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."parentResourceId" IS 'Memory resource of the parent agent run';


--
-- Name: COLUMN agent_background_job."parentPrincipalHash"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."parentPrincipalHash" IS 'Sandbox principal hash of the parent agent run';


--
-- Name: COLUMN agent_background_job."pauseRequestId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."pauseRequestId" IS 'Groups jobs stopped by one user request';


--
-- Name: COLUMN agent_background_job."sourceExecutionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."sourceExecutionId" IS 'Execution that dispatched this job';


--
-- Name: COLUMN agent_background_job."planId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."planId" IS 'Plan that owns this work';


--
-- Name: COLUMN agent_background_job."planTaskId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_background_job."planTaskId" IS 'Task ID in the saved plan document';


--
-- Name: agent_budget_applied_call; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_budget_applied_call (
    "callId" uuid NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agent_budget_applied_call."callId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_budget_applied_call."callId" IS 'Model call id. A second insert of the same id does not add spend.';


--
-- Name: COLUMN agent_budget_applied_call."createdAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_budget_applied_call."createdAt" IS 'Time this call id was stored. A later prune can delete old rows.';


--
-- Name: agent_budget_spend; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_budget_spend (
    key character varying(128) NOT NULL,
    "totalUsd" double precision DEFAULT 0 NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_budget_spend_total_usd_non_negative" CHECK (("totalUsd" >= (0)::double precision))
);


--
-- Name: COLUMN agent_budget_spend.key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_budget_spend.key IS 'Session key is the root thread id. Month key is {agentId}:{YYYY-MM}.';


--
-- Name: COLUMN agent_budget_spend."totalUsd"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_budget_spend."totalUsd" IS 'Running USD estimate for this ledger key. A check rejects a negative total.';


--
-- Name: agent_channel_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_channel_status (
    "agentId" character varying(36) NOT NULL,
    "integrationType" character varying(64) NOT NULL,
    "credentialId" character varying(36) NOT NULL,
    "hostId" character varying(128) NOT NULL,
    status character varying(16) NOT NULL,
    "errorMessage" text,
    attempts integer DEFAULT 0 NOT NULL,
    "backoffUntil" timestamp(3) with time zone,
    "expiresAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_channel_status_status" CHECK (((status)::text = ANY ((ARRAY['connected'::character varying, 'error'::character varying])::text[])))
);


--
-- Name: COLUMN agent_channel_status."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."agentId" IS 'Agent that owns this channel';


--
-- Name: COLUMN agent_channel_status."integrationType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."integrationType" IS 'Chat integration platform for this channel';


--
-- Name: COLUMN agent_channel_status."credentialId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."credentialId" IS 'Credential connection that backs this channel; no FK so a failure is still recordable after the credential is deleted';


--
-- Name: COLUMN agent_channel_status."hostId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."hostId" IS 'Process that observed this; the only writer of this row';


--
-- Name: COLUMN agent_channel_status.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status.status IS 'What this process last observed: connected or error';


--
-- Name: COLUMN agent_channel_status."errorMessage"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."errorMessage" IS 'Why this process could not start the channel; null once it succeeds';


--
-- Name: COLUMN agent_channel_status.attempts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status.attempts IS 'Consecutive failed startup attempts by this process, reset on success';


--
-- Name: COLUMN agent_channel_status."backoffUntil"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."backoffUntil" IS 'Earliest this process should retry; null when there is nothing to retry';


--
-- Name: COLUMN agent_channel_status."expiresAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_channel_status."expiresAt" IS 'When this row stops counting unless its owner refreshes it; null never expires';


--
-- Name: agent_chat_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_chat_attachments (
    id character varying(16) NOT NULL,
    "agentId" character varying(36),
    "projectId" character varying(36) NOT NULL,
    "threadId" character varying(128) NOT NULL,
    "resourceId" character varying(255),
    "binaryDataId" text NOT NULL,
    "fileName" character varying(255) NOT NULL,
    "mimeType" character varying(255) NOT NULL,
    "fileSizeBytes" integer NOT NULL,
    source character varying(32) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agent_chat_attachments.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments.id IS 'Application-generated n8n nano ID';


--
-- Name: COLUMN agent_chat_attachments."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments."agentId" IS 'Agent the attachment was sent to, when persisted (null for inline agents)';


--
-- Name: COLUMN agent_chat_attachments."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments."projectId" IS 'Project owning the conversation; authorization scope for downloads';


--
-- Name: COLUMN agent_chat_attachments."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments."threadId" IS 'Conversation thread the file belongs to';


--
-- Name: COLUMN agent_chat_attachments."resourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments."resourceId" IS 'Per-user scope within the thread (platform user), when known';


--
-- Name: COLUMN agent_chat_attachments."binaryDataId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments."binaryDataId" IS 'Opaque BinaryDataService reference (mode-prefixed, e.g. "filesystem-v2:<uuid>"); not an FK to binary_data, which only has rows in DB storage mode';


--
-- Name: COLUMN agent_chat_attachments."fileSizeBytes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments."fileSizeBytes" IS 'Uploaded file size in bytes';


--
-- Name: COLUMN agent_chat_attachments.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_attachments.source IS 'Surface the file arrived from, e.g. "chat", "slack", "telegram"';


--
-- Name: agent_chat_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_chat_subscriptions (
    "agentId" character varying(36) NOT NULL,
    "integrationType" character varying(64) NOT NULL,
    "credentialId" character varying(255) NOT NULL,
    "threadId" character varying(255) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_chat_subscriptions_integrationType" CHECK ((("integrationType")::text = ANY ((ARRAY['telegram'::character varying, 'slack'::character varying, 'linear'::character varying, 'discord'::character varying, 'teams'::character varying, 'whatsapp'::character varying])::text[])))
);


--
-- Name: COLUMN agent_chat_subscriptions."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_subscriptions."agentId" IS 'Agent that owns this subscription';


--
-- Name: COLUMN agent_chat_subscriptions."integrationType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_subscriptions."integrationType" IS 'Chat integration platform for this subscription';


--
-- Name: COLUMN agent_chat_subscriptions."credentialId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_subscriptions."credentialId" IS 'Credential connection that owns this subscription';


--
-- Name: COLUMN agent_chat_subscriptions."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_chat_subscriptions."threadId" IS 'Platform thread ID the agent is subscribed to';


--
-- Name: agent_checkpoints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_checkpoints (
    "runId" character varying(255) NOT NULL,
    "agentId" character varying(255),
    state text,
    expired boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "threadId" text
);


--
-- Name: COLUMN agent_checkpoints."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_checkpoints."threadId" IS 'SDK thread key from checkpoint state. Execution history is optional.';


--
-- Name: agent_credential_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_credential_dependency (
    "agentId" character varying(36) NOT NULL,
    "credentialId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: agent_eval_dataset; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_eval_dataset (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    description text,
    "agentId" character varying(36) NOT NULL,
    "datasetSource" character varying(32) NOT NULL,
    "datasetRef" json NOT NULL,
    "columnMapping" json,
    "createdById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_eval_dataset_datasetSource" CHECK ((("datasetSource")::text = ANY ((ARRAY['data_table'::character varying, 'google_sheets'::character varying])::text[])))
);


--
-- Name: COLUMN agent_eval_dataset."datasetSource"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_dataset."datasetSource" IS 'Dataset backend the cases are read from';


--
-- Name: COLUMN agent_eval_dataset."datasetRef"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_dataset."datasetRef" IS 'Pointer into the dataset backend (e.g. { dataTableId }); shape varies by datasetSource';


--
-- Name: COLUMN agent_eval_dataset."columnMapping"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_dataset."columnMapping" IS 'Maps dataset columns onto input / expectedOutput / criteria roles';


--
-- Name: agent_eval_rating; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_eval_rating (
    id character varying(36) NOT NULL,
    "resultId" character varying(36) NOT NULL,
    vote character varying(8) NOT NULL,
    comment text,
    correction json,
    "ratedById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_eval_rating_vote" CHECK (((vote)::text = ANY ((ARRAY['up'::character varying, 'down'::character varying])::text[])))
);


--
-- Name: COLUMN agent_eval_rating.vote; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_rating.vote IS 'Human feedback direction';


--
-- Name: COLUMN agent_eval_rating.correction; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_rating.correction IS 'Optional corrected/edited output supplied by the rater';


--
-- Name: agent_eval_result; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_eval_result (
    id character varying(36) NOT NULL,
    "runId" character varying(36) NOT NULL,
    "sourceRowId" character varying(255),
    "runIndex" integer,
    status character varying NOT NULL,
    input json,
    output json,
    "toolCalls" json,
    metrics json,
    "runAt" timestamp(3) with time zone,
    "completedAt" timestamp(3) with time zone,
    "errorCode" character varying(255),
    "errorDetails" json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    verdict json,
    CONSTRAINT "CHK_agent_eval_result_status" CHECK (((status)::text = ANY ((ARRAY['new'::character varying, 'running'::character varying, 'success'::character varying, 'error'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: COLUMN agent_eval_result."sourceRowId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result."sourceRowId" IS 'Origin dataset row id; loose pointer, rows are external and mutable';


--
-- Name: COLUMN agent_eval_result."runIndex"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result."runIndex" IS 'Order of this case within the run';


--
-- Name: COLUMN agent_eval_result.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result.status IS 'Per-case lifecycle';


--
-- Name: COLUMN agent_eval_result.input; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result.input IS 'Snapshot of the case input actually run (row may later change)';


--
-- Name: COLUMN agent_eval_result.output; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result.output IS 'Agent output for this case';


--
-- Name: COLUMN agent_eval_result."toolCalls"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result."toolCalls" IS 'Tool-call timeline captured during the run';


--
-- Name: COLUMN agent_eval_result.metrics; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_result.metrics IS 'Per-case judge scores';


--
-- Name: agent_eval_run; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_eval_run (
    id character varying(36) NOT NULL,
    "datasetId" character varying(36) NOT NULL,
    "agentVersionId" character varying(36),
    status character varying NOT NULL,
    "runAt" timestamp(3) with time zone,
    "completedAt" timestamp(3) with time zone,
    metrics json,
    "errorCode" character varying(255),
    "errorDetails" json,
    "runningInstanceId" character varying(255),
    "cancelRequested" boolean DEFAULT false NOT NULL,
    "createdById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_eval_run_status" CHECK (((status)::text = ANY ((ARRAY['new'::character varying, 'running'::character varying, 'completed'::character varying, 'error'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: COLUMN agent_eval_run."agentVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_run."agentVersionId" IS 'Published agent version under test (agent_history.versionId); loose pointer, no FK so runs survive history pruning. The agent itself comes from the dataset.';


--
-- Name: COLUMN agent_eval_run.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_run.status IS 'Run lifecycle';


--
-- Name: COLUMN agent_eval_run.metrics; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_run.metrics IS 'Aggregated run-level scores';


--
-- Name: COLUMN agent_eval_run."runningInstanceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_run."runningInstanceId" IS 'Main instance executing this run; used to coordinate cancellation';


--
-- Name: COLUMN agent_eval_run."cancelRequested"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_eval_run."cancelRequested" IS 'Fallback cancellation flag polled by the running main';


--
-- Name: agent_execution; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_execution (
    id character varying(36) NOT NULL,
    "threadId" character varying(128) NOT NULL,
    status character varying(16) NOT NULL,
    "startedAt" timestamp(3) with time zone,
    "stoppedAt" timestamp(3) with time zone,
    duration integer DEFAULT 0 NOT NULL,
    "userMessage" text,
    model character varying(255),
    "promptTokens" integer,
    "completionTokens" integer,
    "totalTokens" integer,
    cost double precision,
    timeline json,
    error text,
    "hitlStatus" character varying(16),
    source character varying(32),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "storedAt" character varying(2) DEFAULT 'db'::character varying NOT NULL,
    attachments json,
    "failureSummary" json,
    author json,
    "acceptsSteering" boolean DEFAULT false NOT NULL,
    "finishReason" character varying(32),
    "guardrailCode" character varying(64),
    "cacheReadTokens" integer,
    "cacheWriteTokens" integer,
    "parentExecutionId" character varying(36),
    CONSTRAINT "CHK_agent_execution_hitlStatus" CHECK ((("hitlStatus")::text = ANY ((ARRAY['suspended'::character varying, 'resumed'::character varying])::text[]))),
    CONSTRAINT "CHK_agent_execution_status" CHECK (((status)::text = ANY ((ARRAY['running'::character varying, 'success'::character varying, 'error'::character varying, 'cancelled'::character varying, 'interrupted'::character varying])::text[]))),
    CONSTRAINT "CHK_agent_execution_storedAt" CHECK ((("storedAt")::text = ANY ((ARRAY['db'::character varying, 'fs'::character varying, 's3'::character varying, 'az'::character varying])::text[])))
);


--
-- Name: COLUMN agent_execution.attachments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution.attachments IS 'Metadata of files attached to the user turn ({id, fileName, mimeType, sizeBytes}[]); bytes live in BinaryDataService';


--
-- Name: COLUMN agent_execution."failureSummary"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."failureSummary" IS 'Execution failure projection as {count, latest} for session list queries';


--
-- Name: COLUMN agent_execution.author; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution.author IS 'Chat platform user who wrote the turn as {id, name}; null for runs outside chat integrations';


--
-- Name: COLUMN agent_execution."acceptsSteering"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."acceptsSteering" IS 'Accept input until the runtime closes admission';


--
-- Name: COLUMN agent_execution."finishReason"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."finishReason" IS 'Why the run ended, e.g. stop or guardrail. Null for older runs.';


--
-- Name: COLUMN agent_execution."guardrailCode"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."guardrailCode" IS 'Code of the guardrail that stopped the run, e.g. budget.session.';


--
-- Name: COLUMN agent_execution."cacheReadTokens"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."cacheReadTokens" IS 'Input tokens read from the provider prompt cache. A subset of promptTokens, not added to it';


--
-- Name: COLUMN agent_execution."cacheWriteTokens"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."cacheWriteTokens" IS 'Input tokens written to the provider prompt cache. A subset of promptTokens, not added to it';


--
-- Name: COLUMN agent_execution."parentExecutionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution."parentExecutionId" IS 'Execution of the parent turn that delegated this run. Null for a top-level turn';


--
-- Name: agent_execution_message_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_execution_message_links (
    "executionId" character varying(36) NOT NULL,
    "messageId" character varying(36) NOT NULL,
    direction character varying(6) NOT NULL,
    "position" integer NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_execution_message_links_direction" CHECK (((direction)::text = ANY ((ARRAY['input'::character varying, 'output'::character varying])::text[])))
);


--
-- Name: COLUMN agent_execution_message_links."executionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_message_links."executionId" IS 'Execution that consumed or wrote the message';


--
-- Name: COLUMN agent_execution_message_links."messageId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_message_links."messageId" IS 'Canonical conversation message ID';


--
-- Name: COLUMN agent_execution_message_links.direction; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_message_links.direction IS 'Input consumed by the execution or output written by it';


--
-- Name: COLUMN agent_execution_message_links."position"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_message_links."position" IS 'Input message IDs in consumption order. Steering can add messages to the same execution.';


--
-- Name: agent_execution_threads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_execution_threads (
    id character varying(128) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    "agentName" character varying(255) NOT NULL,
    "projectId" character varying(255) NOT NULL,
    "sessionNumber" integer DEFAULT 0 NOT NULL,
    "totalPromptTokens" integer DEFAULT 0 NOT NULL,
    "totalCompletionTokens" integer DEFAULT 0 NOT NULL,
    "totalCost" double precision DEFAULT 0 NOT NULL,
    "totalDuration" integer DEFAULT 0 NOT NULL,
    title character varying(255),
    emoji character varying(8),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "taskId" character varying(32),
    "taskVersionId" character varying(36),
    "parentThreadId" character varying(128),
    "parentAgentId" character varying(36),
    "ownerId" uuid,
    "accessScope" character varying(16) DEFAULT 'user'::character varying NOT NULL,
    "taskStop" json,
    CONSTRAINT "CHK_agent_execution_threads_accessScope" CHECK ((("accessScope")::text = ANY ((ARRAY['user'::character varying, 'project'::character varying])::text[])))
);


--
-- Name: COLUMN agent_execution_threads."taskId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."taskId" IS 'Published task ID that triggered this session; not an FK because published runs can outlive draft task definition rows';


--
-- Name: COLUMN agent_execution_threads."taskVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."taskVersionId" IS 'Published agent_history version that supplied the task snapshot';


--
-- Name: COLUMN agent_execution_threads."parentThreadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."parentThreadId" IS 'Parent session thread id that delegated this subagent run.';


--
-- Name: COLUMN agent_execution_threads."parentAgentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."parentAgentId" IS 'Saved agent id of the parent that delegated this subagent run.';


--
-- Name: COLUMN agent_execution_threads."ownerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."ownerId" IS 'User who started this private session';


--
-- Name: COLUMN agent_execution_threads."accessScope"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."accessScope" IS 'user: private session; project: shared integration, workflow, or task session';


--
-- Name: COLUMN agent_execution_threads."taskStop"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_execution_threads."taskStop" IS 'Latest task stop boundary and unresolved stop errors';


--
-- Name: agent_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_files (
    id character varying(16) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    "binaryDataId" text,
    "fileName" character varying(255) NOT NULL,
    "mimeType" character varying(255) NOT NULL,
    "fileSizeBytes" integer NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "storedAt" character varying(2) DEFAULT 'db'::character varying NOT NULL,
    "storageKey" text NOT NULL,
    CONSTRAINT "CHK_agent_files_storedAt" CHECK ((("storedAt")::text = ANY ((ARRAY['db'::character varying, 'fs'::character varying, 's3'::character varying, 'az'::character varying])::text[])))
);


--
-- Name: COLUMN agent_files.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_files.id IS 'Application-generated n8n nano ID';


--
-- Name: COLUMN agent_files."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_files."agentId" IS 'Agent that owns this uploaded file';


--
-- Name: COLUMN agent_files."binaryDataId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_files."binaryDataId" IS 'Opaque BinaryDataService reference (mode-prefixed, e.g. "filesystem-v2:<uuid>"); not an FK to binary_data, which only has rows in DB storage mode';


--
-- Name: COLUMN agent_files."fileSizeBytes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_files."fileSizeBytes" IS 'Uploaded file size in bytes';


--
-- Name: COLUMN agent_files."storedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_files."storedAt" IS 'Where the file bytes live: ''db'' (binary_data table), or a blob-storage backend (''fs'', ''s3'', ''az'')';


--
-- Name: COLUMN agent_files."storageKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_files."storageKey" IS 'Key addressing the bytes within storedAt: a binary_data.fileId for db, a byte-store key otherwise. Not a foreign key';


--
-- Name: agent_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_history (
    "versionId" character varying(36) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    schema json,
    tools json,
    skills json,
    "publishedById" uuid,
    author character varying(255) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agent_history.schema; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_history.schema IS 'Frozen snapshot of the published AgentJsonConfig';


--
-- Name: COLUMN agent_history.tools; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_history.tools IS 'Frozen map of `toolId → { code, descriptor }` at publish time';


--
-- Name: COLUMN agent_history.skills; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_history.skills IS 'Frozen map of `skillId → AgentSkill` at publish time';


--
-- Name: agent_message_queue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_message_queue (
    id bigint NOT NULL,
    "threadId" character varying(128) NOT NULL,
    payload json NOT NULL,
    "executionId" character varying(36),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "messageId" character varying(36) NOT NULL,
    "steeringExecutionId" character varying(36),
    "steeringOrder" integer,
    "position" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "CHK_agent_message_queue_steering_pair" CHECK ((("steeringExecutionId" IS NULL) = ("steeringOrder" IS NULL)))
);


--
-- Name: COLUMN agent_message_queue.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue.id IS 'Acceptance order; IDs are not reused';


--
-- Name: COLUMN agent_message_queue.payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue.payload IS 'Dispatch, authorization, and reply context. Input is stored on the message';


--
-- Name: COLUMN agent_message_queue."executionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue."executionId" IS 'Current execution; NULL means pending';


--
-- Name: COLUMN agent_message_queue."messageId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue."messageId" IS 'Canonical input created when the queue accepts it';


--
-- Name: COLUMN agent_message_queue."steeringExecutionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue."steeringExecutionId" IS 'Execution reserved to consume this input';


--
-- Name: COLUMN agent_message_queue."steeringOrder"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue."steeringOrder" IS 'Acceptance order among outstanding steers';


--
-- Name: COLUMN agent_message_queue."position"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_message_queue."position" IS 'Pending turn order within the session';


--
-- Name: agent_message_queue_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.agent_message_queue ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.agent_message_queue_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: agent_plan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_plan (
    id uuid NOT NULL,
    "threadId" character varying(128) NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    "formatVersion" integer NOT NULL,
    data json NOT NULL,
    "closedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_plan_format_version" CHECK (("formatVersion" > 0)),
    CONSTRAINT "CHK_agent_plan_revision" CHECK ((revision > 0))
);


--
-- Name: COLUMN agent_plan.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan.id IS 'Plan ID generated by the caller';


--
-- Name: COLUMN agent_plan."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan."threadId" IS 'Session that owns the plan';


--
-- Name: COLUMN agent_plan.revision; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan.revision IS 'Current document revision';


--
-- Name: COLUMN agent_plan."formatVersion"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan."formatVersion" IS 'Version of the plan JSON format';


--
-- Name: COLUMN agent_plan.data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan.data IS 'Opaque plan document';


--
-- Name: COLUMN agent_plan."closedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan."closedAt" IS 'NULL while the plan is active';


--
-- Name: agent_plan_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_plan_history (
    "planId" uuid NOT NULL,
    revision integer NOT NULL,
    "formatVersion" integer NOT NULL,
    data json NOT NULL,
    "closedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agent_plan_history_format_version" CHECK (("formatVersion" > 0)),
    CONSTRAINT "CHK_agent_plan_history_revision" CHECK ((revision > 0))
);


--
-- Name: COLUMN agent_plan_history."planId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan_history."planId" IS 'Plan that owns this snapshot';


--
-- Name: COLUMN agent_plan_history.revision; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan_history.revision IS 'Document revision captured by this snapshot';


--
-- Name: COLUMN agent_plan_history."formatVersion"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan_history."formatVersion" IS 'Version of the snapshot JSON format';


--
-- Name: COLUMN agent_plan_history.data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan_history.data IS 'Complete plan document after this change';


--
-- Name: COLUMN agent_plan_history."closedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_plan_history."closedAt" IS 'Plan closure time at this revision';


--
-- Name: agent_skill_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_skill_dependency (
    "agentId" character varying(36) NOT NULL,
    "skillId" character varying(36) NOT NULL,
    "skillVersionId" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agent_skill_dependency."skillVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_skill_dependency."skillVersionId" IS 'Set when the agent draft pins a saved version. NULL = follows the latest saved version';


--
-- Name: agent_task_definition; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_task_definition (
    id character varying(32) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    objective text NOT NULL,
    "cronExpression" character varying(128) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    timezone character varying(64)
);


--
-- Name: COLUMN agent_task_definition.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_definition.id IS 'Application-generated task ID referenced from agent JSON config';


--
-- Name: COLUMN agent_task_definition."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_definition."agentId" IS 'Owning agent; task definitions are deleted when the agent is deleted';


--
-- Name: COLUMN agent_task_definition.objective; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_definition.objective IS 'User-authored instruction sent to the agent when this task runs';


--
-- Name: COLUMN agent_task_definition."cronExpression"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_definition."cronExpression" IS 'Cron schedule evaluated using the instance timezone';


--
-- Name: COLUMN agent_task_definition.timezone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_definition.timezone IS 'IANA timezone the cron is evaluated in; null falls back to the instance timezone';


--
-- Name: agent_task_run_lock; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_task_run_lock (
    "agentId" character varying(36) NOT NULL,
    "taskId" character varying(32) NOT NULL,
    "holderId" uuid NOT NULL,
    "heldUntil" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agent_task_run_lock."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_run_lock."agentId" IS 'Published agent whose scheduled task run is locked';


--
-- Name: COLUMN agent_task_run_lock."taskId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_run_lock."taskId" IS 'Published task ID whose scheduled run is locked';


--
-- Name: COLUMN agent_task_run_lock."holderId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_run_lock."holderId" IS 'Ephemeral lock owner token generated by the running main';


--
-- Name: COLUMN agent_task_run_lock."heldUntil"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_run_lock."heldUntil" IS 'Time after which another main can claim this task run lock';


--
-- Name: agent_task_snapshot; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_task_snapshot (
    "versionId" character varying(36) NOT NULL,
    "taskId" character varying(32) NOT NULL,
    enabled boolean NOT NULL,
    name character varying(128) NOT NULL,
    objective text NOT NULL,
    "cronExpression" character varying(128) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    timezone character varying(64)
);


--
-- Name: COLUMN agent_task_snapshot."versionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_snapshot."versionId" IS 'Published agent_history version this task snapshot belongs to';


--
-- Name: COLUMN agent_task_snapshot."taskId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_snapshot."taskId" IS 'Stable task ID referenced from the published agent JSON config';


--
-- Name: COLUMN agent_task_snapshot.enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_snapshot.enabled IS 'Published enabled state for this task at publish time';


--
-- Name: COLUMN agent_task_snapshot.objective; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_snapshot.objective IS 'User-authored instruction sent to the agent when this task runs';


--
-- Name: COLUMN agent_task_snapshot."cronExpression"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_snapshot."cronExpression" IS 'Cron schedule evaluated using the instance timezone';


--
-- Name: COLUMN agent_task_snapshot.timezone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_task_snapshot.timezone IS 'IANA timezone the cron is evaluated in; null falls back to the instance timezone';


--
-- Name: agent_thread_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_thread_grants (
    "threadId" character varying(128) NOT NULL,
    "grantKey" character varying(512) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agent_thread_grants."grantKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agent_thread_grants."grantKey" IS 'JSON tuple: [tool, toolName] or [integration_action, connectionId, action]';


--
-- Name: agent_version_skill_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_version_skill_dependency (
    "agentVersionId" character varying(36) NOT NULL,
    "skillId" character varying(36) NOT NULL,
    "skillVersionId" uuid NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: agent_workflow_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_workflow_dependency (
    "agentId" character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: agents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    "projectId" character varying(255),
    integrations json DEFAULT '[]'::json NOT NULL,
    schema json,
    tools json DEFAULT '{}'::json NOT NULL,
    skills json DEFAULT '{}'::json NOT NULL,
    "versionId" character varying(36),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "activeVersionId" character varying(36),
    "availableInMCP" boolean DEFAULT false NOT NULL,
    "setupCompletedAt" timestamp(3) with time zone,
    revision integer DEFAULT 0 NOT NULL,
    scope character varying(16) DEFAULT 'project'::character varying NOT NULL,
    CONSTRAINT "CHK_agents_scope" CHECK (((scope)::text = ANY ((ARRAY['project'::character varying, 'instance'::character varying])::text[]))),
    CONSTRAINT "CHK_agents_scope_project" CHECK ((((scope)::text = 'instance'::text) = ("projectId" IS NULL)))
);


--
-- Name: COLUMN agents."availableInMCP"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents."availableInMCP" IS 'Whether MCP clients granted agent scopes may operate on this agent';


--
-- Name: COLUMN agents."setupCompletedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents."setupCompletedAt" IS 'When this agent first reached a complete, publishable setup';


--
-- Name: COLUMN agents.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents.scope IS 'project: belongs to projectId; instance: code-defined, belongs to no project (projectId is null)';


--
-- Name: agents_memory_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_memory_entries (
    id character varying(36) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    content text NOT NULL,
    "contentHash" character varying(64) NOT NULL,
    status character varying(16) NOT NULL,
    "supersededBy" character varying(36),
    "embeddingModel" character varying(128),
    embedding json,
    metadata json,
    "lastSeenAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agents_memory_entries_status" CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'superseded'::character varying, 'dropped'::character varying])::text[])))
);


--
-- Name: COLUMN agents_memory_entries."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries."agentId" IS 'Agent that owns this episodic memory entry';


--
-- Name: COLUMN agents_memory_entries."resourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries."resourceId" IS 'agents_resources.id partition used for episodic recall scope';


--
-- Name: COLUMN agents_memory_entries."supersededBy"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries."supersededBy" IS 'Self-reference to replacement memory entry';


--
-- Name: COLUMN agents_memory_entries."embeddingModel"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries."embeddingModel" IS 'Embedding model used to produce embedding';


--
-- Name: COLUMN agents_memory_entries.embedding; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries.embedding IS 'Embedding vector for episodic recall';


--
-- Name: COLUMN agents_memory_entries.metadata; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries.metadata IS 'Optional system metadata for ranking and debugging';


--
-- Name: COLUMN agents_memory_entries."lastSeenAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entries."lastSeenAt" IS 'Last time equivalent content was observed; updatedAt tracks row mutation time';


--
-- Name: agents_memory_entry_candidates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_memory_entry_candidates (
    id character varying(36) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    "threadId" character varying(255) NOT NULL,
    "sourceMessageId" character varying(36),
    "runId" character varying(255) NOT NULL,
    "toolCallId" character varying(255) NOT NULL,
    content text NOT NULL,
    "evidenceText" text NOT NULL,
    kind character varying(32) NOT NULL,
    status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    "attemptCount" smallint DEFAULT 0 NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agents_memory_entry_candidates_status" CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'completed'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: COLUMN agents_memory_entry_candidates."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."agentId" IS 'Agent that owns this episodic memory capture candidate';


--
-- Name: COLUMN agents_memory_entry_candidates."resourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."resourceId" IS 'Resource scope for the eventual episodic memory entry';


--
-- Name: COLUMN agents_memory_entry_candidates."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."threadId" IS 'Conversation thread where the agent flagged this candidate';


--
-- Name: COLUMN agents_memory_entry_candidates."sourceMessageId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."sourceMessageId" IS 'Persisted message that contains the exact source evidence';


--
-- Name: COLUMN agents_memory_entry_candidates."runId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."runId" IS 'Agent run that issued the memory capture tool call';


--
-- Name: COLUMN agents_memory_entry_candidates."toolCallId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."toolCallId" IS 'Model tool-call ID used to make enqueue replay-safe';


--
-- Name: COLUMN agents_memory_entry_candidates.content; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates.content IS 'Agent-proposed durable memory content';


--
-- Name: COLUMN agents_memory_entry_candidates."evidenceText"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."evidenceText" IS 'Redacted exact evidence from the source message';


--
-- Name: COLUMN agents_memory_entry_candidates.kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates.kind IS 'Reason the agent flagged this candidate; see EpisodicMemoryCaptureKind in @n8n/agents';


--
-- Name: COLUMN agents_memory_entry_candidates.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates.status IS 'Candidate processing state';


--
-- Name: COLUMN agents_memory_entry_candidates."attemptCount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_candidates."attemptCount" IS 'Number of failed processing attempts';


--
-- Name: agents_memory_entry_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_memory_entry_locks (
    "agentId" character varying(36) NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    "holderId" character varying(64) NOT NULL,
    "heldUntil" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agents_memory_entry_locks."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_locks."agentId" IS 'Agent that owns this lock';


--
-- Name: COLUMN agents_memory_entry_locks."resourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_locks."resourceId" IS 'agents_resources.id partition locked for episodic indexing';


--
-- Name: COLUMN agents_memory_entry_locks."holderId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_locks."holderId" IS 'Ephemeral background-task lock owner token';


--
-- Name: agents_memory_entry_sources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_memory_entry_sources (
    id character varying(36) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    "memoryEntryId" character varying(36) NOT NULL,
    "observationId" character varying(36),
    "threadId" character varying(255) NOT NULL,
    "evidenceHash" character varying(64) NOT NULL,
    "evidenceText" text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "candidateId" character varying(36),
    CONSTRAINT "CHK_agents_memory_entry_sources_exactly_one_source" CHECK (((("observationId" IS NOT NULL) AND ("candidateId" IS NULL)) OR (("observationId" IS NULL) AND ("candidateId" IS NOT NULL))))
);


--
-- Name: COLUMN agents_memory_entry_sources."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."agentId" IS 'Agent that owns the linked episodic memory entry source';


--
-- Name: COLUMN agents_memory_entry_sources."memoryEntryId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."memoryEntryId" IS 'Episodic memory entry linked to this source evidence';


--
-- Name: COLUMN agents_memory_entry_sources."observationId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."observationId" IS 'Observation-log row used as source evidence';


--
-- Name: COLUMN agents_memory_entry_sources."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."threadId" IS 'Source conversation thread for this evidence';


--
-- Name: COLUMN agents_memory_entry_sources."evidenceHash"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."evidenceHash" IS 'Bounded hash used to deduplicate exact evidence links';


--
-- Name: COLUMN agents_memory_entry_sources."evidenceText"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."evidenceText" IS 'Exact source evidence text, not recall scope';


--
-- Name: COLUMN agents_memory_entry_sources."candidateId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_memory_entry_sources."candidateId" IS 'Capture candidate used as source evidence';


--
-- Name: agents_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_messages (
    id character varying(36) NOT NULL,
    "threadId" character varying(255) NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    role character varying(36) NOT NULL,
    type character varying(36),
    content json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    author json,
    origin json,
    "modelContent" json,
    "modelContextAt" timestamp(3) with time zone
);


--
-- Name: COLUMN agents_messages.author; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_messages.author IS 'Original message author supplied by the chat platform';


--
-- Name: COLUMN agents_messages.origin; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_messages.origin IS 'Source identifiers and transcript visibility. NULL for legacy or SDK-only messages';


--
-- Name: COLUMN agents_messages."modelContent"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_messages."modelContent" IS 'Enriched model input when it differs from the original content';


--
-- Name: COLUMN agents_messages."modelContextAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_messages."modelContextAt" IS 'Runtime ordering timestamp. NULL inputs are excluded from model context';


--
-- Name: agents_observation_cursors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_observation_cursors (
    "agentId" character varying(36) NOT NULL,
    "observationScopeId" character varying(255) NOT NULL,
    "lastObservedMessageId" character varying(36) NOT NULL,
    "lastObservedAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN agents_observation_cursors."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observation_cursors."agentId" IS 'Agent that owns this cursor';


--
-- Name: COLUMN agents_observation_cursors."observationScopeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observation_cursors."observationScopeId" IS 'agents_threads.id source stream checkpointed by this cursor';


--
-- Name: agents_observation_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_observation_locks (
    "agentId" character varying(36) NOT NULL,
    "observationScopeId" character varying(255) NOT NULL,
    "taskKind" character varying(20) NOT NULL,
    "holderId" character varying(64) NOT NULL,
    "heldUntil" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agents_observation_locks_taskKind" CHECK ((("taskKind")::text = ANY ((ARRAY['observer'::character varying, 'reflector'::character varying])::text[])))
);


--
-- Name: COLUMN agents_observation_locks."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observation_locks."agentId" IS 'Agent that owns this lock';


--
-- Name: COLUMN agents_observation_locks."observationScopeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observation_locks."observationScopeId" IS 'agents_threads.id source stream locked for observation tasks';


--
-- Name: COLUMN agents_observation_locks."holderId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observation_locks."holderId" IS 'Ephemeral background-task lock owner token, not a user ID';


--
-- Name: agents_observations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_observations (
    id character varying(36) NOT NULL,
    "agentId" character varying(36) NOT NULL,
    "observationScopeId" character varying(255) NOT NULL,
    marker character varying(16) NOT NULL,
    text text NOT NULL,
    "parentId" character varying(36),
    "tokenCount" integer DEFAULT 0 NOT NULL,
    status character varying(16) NOT NULL,
    "supersededBy" character varying(36),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_agents_observations_marker" CHECK (((marker)::text = ANY ((ARRAY['critical'::character varying, 'important'::character varying, 'info'::character varying, 'completion'::character varying])::text[]))),
    CONSTRAINT "CHK_agents_observations_status" CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'superseded'::character varying, 'dropped'::character varying])::text[])))
);


--
-- Name: COLUMN agents_observations.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observations.id IS 'Application-generated n8n string ID, not a database UUID';


--
-- Name: COLUMN agents_observations."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observations."agentId" IS 'Agent that owns this observation row';


--
-- Name: COLUMN agents_observations."observationScopeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.agents_observations."observationScopeId" IS 'agents_threads.id source stream for this observation log';


--
-- Name: agents_resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_resources (
    id character varying(255) NOT NULL,
    metadata text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: agents_threads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agents_threads (
    id character varying(128) NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    title character varying(255),
    metadata text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: ai_builder_temporary_workflow; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_builder_temporary_workflow (
    "workflowId" character varying(36) NOT NULL,
    "threadId" uuid NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: ai_preference; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_preference (
    id uuid NOT NULL,
    content text NOT NULL,
    "userId" uuid,
    "projectId" character varying(36),
    "createdById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    source character varying(16) NOT NULL,
    CONSTRAINT "CHK_ai_preference_single_target" CHECK ((("userId" IS NULL) OR ("projectId" IS NULL))),
    CONSTRAINT "CHK_ai_preference_source" CHECK (((source)::text = ANY ((ARRAY['ui'::character varying, 'aia'::character varying, 'mcp'::character varying])::text[])))
);


--
-- Name: COLUMN ai_preference.content; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_preference.content IS 'Instruction text injected into AI prompts';


--
-- Name: COLUMN ai_preference."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_preference."userId" IS 'Set for a personal preference. NULL otherwise';


--
-- Name: COLUMN ai_preference."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_preference."projectId" IS 'Set for a project preference. NULL otherwise';


--
-- Name: COLUMN ai_preference."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_preference."createdById" IS 'Author. NULL after the author is deleted';


--
-- Name: COLUMN ai_preference.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.ai_preference.source IS 'Surface that wrote the row: ui (settings), aia (assistant), mcp (client)';


--
-- Name: annotation_tag_entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.annotation_tag_entity (
    id character varying(16) NOT NULL,
    name character varying(24) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: app; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app (
    id uuid NOT NULL,
    name character varying(128) NOT NULL,
    namespace character varying(128) NOT NULL,
    visibility character varying(16) DEFAULT 'project'::character varying NOT NULL,
    "projectId" character varying(36) NOT NULL,
    "draftVersionId" uuid,
    "publishedVersionId" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_app_visibility" CHECK (((visibility)::text = ANY ((ARRAY['public'::character varying, 'project'::character varying, 'instance'::character varying])::text[])))
);


--
-- Name: COLUMN app.namespace; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app.namespace IS 'Unique URL path segment for the app';


--
-- Name: COLUMN app.visibility; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app.visibility IS 'App access: everyone, project members, or instance users';


--
-- Name: COLUMN app."draftVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app."draftVersionId" IS 'Current working app version';


--
-- Name: COLUMN app."publishedVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app."publishedVersionId" IS 'Published app version; null when unpublished';


--
-- Name: app_artifact; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_artifact (
    id integer NOT NULL,
    "appId" uuid NOT NULL,
    "storedAt" character varying(2) NOT NULL,
    "storageKey" text NOT NULL,
    "sizeBytes" integer NOT NULL,
    "uploadStatus" character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_app_artifact_storedAt" CHECK ((("storedAt")::text = ANY ((ARRAY['db'::character varying, 'fs'::character varying, 's3'::character varying, 'az'::character varying])::text[]))),
    CONSTRAINT "CHK_app_artifact_uploadStatus" CHECK ((("uploadStatus")::text = ANY ((ARRAY['pending'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: COLUMN app_artifact."appId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app_artifact."appId" IS 'No foreign key so the owning app ID remains available for cleanup after app deletion.';


--
-- Name: COLUMN app_artifact."storedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app_artifact."storedAt" IS 'Storage backend: database, filesystem, S3, or Azure';


--
-- Name: COLUMN app_artifact."storageKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app_artifact."storageKey" IS 'Reference to the object within its storage backend';


--
-- Name: COLUMN app_artifact."uploadStatus"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app_artifact."uploadStatus" IS 'Upload state: pending or completed';


--
-- Name: app_artifact_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.app_artifact ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.app_artifact_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: app_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_version (
    id uuid NOT NULL,
    "appId" uuid NOT NULL,
    label character varying(255),
    "sourceArtifactId" integer NOT NULL,
    "bundleArtifactId" integer,
    "buildAttempts" integer DEFAULT 0 NOT NULL,
    "buildStatus" character varying(16) DEFAULT 'queued'::character varying NOT NULL,
    "buildStatusUpdatedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_app_version_buildStatus" CHECK ((("buildStatus")::text = ANY ((ARRAY['queued'::character varying, 'running'::character varying, 'succeeded'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: COLUMN app_version."buildStatus"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.app_version."buildStatus" IS 'Build state: queued, running, succeeded, or failed';


--
-- Name: auth_identity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_identity (
    "userId" uuid,
    "providerId" character varying(255) NOT NULL,
    "providerType" character varying(32) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: auth_provider_sync_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_provider_sync_history (
    id integer NOT NULL,
    "providerType" character varying(32) NOT NULL,
    "runMode" text NOT NULL,
    status text NOT NULL,
    "startedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "endedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    scanned integer NOT NULL,
    created integer NOT NULL,
    updated integer NOT NULL,
    disabled integer NOT NULL,
    error text
);


--
-- Name: auth_provider_sync_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.auth_provider_sync_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: auth_provider_sync_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.auth_provider_sync_history_id_seq OWNED BY public.auth_provider_sync_history.id;


--
-- Name: binary_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.binary_data (
    "fileId" uuid NOT NULL,
    "sourceType" character varying(50) NOT NULL,
    "sourceId" character varying(255) NOT NULL,
    data bytea NOT NULL,
    "mimeType" character varying(255),
    "fileName" character varying(255),
    "fileSize" integer NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN binary_data."sourceType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.binary_data."sourceType" IS 'Source the file belongs to, e.g. ''execution''';


--
-- Name: COLUMN binary_data."sourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.binary_data."sourceId" IS 'ID of the source, e.g. execution ID';


--
-- Name: COLUMN binary_data.data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.binary_data.data IS 'Raw, not base64 encoded';


--
-- Name: COLUMN binary_data."fileSize"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.binary_data."fileSize" IS 'In bytes';


--
-- Name: chat_hub_agent_tools; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_hub_agent_tools (
    "agentId" uuid NOT NULL,
    "toolId" uuid NOT NULL
);


--
-- Name: chat_hub_agents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_hub_agents (
    id uuid NOT NULL,
    name character varying(256) NOT NULL,
    description character varying(512),
    "systemPrompt" text NOT NULL,
    "ownerId" uuid NOT NULL,
    "credentialId" character varying(36),
    provider character varying(16) NOT NULL,
    model character varying(64) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    icon json,
    files json DEFAULT '[]'::json NOT NULL,
    "suggestedPrompts" json DEFAULT '[]'::json NOT NULL
);


--
-- Name: COLUMN chat_hub_agents.provider; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_agents.provider IS 'ChatHubProvider enum: "openai", "anthropic", "google", "n8n"';


--
-- Name: COLUMN chat_hub_agents.model; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_agents.model IS 'Model name used at the respective Model node, ie. "gpt-4"';


--
-- Name: chat_hub_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_hub_messages (
    id uuid NOT NULL,
    "sessionId" uuid NOT NULL,
    "previousMessageId" uuid,
    "revisionOfMessageId" uuid,
    "retryOfMessageId" uuid,
    type character varying(16) NOT NULL,
    name character varying(128) NOT NULL,
    content text NOT NULL,
    provider character varying(16),
    model character varying(256),
    "workflowId" character varying(36),
    "executionId" integer,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "agentId" uuid,
    status character varying(16) DEFAULT 'success'::character varying NOT NULL,
    attachments json
);


--
-- Name: COLUMN chat_hub_messages.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_messages.type IS 'ChatHubMessageType enum: "human", "ai", "system", "tool", "generic"';


--
-- Name: COLUMN chat_hub_messages.provider; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_messages.provider IS 'ChatHubProvider enum: "openai", "anthropic", "google", "n8n"';


--
-- Name: COLUMN chat_hub_messages.model; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_messages.model IS 'Model name used at the respective Model node, ie. "gpt-4"';


--
-- Name: COLUMN chat_hub_messages."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_messages."agentId" IS 'ID of the custom agent (if provider is "custom-agent")';


--
-- Name: COLUMN chat_hub_messages.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_messages.status IS 'ChatHubMessageStatus enum, eg. "success", "error", "running", "cancelled"';


--
-- Name: COLUMN chat_hub_messages.attachments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_messages.attachments IS 'File attachments for the message (if any), stored as JSON. Files are stored as base64-encoded data URLs.';


--
-- Name: chat_hub_session_tools; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_hub_session_tools (
    "sessionId" uuid NOT NULL,
    "toolId" uuid NOT NULL
);


--
-- Name: chat_hub_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_hub_sessions (
    id uuid NOT NULL,
    title character varying(256) NOT NULL,
    "ownerId" uuid NOT NULL,
    "lastMessageAt" timestamp(3) with time zone NOT NULL,
    "credentialId" character varying(36),
    provider character varying(16),
    model character varying(256),
    "workflowId" character varying(36),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "agentId" uuid,
    "agentName" character varying(128),
    type character varying(16) DEFAULT 'production'::character varying NOT NULL,
    CONSTRAINT "CHK_chat_hub_sessions_type" CHECK (((type)::text = ANY ((ARRAY['production'::character varying, 'manual'::character varying])::text[])))
);


--
-- Name: COLUMN chat_hub_sessions.provider; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_sessions.provider IS 'ChatHubProvider enum: "openai", "anthropic", "google", "n8n"';


--
-- Name: COLUMN chat_hub_sessions.model; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_sessions.model IS 'Model name used at the respective Model node, ie. "gpt-4"';


--
-- Name: COLUMN chat_hub_sessions."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_sessions."agentId" IS 'ID of the custom agent (if provider is "custom-agent")';


--
-- Name: COLUMN chat_hub_sessions."agentName"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.chat_hub_sessions."agentName" IS 'Cached name of the custom agent (if provider is "custom-agent")';


--
-- Name: chat_hub_tools; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_hub_tools (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    type character varying(255) NOT NULL,
    "typeVersion" double precision NOT NULL,
    "ownerId" uuid NOT NULL,
    definition json NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: credential_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.credential_dependency (
    id integer NOT NULL,
    "credentialId" character varying(36) NOT NULL,
    "dependencyType" character varying(64) NOT NULL,
    "dependencyId" character varying(255) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: credential_dependency_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.credential_dependency ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.credential_dependency_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: credentials_entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.credentials_entity (
    name character varying(128) NOT NULL,
    data text NOT NULL,
    type character varying(128) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    id character varying(36) NOT NULL,
    "isManaged" boolean DEFAULT false NOT NULL,
    "isGlobal" boolean DEFAULT false NOT NULL,
    "isResolvable" boolean DEFAULT false NOT NULL,
    "resolvableAllowFallback" boolean DEFAULT false NOT NULL,
    "resolverId" character varying(16),
    "usageScope" character varying(16) DEFAULT 'project'::character varying NOT NULL,
    description text,
    "pendingAuthorizationExpiresAt" timestamp(3) with time zone,
    CONSTRAINT "CHK_credentials_entity_usageScope" CHECK ((("usageScope")::text = ANY ((ARRAY['project'::character varying, 'instance'::character varying])::text[])))
);


--
-- Name: COLUMN credentials_entity."usageScope"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.credentials_entity."usageScope" IS 'Where the credential may be consumed: a project-owned feature or an instance-level feature';


--
-- Name: COLUMN credentials_entity.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.credentials_entity.description IS 'User-supplied note on what the credential is for and where it belongs. Set and read through the credentials API';


--
-- Name: COLUMN credentials_entity."pendingAuthorizationExpiresAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.credentials_entity."pendingAuthorizationExpiresAt" IS 'Set on a credential created for an OAuth authorization the user has not completed yet. Cleared when a token is written; rows past this time are deleted by the pending-authorization cleanup task';


--
-- Name: data_table; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_table (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: data_table_column; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_table_column (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    type character varying(32) NOT NULL,
    index integer NOT NULL,
    "dataTableId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN data_table_column.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.data_table_column.type IS 'Expected: string, number, boolean, or date (not enforced as a constraint)';


--
-- Name: COLUMN data_table_column.index; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.data_table_column.index IS 'Column order, starting from 0 (0 = first column)';


--
-- Name: deployment_key; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deployment_key (
    id character varying(36) NOT NULL,
    type character varying(64) NOT NULL,
    value text NOT NULL,
    algorithm character varying(20),
    status character varying(20) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: dynamic_credential_entry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dynamic_credential_entry (
    credential_id character varying(16) NOT NULL,
    subject_id character varying(2048) NOT NULL,
    resolver_id character varying(16) NOT NULL,
    data text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: dynamic_credential_resolver; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dynamic_credential_resolver (
    id character varying(16) NOT NULL,
    name character varying(128) NOT NULL,
    type character varying(128) NOT NULL,
    config text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN dynamic_credential_resolver.config; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.dynamic_credential_resolver.config IS 'Encrypted resolver configuration (JSON encrypted as string)';


--
-- Name: dynamic_credential_user_entry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dynamic_credential_user_entry (
    "credentialId" character varying(16) NOT NULL,
    "userId" uuid NOT NULL,
    "resolverId" character varying(16) NOT NULL,
    data text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: evaluation_collection; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evaluation_collection (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    description text,
    "workflowId" character varying(36) NOT NULL,
    "evaluationConfigId" character varying(36) NOT NULL,
    "createdById" uuid,
    "insightsCache" json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: evaluation_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evaluation_config (
    id character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    status character varying(16) DEFAULT 'valid'::character varying NOT NULL,
    "invalidReason" character varying(64),
    "datasetSource" character varying(32) NOT NULL,
    "datasetRef" json NOT NULL,
    "startNodeName" character varying(255) NOT NULL,
    "endNodeName" character varying(255) NOT NULL,
    metrics json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: event_destinations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_destinations (
    id uuid NOT NULL,
    destination jsonb NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: execution_annotation_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.execution_annotation_tags (
    "annotationId" integer NOT NULL,
    "tagId" character varying(24) NOT NULL
);


--
-- Name: execution_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.execution_annotations (
    id integer NOT NULL,
    "executionId" integer NOT NULL,
    vote character varying(6),
    note text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: execution_annotations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.execution_annotations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: execution_annotations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.execution_annotations_id_seq OWNED BY public.execution_annotations.id;


--
-- Name: execution_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.execution_data (
    "executionId" integer NOT NULL,
    "workflowData" json NOT NULL,
    data text NOT NULL,
    "workflowVersionId" character varying(36)
);


--
-- Name: execution_entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.execution_entity (
    id integer NOT NULL,
    finished boolean NOT NULL,
    mode character varying NOT NULL,
    "retryOf" character varying,
    "retrySuccessId" character varying,
    "startedAt" timestamp(3) with time zone,
    "stoppedAt" timestamp(3) with time zone,
    "waitTill" timestamp(3) with time zone,
    status character varying NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "deletedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "storedAt" character varying(2) DEFAULT 'db'::character varying NOT NULL,
    "tracingContext" json,
    "deduplicationKey" character varying(255),
    "jsonSizeBytes" bigint DEFAULT 0 NOT NULL,
    "workflowVersionId" character varying(36) DEFAULT NULL::character varying,
    "binaryDataSizeBytes" bigint DEFAULT 0 NOT NULL,
    "usedPrivateCredentials" boolean DEFAULT false NOT NULL,
    CONSTRAINT "CHK_execution_entity_storedAt" CHECK ((("storedAt")::text = ANY ((ARRAY['db'::character varying, 'fs'::character varying, 's3'::character varying, 'az'::character varying])::text[])))
);


--
-- Name: COLUMN execution_entity."jsonSizeBytes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.execution_entity."jsonSizeBytes" IS 'Byte size of the JSON execution data bundle (run data, workflow snapshot, version id); excludes binary data. 0 means unknown.';


--
-- Name: COLUMN execution_entity."workflowVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.execution_entity."workflowVersionId" IS 'Version id of the workflow run by this execution; denormalized from the data bundle.';


--
-- Name: COLUMN execution_entity."binaryDataSizeBytes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.execution_entity."binaryDataSizeBytes" IS 'Byte size of binary data offloaded to separate storage (db/fs/S3), deduplicated by blob; excludes inline binary counted in jsonSizeBytes. 0 means unknown.';


--
-- Name: COLUMN execution_entity."usedPrivateCredentials"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.execution_entity."usedPrivateCredentials" IS 'Whether this execution ran with at least one dynamically-resolved private credential.';


--
-- Name: execution_entity_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.execution_entity_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: execution_entity_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.execution_entity_id_seq OWNED BY public.execution_entity.id;


--
-- Name: execution_metadata; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.execution_metadata (
    id integer NOT NULL,
    "executionId" integer NOT NULL,
    key character varying(255) NOT NULL,
    value text NOT NULL
);


--
-- Name: execution_metadata_temp_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.execution_metadata_temp_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: execution_metadata_temp_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.execution_metadata_temp_id_seq OWNED BY public.execution_metadata.id;


--
-- Name: folder; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.folder (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    "parentFolderId" character varying(36),
    "projectId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: folder_tag; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.folder_tag (
    "folderId" character varying(36) NOT NULL,
    "tagId" character varying(36) NOT NULL
);


--
-- Name: idempotency_key; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_key (
    id character varying(16) NOT NULL,
    "userId" uuid NOT NULL,
    "idempotencyKey" character varying(128) NOT NULL,
    fingerprint text NOT NULL,
    status character varying(16) DEFAULT 'processing'::character varying NOT NULL,
    "responseStatus" smallint,
    "responseBody" json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_idempotency_key_responseStatus" CHECK (((((status)::text = 'processing'::text) AND ("responseStatus" IS NULL)) OR (((status)::text = 'completed'::text) AND ("responseStatus" IS NOT NULL)))),
    CONSTRAINT "CHK_idempotency_key_status" CHECK (((status)::text = ANY ((ARRAY['processing'::character varying, 'completed'::character varying])::text[])))
);


--
-- Name: COLUMN idempotency_key.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.idempotency_key.id IS 'Application-generated n8n nano ID';


--
-- Name: COLUMN idempotency_key."idempotencyKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.idempotency_key."idempotencyKey" IS 'Client Idempotency-Key header. Opaque ASCII, length 1 to 128';


--
-- Name: COLUMN idempotency_key.fingerprint; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.idempotency_key.fingerprint IS 'Hash of the request method, path, and body';


--
-- Name: COLUMN idempotency_key.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.idempotency_key.status IS 'processing while the handler runs. completed after the response is stored';


--
-- Name: COLUMN idempotency_key."responseStatus"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.idempotency_key."responseStatus" IS 'HTTP status of the stored response. NULL while processing, required once completed';


--
-- Name: COLUMN idempotency_key."responseBody"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.idempotency_key."responseBody" IS 'Stored response body. NULL while status is processing';


--
-- Name: insights_by_period; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insights_by_period (
    id integer NOT NULL,
    "metaId" integer NOT NULL,
    type integer NOT NULL,
    value bigint NOT NULL,
    "periodUnit" integer NOT NULL,
    "periodStart" timestamp(0) with time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: COLUMN insights_by_period.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.insights_by_period.type IS '0: time_saved_minutes, 1: runtime_milliseconds, 2: success, 3: failure';


--
-- Name: COLUMN insights_by_period."periodUnit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.insights_by_period."periodUnit" IS '0: hour, 1: day, 2: week';


--
-- Name: insights_by_period_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.insights_by_period ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.insights_by_period_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: insights_metadata; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insights_metadata (
    "metaId" integer NOT NULL,
    "workflowId" character varying(36),
    "projectId" character varying(36),
    "workflowName" character varying(128) NOT NULL,
    "projectName" character varying(255) NOT NULL
);


--
-- Name: insights_metadata_metaId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.insights_metadata ALTER COLUMN "metaId" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public."insights_metadata_metaId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: insights_raw; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insights_raw (
    id integer NOT NULL,
    "metaId" integer NOT NULL,
    type integer NOT NULL,
    value bigint NOT NULL,
    "timestamp" timestamp(0) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: COLUMN insights_raw.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.insights_raw.type IS '0: time_saved_minutes, 1: runtime_milliseconds, 2: success, 3: failure';


--
-- Name: insights_raw_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.insights_raw ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.insights_raw_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: installed_nodes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.installed_nodes (
    name character varying(200) NOT NULL,
    type character varying(200) NOT NULL,
    "latestVersion" double precision DEFAULT 1 NOT NULL,
    package character varying(241) NOT NULL
);


--
-- Name: installed_packages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.installed_packages (
    "packageName" character varying(214) NOT NULL,
    "installedVersion" character varying(50) NOT NULL,
    "authorName" character varying(70),
    "authorEmail" character varying(70),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_ai_checkpoints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_checkpoints (
    key character varying(255) NOT NULL,
    "runId" character varying(255),
    "threadId" uuid NOT NULL,
    "resourceId" character varying(255),
    state json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "expiredAt" timestamp(3) with time zone,
    "hostRunId" character varying(64),
    CONSTRAINT instance_ai_checkpoints_state_tombstone_check CHECK (((("expiredAt" IS NOT NULL) AND (state IS NULL)) OR ("expiredAt" IS NULL)))
);


--
-- Name: COLUMN instance_ai_checkpoints.key; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints.key IS 'Opaque checkpoint key from the agent runtime.';


--
-- Name: COLUMN instance_ai_checkpoints."runId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints."runId" IS 'Run ID parsed from the checkpoint key when available.';


--
-- Name: COLUMN instance_ai_checkpoints."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints."threadId" IS 'Instance AI thread that owns the checkpoint.';


--
-- Name: COLUMN instance_ai_checkpoints."resourceId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints."resourceId" IS 'Resource ID recorded by the agent runtime.';


--
-- Name: COLUMN instance_ai_checkpoints.state; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints.state IS 'Serializable agent state snapshot stored as JSON.';


--
-- Name: COLUMN instance_ai_checkpoints."expiredAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints."expiredAt" IS 'Soft-delete timestamp: null means live; non-null marks the row as a tombstone.';


--
-- Name: COLUMN instance_ai_checkpoints."hostRunId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_checkpoints."hostRunId" IS 'Host (Instance AI) run id; distinct from the agent-SDK runId parsed from the checkpoint key.';


--
-- Name: instance_ai_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_events (
    "threadId" uuid NOT NULL,
    seq integer NOT NULL,
    "runId" character varying(64) NOT NULL,
    type character varying(64) NOT NULL,
    payload text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN instance_ai_events.seq; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_events.seq IS 'Per-thread monotonic sequence — the SSE replay cursor';


--
-- Name: COLUMN instance_ai_events."runId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_events."runId" IS 'Run that emitted the event — opaque ID from the agent runtime';


--
-- Name: COLUMN instance_ai_events.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_events.type IS 'Event type discriminator, duplicated out of the payload';


--
-- Name: COLUMN instance_ai_events.payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_events.payload IS 'JSON of the canonical InstanceAiEvent';


--
-- Name: instance_ai_iteration_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_iteration_logs (
    id character varying(36) NOT NULL,
    "threadId" uuid NOT NULL,
    "taskKey" character varying NOT NULL,
    entry text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_ai_mcp_registry_connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_mcp_registry_connections (
    id uuid NOT NULL,
    "credentialId" character varying(36) NOT NULL,
    "serverSlug" character varying(255) NOT NULL,
    "userId" uuid NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "toolPermissions" json NOT NULL
);


--
-- Name: instance_ai_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_messages (
    id character varying(36) NOT NULL,
    "threadId" uuid NOT NULL,
    content text NOT NULL,
    role character varying(16) NOT NULL,
    type character varying(32),
    "resourceId" character varying(255),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_ai_observation_cursors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_observation_cursors (
    "observationScopeId" uuid NOT NULL,
    "lastObservedMessageId" character varying(36) NOT NULL,
    "lastObservedAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN instance_ai_observation_cursors."observationScopeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_observation_cursors."observationScopeId" IS 'instance_ai_threads.id source stream checkpointed by this cursor';


--
-- Name: instance_ai_observation_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_observation_locks (
    "observationScopeId" uuid NOT NULL,
    "taskKind" character varying(20) NOT NULL,
    "holderId" character varying(64) NOT NULL,
    "heldUntil" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_instance_ai_observation_locks_taskKind" CHECK ((("taskKind")::text = ANY ((ARRAY['observer'::character varying, 'reflector'::character varying])::text[])))
);


--
-- Name: COLUMN instance_ai_observation_locks."observationScopeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_observation_locks."observationScopeId" IS 'instance_ai_threads.id source stream locked for observation tasks';


--
-- Name: COLUMN instance_ai_observation_locks."holderId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_observation_locks."holderId" IS 'Ephemeral background-task lock owner token, not a user ID';


--
-- Name: instance_ai_observational_memory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_observational_memory (
    id character varying(36) NOT NULL,
    "lookupKey" character varying(255) NOT NULL,
    scope character varying(16) NOT NULL,
    "threadId" uuid,
    "resourceId" character varying(255) NOT NULL,
    "activeObservations" text DEFAULT ''::text NOT NULL,
    "originType" character varying(32) NOT NULL,
    config text NOT NULL,
    "generationCount" integer DEFAULT 0 NOT NULL,
    "lastObservedAt" timestamp(3) with time zone,
    "pendingMessageTokens" integer DEFAULT 0 NOT NULL,
    "totalTokensObserved" integer DEFAULT 0 NOT NULL,
    "observationTokenCount" integer DEFAULT 0 NOT NULL,
    "isObserving" boolean DEFAULT false NOT NULL,
    "isReflecting" boolean DEFAULT false NOT NULL,
    "observedMessageIds" json,
    "observedTimezone" character varying,
    "bufferedObservations" text,
    "bufferedObservationTokens" integer,
    "bufferedMessageIds" json,
    "bufferedReflection" text,
    "bufferedReflectionTokens" integer,
    "bufferedReflectionInputTokens" integer,
    "reflectedObservationLineCount" integer,
    "bufferedObservationChunks" json,
    "isBufferingObservation" boolean DEFAULT false NOT NULL,
    "isBufferingReflection" boolean DEFAULT false NOT NULL,
    "lastBufferedAtTokens" integer DEFAULT 0 NOT NULL,
    "lastBufferedAtTime" timestamp(3) with time zone,
    metadata json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_ai_observations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_observations (
    id character varying(36) NOT NULL,
    "observationScopeId" uuid NOT NULL,
    marker character varying(16) NOT NULL,
    text text NOT NULL,
    "parentId" character varying(36),
    "tokenCount" integer DEFAULT 0 NOT NULL,
    status character varying(16) NOT NULL,
    "supersededBy" character varying(36),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_instance_ai_observations_marker" CHECK (((marker)::text = ANY ((ARRAY['critical'::character varying, 'important'::character varying, 'info'::character varying, 'completion'::character varying])::text[]))),
    CONSTRAINT "CHK_instance_ai_observations_status" CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'superseded'::character varying, 'dropped'::character varying])::text[])))
);


--
-- Name: COLUMN instance_ai_observations.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_observations.id IS 'Application-generated n8n string ID, not a database UUID';


--
-- Name: COLUMN instance_ai_observations."observationScopeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_observations."observationScopeId" IS 'instance_ai_threads.id source stream for this observation log';


--
-- Name: instance_ai_pending_confirmations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_pending_confirmations (
    "requestId" character varying(36) NOT NULL,
    "threadId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    kind character varying(16) NOT NULL,
    "runId" character varying(36) NOT NULL,
    "toolCallId" character varying(64),
    "messageGroupId" character varying(36),
    "checkpointKey" character varying(255),
    "checkpointTaskId" character varying(36),
    "expiresAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_instance_ai_pending_confirmations_kind" CHECK (((kind)::text = ANY ((ARRAY['suspended'::character varying, 'inline'::character varying])::text[])))
);


--
-- Name: COLUMN instance_ai_pending_confirmations."requestId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."requestId" IS 'HITL confirmation request identifier.';


--
-- Name: COLUMN instance_ai_pending_confirmations."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."threadId" IS 'Instance AI thread that owns the confirmation.';


--
-- Name: COLUMN instance_ai_pending_confirmations."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."userId" IS 'User who is expected to confirm or cancel.';


--
-- Name: COLUMN instance_ai_pending_confirmations.kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations.kind IS '''suspended'' (resumable from checkpoint) or ''inline'' (orchestrator-held Promise).';


--
-- Name: COLUMN instance_ai_pending_confirmations."runId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."runId" IS 'External run ID; reused on resume for SSE correlation.';


--
-- Name: COLUMN instance_ai_pending_confirmations."toolCallId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."toolCallId" IS 'Suspended tool call awaiting confirmation.';


--
-- Name: COLUMN instance_ai_pending_confirmations."messageGroupId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."messageGroupId" IS 'SSE event correlation group.';


--
-- Name: COLUMN instance_ai_pending_confirmations."checkpointKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."checkpointKey" IS 'FK to instance_ai_checkpoints.key; also the SDK runId used to resume.';


--
-- Name: COLUMN instance_ai_pending_confirmations."checkpointTaskId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."checkpointTaskId" IS 'Set when the suspended run was a planned-task checkpoint follow-up.';


--
-- Name: COLUMN instance_ai_pending_confirmations."expiresAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_pending_confirmations."expiresAt" IS 'TTL for the leader-only sweep; null disables auto-expiry.';


--
-- Name: instance_ai_resources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_resources (
    id character varying(255) NOT NULL,
    "workingMemory" text,
    metadata json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_ai_thread_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_thread_grants (
    "threadId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    "grantKey" character varying(512) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN instance_ai_thread_grants."grantKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_thread_grants."grantKey" IS 'Namespaced "always allow" grant the user approved for the thread, e.g. "executions:run:<workflowId>". Wide enough to hold a namespace prefix plus a resource identifier.';


--
-- Name: instance_ai_thread_tabs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_thread_tabs (
    "threadId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    state json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN instance_ai_thread_tabs.state; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_thread_tabs.state IS 'Tabs the user has open in the thread: { tabs, closedTabs, activeTab, previewOpen }. "tabs" is in display order. "closedTabs" holds closed artifacts so they do not reopen. "previewOpen" tells if the preview panel is open.';


--
-- Name: instance_ai_threads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_threads (
    id uuid NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    metadata json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "projectId" character varying(36) NOT NULL
);


--
-- Name: COLUMN instance_ai_threads."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_ai_threads."projectId" IS 'Project this thread is scoped to';


--
-- Name: instance_ai_workflow_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_ai_workflow_snapshots (
    "runId" character varying(36) NOT NULL,
    "workflowName" character varying(255) NOT NULL,
    "resourceId" character varying(255),
    status character varying,
    snapshot text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_credential_assignment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_credential_assignment (
    "credentialUseId" character varying(128) NOT NULL,
    "credentialId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN instance_credential_assignment."credentialUseId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_credential_assignment."credentialUseId" IS 'Stable credential use registered with the instance credential broker';


--
-- Name: COLUMN instance_credential_assignment."credentialId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_credential_assignment."credentialId" IS 'Credential assigned to the registered use; repositories enforce instance usage scope';


--
-- Name: instance_monitoring_report; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_monitoring_report (
    id uuid NOT NULL,
    "dataPoints" json NOT NULL,
    status character varying(64) DEFAULT 'pending'::character varying NOT NULL,
    "deliveredAt" timestamp(3) with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    "lastAttemptAt" timestamp(3) with time zone,
    "lastError" text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "reportDate" character varying(10),
    CONSTRAINT "CHK_instance_monitoring_report_status" CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'delivered'::character varying, 'skipped_after_max_retries'::character varying, 'sending'::character varying])::text[])))
);


--
-- Name: COLUMN instance_monitoring_report.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report.id IS 'UUID; travels with the payload as its `batchId`.';


--
-- Name: COLUMN instance_monitoring_report."dataPoints"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report."dataPoints" IS 'The data point array exactly as sent to the receiver.';


--
-- Name: COLUMN instance_monitoring_report.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report.status IS 'Skipped means the instance stopped trying that day, not that the numbers were lost: only a delivered report crosses a day off, so a skipped day is covered by the next report.';


--
-- Name: COLUMN instance_monitoring_report."deliveredAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report."deliveredAt" IS 'When the receiver accepted the report; NULL while undelivered.';


--
-- Name: COLUMN instance_monitoring_report.attempts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report.attempts IS 'Delivery attempts made so far, successful or not. Three ends the report.';


--
-- Name: COLUMN instance_monitoring_report."lastAttemptAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report."lastAttemptAt" IS 'When the last attempt finished; NULL before the first. Paces retries across a restart.';


--
-- Name: COLUMN instance_monitoring_report."lastError"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report."lastError" IS 'Message of the most recent delivery failure.';


--
-- Name: COLUMN instance_monitoring_report."reportDate"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.instance_monitoring_report."reportDate" IS 'UTC day the report was created on, as YYYY-MM-DD. Unique, so one report is created a day. Not the days the report covers. NULL only on a legacy row that shared its day with an earlier one.';


--
-- Name: instance_version_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.instance_version_history (
    id integer NOT NULL,
    major integer NOT NULL,
    minor integer NOT NULL,
    patch integer NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: instance_version_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.instance_version_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: instance_version_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.instance_version_history_id_seq OWNED BY public.instance_version_history.id;


--
-- Name: invalid_auth_token; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invalid_auth_token (
    token character varying(512) NOT NULL,
    "expiresAt" timestamp(3) with time zone NOT NULL
);


--
-- Name: mcp_registry_server; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mcp_registry_server (
    slug character varying(255) NOT NULL,
    status character varying(50) NOT NULL,
    version character varying(50) NOT NULL,
    "registryUpdatedAt" timestamp(3) without time zone NOT NULL,
    data json DEFAULT '{}'::json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_tmp_mcp_registry_server_status" CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'deprecated'::character varying])::text[])))
);


--
-- Name: COLUMN mcp_registry_server.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.mcp_registry_server.status IS 'Server status in the MCP registry. Deprecated servers are not surfaced to users.';


--
-- Name: COLUMN mcp_registry_server.data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.mcp_registry_server.data IS 'JSON object containing server metadata (icons, remotes, tools, etc.)';


--
-- Name: migration_finding; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migration_finding (
    id integer NOT NULL,
    "targetVersion" character varying(16) NOT NULL,
    "ruleId" character varying(128) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    status character varying(32) DEFAULT 'open'::character varying NOT NULL,
    note text,
    "notifiedAt" timestamp(3) with time zone,
    "statusChangedAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_migration_finding_status" CHECK (((status)::text = ANY ((ARRAY['open'::character varying, 'notified'::character varying, 'fixed'::character varying, 'fixed_unpublished'::character varying, 'wont_fix'::character varying])::text[]))),
    CONSTRAINT "CHK_migration_finding_targetVersion" CHECK ((("targetVersion")::text = ANY ((ARRAY['v2'::character varying, 'v3'::character varying])::text[])))
);


--
-- Name: COLUMN migration_finding."targetVersion"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding."targetVersion" IS 'BreakingChangeVersion enum: the n8n major version the finding applies to.';


--
-- Name: COLUMN migration_finding."ruleId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding."ruleId" IS 'Id of the breaking-change rule that produced the finding.';


--
-- Name: COLUMN migration_finding.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding.status IS 'MigrationFindingStatus enum: "open", "notified", "fixed", "fixed_unpublished", "wont_fix".';


--
-- Name: COLUMN migration_finding.note; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding.note IS 'Free-text triage note set by a user.';


--
-- Name: COLUMN migration_finding."notifiedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding."notifiedAt" IS 'When the workflow owner was last notified. NULL when never notified.';


--
-- Name: COLUMN migration_finding."statusChangedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding."statusChangedAt" IS 'When `status` last changed. Set on insert.';


--
-- Name: migration_finding_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.migration_finding ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.migration_finding_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: migration_finding_sync; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migration_finding_sync (
    "targetVersion" character varying(16) NOT NULL,
    "syncedAt" timestamp(3) with time zone NOT NULL,
    "ruleSetFingerprint" character varying(128) NOT NULL,
    CONSTRAINT "CHK_migration_finding_sync_targetVersion" CHECK ((("targetVersion")::text = ANY ((ARRAY['v2'::character varying, 'v3'::character varying])::text[])))
);


--
-- Name: COLUMN migration_finding_sync."targetVersion"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding_sync."targetVersion" IS 'BreakingChangeVersion enum: one sync record per target version.';


--
-- Name: COLUMN migration_finding_sync."syncedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding_sync."syncedAt" IS 'When the last scan for this target version wrote to migration_finding.';


--
-- Name: COLUMN migration_finding_sync."ruleSetFingerprint"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_finding_sync."ruleSetFingerprint" IS 'Hash of the rule ids active during the last scan. A change triggers a full re-scan.';


--
-- Name: migration_workflow_owner; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migration_workflow_owner (
    "workflowId" character varying(36) NOT NULL,
    "userId" uuid,
    source character varying(16) NOT NULL,
    "assignedById" uuid,
    "assignedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_migration_workflow_owner_source" CHECK (((source)::text = ANY ((ARRAY['suggested'::character varying, 'assigned'::character varying])::text[])))
);


--
-- Name: COLUMN migration_workflow_owner."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_workflow_owner."userId" IS 'The owner. NULL after the user was deleted.';


--
-- Name: COLUMN migration_workflow_owner.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_workflow_owner.source IS 'MigrationOwnerSource enum: "suggested" by the heuristic, or "assigned" by a person.';


--
-- Name: COLUMN migration_workflow_owner."assignedById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_workflow_owner."assignedById" IS 'Who assigned the owner. NULL for a suggestion, or after that user was deleted.';


--
-- Name: COLUMN migration_workflow_owner."assignedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.migration_workflow_owner."assignedAt" IS 'When a person assigned the owner. NULL for a suggestion.';


--
-- Name: migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migrations (
    id integer NOT NULL,
    "timestamp" bigint NOT NULL,
    name character varying NOT NULL
);


--
-- Name: migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.migrations_id_seq OWNED BY public.migrations.id;


--
-- Name: oauth_access_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_access_tokens (
    token character varying NOT NULL,
    "clientId" character varying NOT NULL,
    "userId" uuid NOT NULL
);


--
-- Name: oauth_authorization_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_authorization_codes (
    code character varying(255) NOT NULL,
    "clientId" character varying NOT NULL,
    "userId" uuid NOT NULL,
    "redirectUri" character varying NOT NULL,
    "codeChallenge" character varying NOT NULL,
    "codeChallengeMethod" character varying(255) NOT NULL,
    "expiresAt" bigint NOT NULL,
    state character varying,
    used boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    resource character varying,
    scope json DEFAULT '["tool:listWorkflows","tool:getWorkflowDetails"]'::json NOT NULL
);


--
-- Name: COLUMN oauth_authorization_codes."expiresAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_authorization_codes."expiresAt" IS 'Unix timestamp in milliseconds';


--
-- Name: COLUMN oauth_authorization_codes.resource; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_authorization_codes.resource IS 'RFC 8707 resource indicator URI (e.g. https://n8n.example.com/mcp-server/http). NULL = legacy flow predating resource indicator support; defaults to the instance canonical MCP resource URL.';


--
-- Name: COLUMN oauth_authorization_codes.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_authorization_codes.scope IS 'OAuth scopes granted for this authorization code';


--
-- Name: oauth_clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_clients (
    id character varying NOT NULL,
    name character varying(255) NOT NULL,
    "redirectUris" json NOT NULL,
    "grantTypes" json NOT NULL,
    "clientSecret" character varying(255),
    "clientSecretExpiresAt" bigint,
    "tokenEndpointAuthMethod" character varying(255) DEFAULT 'none'::character varying NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "isFirstParty" boolean DEFAULT false NOT NULL
);


--
-- Name: COLUMN oauth_clients."tokenEndpointAuthMethod"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_clients."tokenEndpointAuthMethod" IS 'Possible values: none, client_secret_basic or client_secret_post';


--
-- Name: oauth_refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_refresh_tokens (
    token character varying(255) NOT NULL,
    "clientId" character varying NOT NULL,
    "userId" uuid NOT NULL,
    "expiresAt" bigint NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    scope json DEFAULT '["tool:listWorkflows","tool:getWorkflowDetails"]'::json NOT NULL,
    resource character varying NOT NULL
);


--
-- Name: COLUMN oauth_refresh_tokens."expiresAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_refresh_tokens."expiresAt" IS 'Unix timestamp in milliseconds';


--
-- Name: COLUMN oauth_refresh_tokens.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_refresh_tokens.scope IS 'OAuth scopes granted for this refresh token';


--
-- Name: COLUMN oauth_refresh_tokens.resource; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_refresh_tokens.resource IS 'RFC 8707 resource indicator the grant was approved for (e.g. https://n8n.example.com/mcp-server/http); the audience of every access token minted from this refresh token.';


--
-- Name: oauth_user_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_user_consents (
    id integer NOT NULL,
    "userId" uuid NOT NULL,
    "clientId" character varying NOT NULL,
    "grantedAt" bigint NOT NULL,
    scope json NOT NULL
);


--
-- Name: COLUMN oauth_user_consents."grantedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_user_consents."grantedAt" IS 'Unix timestamp in milliseconds';


--
-- Name: COLUMN oauth_user_consents.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_user_consents.scope IS 'OAuth scopes granted on the consent screen';


--
-- Name: oauth_user_consents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.oauth_user_consents ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.oauth_user_consents_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: poller_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.poller_state (
    "workflowId" character varying(36) NOT NULL,
    "nodeId" character varying(64) NOT NULL,
    cursor json DEFAULT '{}'::json NOT NULL,
    "consecutiveErrors" integer DEFAULT 0 NOT NULL,
    "backoffUntil" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN poller_state.cursor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.poller_state.cursor IS 'How far the poll node has consumed its source, in whatever shape that node uses.';


--
-- Name: COLUMN poller_state."consecutiveErrors"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.poller_state."consecutiveErrors" IS 'Polls that have failed since the last successful one.';


--
-- Name: COLUMN poller_state."backoffUntil"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.poller_state."backoffUntil" IS 'Time before which no poll is attempted; NULL when not backing off.';


--
-- Name: processed_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.processed_data (
    "workflowId" character varying(36) NOT NULL,
    context character varying(255) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    value text NOT NULL
);


--
-- Name: project; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project (
    id character varying(36) NOT NULL,
    name character varying(255) NOT NULL,
    type character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    icon json,
    description character varying(512),
    "creatorId" uuid,
    "customTelemetryTags" json DEFAULT '[]'::json NOT NULL
);


--
-- Name: COLUMN project."creatorId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.project."creatorId" IS 'ID of the user who created the project';


--
-- Name: project_pool_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_pool_settings (
    "projectId" character varying(36) NOT NULL,
    "defaultPool" character varying(63),
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: project_relation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_relation (
    "projectId" character varying(36) NOT NULL,
    "userId" uuid NOT NULL,
    role character varying NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: project_secrets_provider_access; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_secrets_provider_access (
    "secretsProviderConnectionId" integer NOT NULL,
    "projectId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    role character varying(128) DEFAULT 'secretsProviderConnection:user'::character varying NOT NULL,
    CONSTRAINT "CHK_project_secrets_provider_access_role" CHECK (((role)::text = ANY ((ARRAY['secretsProviderConnection:owner'::character varying, 'secretsProviderConnection:user'::character varying])::text[])))
);


--
-- Name: promotion_environment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_environment (
    id uuid NOT NULL,
    name character varying(128) NOT NULL,
    "providerId" character varying(36) NOT NULL,
    direction character varying(16) NOT NULL,
    scope character varying(16) NOT NULL,
    remote json NOT NULL,
    settings json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_promotion_environment_direction" CHECK (((direction)::text = ANY ((ARRAY['apply'::character varying, 'promote'::character varying])::text[]))),
    CONSTRAINT "CHK_promotion_environment_scope" CHECK (((scope)::text = ANY ((ARRAY['instance'::character varying, 'projects'::character varying])::text[])))
);


--
-- Name: COLUMN promotion_environment.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment.id IS 'Also the name of the local checkout directory.';


--
-- Name: COLUMN promotion_environment."providerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment."providerId" IS 'The provider whose credentials this environment uses.';


--
-- Name: COLUMN promotion_environment.direction; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment.direction IS 'PromotionDirection enum: "apply", "promote". Cannot change after creation.';


--
-- Name: COLUMN promotion_environment.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment.scope IS 'PromotionEnvironmentScope enum: "instance", "projects". Cannot change after creation.';


--
-- Name: COLUMN promotion_environment.remote; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment.remote IS 'Where to push and pull. The provider type picks the shape: plain Git stores remoteUrl, a Git host stores repositoryPath. Has its own schemaVersion.';


--
-- Name: COLUMN promotion_environment.settings; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment.settings IS 'Settings of one direction. direction picks the shape: apply stores branchName, promote stores baseBranchName and createBranchOnPromotion. Has its own schemaVersion. Validated in code.';


--
-- Name: promotion_environment_project; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_environment_project (
    "projectId" character varying(36) NOT NULL,
    direction character varying(16) NOT NULL,
    "environmentId" uuid NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_promotion_environment_project_direction" CHECK (((direction)::text = ANY ((ARRAY['apply'::character varying, 'promote'::character varying])::text[])))
);


--
-- Name: COLUMN promotion_environment_project.direction; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_environment_project.direction IS 'PromotionDirection enum: "apply", "promote". The direction of the environment.';


--
-- Name: promotion_provider; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_provider (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    type character varying(32) NOT NULL,
    "authType" character varying(32) NOT NULL,
    config json NOT NULL,
    auth text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_promotion_provider_authType" CHECK ((("authType")::text = ANY ((ARRAY['ssh-key'::character varying, 'token'::character varying])::text[]))),
    CONSTRAINT "CHK_promotion_provider_type" CHECK (((type)::text = ANY ((ARRAY['git'::character varying, 'gitlab'::character varying])::text[])))
);


--
-- Name: COLUMN promotion_provider.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_provider.type IS 'PromotionProviderType enum: "git", "gitlab"';


--
-- Name: COLUMN promotion_provider."authType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_provider."authType" IS 'PromotionProviderAuthType enum: "ssh-key", "token". "token" is an HTTP(S) username and password.';


--
-- Name: COLUMN promotion_provider.config; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_provider.config IS 'Non-secret provider settings, with their own schemaVersion. Validated in code.';


--
-- Name: COLUMN promotion_provider.auth; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_provider.auth IS 'Encrypted credentials. Never sent to a client.';


--
-- Name: promotion_review; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_review (
    id uuid NOT NULL,
    "environmentId" uuid,
    type character varying(16) NOT NULL,
    "remoteReviewId" character varying(255),
    state character varying(32) DEFAULT 'open'::character varying NOT NULL,
    "lastStateChangeAt" timestamp(3) with time zone,
    "createdById" uuid,
    "approvedById" uuid,
    "approvedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_promotion_review_state" CHECK (((state)::text = ANY ((ARRAY['open'::character varying, 'changes_requested'::character varying, 'merged'::character varying, 'closed'::character varying])::text[]))),
    CONSTRAINT "CHK_promotion_review_type" CHECK (((type)::text = 'gitlab'::text))
);


--
-- Name: COLUMN promotion_review."environmentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review."environmentId" IS 'The environment that remoteReviewId resolves through. NULL after the environment is deleted.';


--
-- Name: COLUMN promotion_review.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review.type IS 'PromotionReviewType enum: "gitlab".';


--
-- Name: COLUMN promotion_review."remoteReviewId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review."remoteReviewId" IS 'Host reference for type. GitLab stores "<projectId>!<iid>". NULL when the review lives in n8n.';


--
-- Name: COLUMN promotion_review.state; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review.state IS 'PromotionReviewState enum: "open", "changes_requested", "merged", "closed". "merged" and "closed" are terminal.';


--
-- Name: COLUMN promotion_review."lastStateChangeAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review."lastStateChangeAt" IS 'Time of the latest state change. Covers every transition, including changes_requested and a reopened review. NULL until the first change.';


--
-- Name: COLUMN promotion_review."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review."createdById" IS 'The n8n user whose Promote opened this review. NULL after that user is deleted.';


--
-- Name: COLUMN promotion_review."approvedById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review."approvedById" IS 'The one n8n user who approved the review in n8n. NULL until then. n8n does not copy an approver from the host.';


--
-- Name: COLUMN promotion_review."approvedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_review."approvedAt" IS 'When the n8n user approved the review.';


--
-- Name: promotion_run; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_run (
    id uuid NOT NULL,
    "environmentId" uuid,
    direction character varying(16) NOT NULL,
    type character varying(16) NOT NULL,
    "createdById" uuid,
    details json,
    "reviewId" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_promotion_run_direction" CHECK (((direction)::text = ANY ((ARRAY['apply'::character varying, 'promote'::character varying])::text[]))),
    CONSTRAINT "CHK_promotion_run_type" CHECK (((type)::text = 'git'::text))
);


--
-- Name: COLUMN promotion_run."environmentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_run."environmentId" IS 'The environment this run used. NULL after the environment is deleted.';


--
-- Name: COLUMN promotion_run.direction; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_run.direction IS 'PromotionDirection enum: "promote" pushes to the remote, "apply" imports from it. Copied from the environment when the run is written.';


--
-- Name: COLUMN promotion_run.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_run.type IS 'PromotionRunType enum: "git". Git covers GitHub, GitLab and plain Git.';


--
-- Name: COLUMN promotion_run."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_run."createdById" IS 'The user who ran Promote or Apply.';


--
-- Name: COLUMN promotion_run.details; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_run.details IS 'Payload for type. A git run stores schemaVersion, branchName and commitSha. NULL when the type has no details.';


--
-- Name: COLUMN promotion_run."reviewId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.promotion_run."reviewId" IS 'The review this run belongs to. NULL when the push has no review. Not unique: an amend adds another run.';


--
-- Name: role; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role (
    slug character varying(128) NOT NULL,
    "displayName" text,
    description text,
    "roleType" text,
    "systemRole" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN role.slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.role.slug IS 'Unique identifier of the role for example: "global:owner"';


--
-- Name: COLUMN role."displayName"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.role."displayName" IS 'Name used to display in the UI';


--
-- Name: COLUMN role.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.role.description IS 'Text describing the scope in more detail of users';


--
-- Name: COLUMN role."roleType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.role."roleType" IS 'Type of the role, e.g., global, project, or workflow';


--
-- Name: COLUMN role."systemRole"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.role."systemRole" IS 'Indicates if the role is managed by the system and cannot be edited';


--
-- Name: role_mapping_rule; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_mapping_rule (
    id character varying(16) NOT NULL,
    expression text NOT NULL,
    role character varying(128) NOT NULL,
    type character varying(64) NOT NULL,
    "order" integer NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN role_mapping_rule.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.role_mapping_rule.type IS 'Expected values: ''instance'' (maps to a global role) or ''project'' (maps to a project role; projects linked via role_mapping_rule_project).';


--
-- Name: role_mapping_rule_project; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_mapping_rule_project (
    "roleMappingRuleId" character varying(16) NOT NULL,
    "projectId" character varying(36) NOT NULL
);


--
-- Name: role_scope; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_scope (
    "roleSlug" character varying(128) NOT NULL,
    "scopeSlug" character varying(128) NOT NULL
);


--
-- Name: scheduled_job; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scheduled_job (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    "taskType" character varying(128) NOT NULL,
    payload json DEFAULT '{}'::json NOT NULL,
    kind character varying(16) NOT NULL,
    "cronExpression" character varying(255),
    timezone character varying(64),
    "intervalSeconds" integer,
    "fireAt" timestamp(3) with time zone,
    enabled boolean DEFAULT true NOT NULL,
    "nextRunAt" timestamp(3) with time zone,
    "lastFiredAt" timestamp(3) with time zone,
    "maxAttempts" integer DEFAULT 1 NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "recurrenceUnit" character varying(16),
    "recurrenceSize" integer,
    "misfirePolicy" character varying(16) DEFAULT 'coalesce'::character varying NOT NULL,
    "misfireGraceSeconds" integer DEFAULT 60 NOT NULL,
    "ownerType" character varying(32) NOT NULL,
    "ownerId" character varying(255) NOT NULL,
    "ownerMemberId" character varying(64),
    "orphanedAt" timestamp(3) with time zone,
    "concurrencyLimit" integer,
    "timeoutSeconds" integer DEFAULT 300 NOT NULL,
    CONSTRAINT "CHK_scheduled_job_concurrencyLimit" CHECK ((("concurrencyLimit" IS NULL) OR (("concurrencyLimit" >= 1) AND ("concurrencyLimit" <= 2147483647)))),
    CONSTRAINT "CHK_scheduled_job_cron_expression" CHECK ((((kind)::text <> 'cron'::text) OR ("cronExpression" IS NOT NULL))),
    CONSTRAINT "CHK_scheduled_job_fire_at" CHECK ((((kind)::text <> 'one_off'::text) OR ("fireAt" IS NOT NULL))),
    CONSTRAINT "CHK_scheduled_job_interval_seconds" CHECK ((((kind)::text <> 'interval'::text) OR ("intervalSeconds" IS NOT NULL))),
    CONSTRAINT "CHK_scheduled_job_kind" CHECK (((kind)::text = ANY ((ARRAY['cron'::character varying, 'interval'::character varying, 'one_off'::character varying, 'recurring_cron'::character varying])::text[]))),
    CONSTRAINT "CHK_scheduled_job_misfireGraceSeconds" CHECK (("misfireGraceSeconds" > 0)),
    CONSTRAINT "CHK_scheduled_job_misfirePolicy" CHECK ((("misfirePolicy")::text = ANY ((ARRAY['coalesce'::character varying, 'skip'::character varying, 'coalesce_owner'::character varying])::text[]))),
    CONSTRAINT "CHK_scheduled_job_recurrence_size" CHECK (("recurrenceSize" >= 2)),
    CONSTRAINT "CHK_scheduled_job_recurrence_unit" CHECK ((("recurrenceUnit")::text = ANY ((ARRAY['hours'::character varying, 'days'::character varying, 'weeks'::character varying, 'months'::character varying])::text[]))),
    CONSTRAINT "CHK_scheduled_job_recurring_cron" CHECK ((((kind)::text <> 'recurring_cron'::text) OR (("cronExpression" IS NOT NULL) AND ("recurrenceUnit" IS NOT NULL) AND ("recurrenceSize" IS NOT NULL))))
);


--
-- Name: COLUMN scheduled_job.name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job.name IS 'Human-readable job name. A well-known scheduler key for system jobs; generated for workflow trigger jobs.';


--
-- Name: COLUMN scheduled_job."taskType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."taskType" IS 'Selects which registered handler runs the task.';


--
-- Name: COLUMN scheduled_job.payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job.payload IS 'Input passed to the task handler when an occurrence runs.';


--
-- Name: COLUMN scheduled_job.kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job.kind IS 'Recurrence kind; selects which of the schedule columns below apply.';


--
-- Name: COLUMN scheduled_job."cronExpression"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."cronExpression" IS 'Cron expression. For kind ''cron'' it is the schedule; for ''recurring_cron'' it lists the candidate run times that the every-N-periods filter then keeps every Nth of.';


--
-- Name: COLUMN scheduled_job.timezone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job.timezone IS 'IANA timezone the cron expression is evaluated in; NULL uses the instance default.';


--
-- Name: COLUMN scheduled_job."intervalSeconds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."intervalSeconds" IS 'Gap between fires in seconds; set only when kind is ''interval''.';


--
-- Name: COLUMN scheduled_job."fireAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."fireAt" IS 'Absolute time the job fires once; set only when kind is ''one_off''.';


--
-- Name: COLUMN scheduled_job.enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job.enabled IS 'Whether the scheduler considers this job for firing.';


--
-- Name: COLUMN scheduled_job."nextRunAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."nextRunAt" IS 'Next time an occurrence is due; the scheduler sweep reads this to find work. NULL once disabled or a one-off has fired.';


--
-- Name: COLUMN scheduled_job."lastFiredAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."lastFiredAt" IS 'Last time an occurrence was materialized; used to recompute nextRunAt.';


--
-- Name: COLUMN scheduled_job."maxAttempts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."maxAttempts" IS 'Retry ceiling copied onto each occurrence this job materializes.';


--
-- Name: COLUMN scheduled_job."recurrenceUnit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."recurrenceUnit" IS 'Calendar period counted by a recurring_cron schedule''s every-N-periods filter (hours, days, weeks, months). Set only when kind is ''recurring_cron''.';


--
-- Name: COLUMN scheduled_job."recurrenceSize"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."recurrenceSize" IS 'The N in a recurring_cron schedule''s every-N-periods filter, e.g. 3 for every 3 weeks; at least 2. Set only when kind is ''recurring_cron''.';


--
-- Name: COLUMN scheduled_job."misfirePolicy"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."misfirePolicy" IS 'What to do with occurrences that came due while nothing ran them: ''coalesce'' records a single late run per job, ''coalesce_owner'' a single one across every job the same owner scheduled, ''skip'' records none.';


--
-- Name: COLUMN scheduled_job."misfireGraceSeconds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."misfireGraceSeconds" IS 'How late an occurrence may be before the misfire policy applies to it; an ordinary restart stays inside it.';


--
-- Name: COLUMN scheduled_job."ownerType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."ownerType" IS 'What kind of thing owns this job, e.g. ''workflow'' or ''system-task''. Not an enum: the scheduler only compares it, so a new owner kind needs no schema change.';


--
-- Name: COLUMN scheduled_job."ownerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."ownerId" IS 'Which owner of that kind: a workflow id, a system task name, an agent id. Deleting the owner does not delete this row; the owning module deprovisions explicitly and the reconciliation sweep is the backstop.';


--
-- Name: COLUMN scheduled_job."ownerMemberId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."ownerMemberId" IS 'Optional sub-identity within the owner, e.g. the trigger node id for a workflow; NULL when the owner has no parts.';


--
-- Name: COLUMN scheduled_job."orphanedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."orphanedAt" IS 'When the reconciliation sweep last confirmed this job''s owner was gone; NULL while it is alive. Quarantine marker: the job''s clock is cleared first and it is deleted only once this is older than the quarantine grace.';


--
-- Name: COLUMN scheduled_job."concurrencyLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."concurrencyLimit" IS 'How many occurrences of this job may run at the same time. NULL means no limit.';


--
-- Name: COLUMN scheduled_job."timeoutSeconds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_job."timeoutSeconds" IS 'How long, in seconds, one attempt of an occurrence may run before the executor stops it.';


--
-- Name: scheduled_job_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.scheduled_job ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.scheduled_job_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: scheduled_task; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scheduled_task (
    id bigint NOT NULL,
    "jobId" integer NOT NULL,
    "taskType" character varying(128) NOT NULL,
    payload json DEFAULT '{}'::json NOT NULL,
    "scheduledFor" timestamp(3) with time zone NOT NULL,
    "runAt" timestamp(3) with time zone NOT NULL,
    status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "maxAttempts" integer DEFAULT 1 NOT NULL,
    "claimedBy" character varying(255),
    "leaseExpiresAt" timestamp(3) with time zone,
    "leaseEpoch" integer DEFAULT 0 NOT NULL,
    "startedAt" timestamp(3) with time zone,
    "finishedAt" timestamp(3) with time zone,
    "errorMessage" text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "dispatchedAt" timestamp(3) with time zone,
    "missedAfter" timestamp(3) with time zone,
    "timeoutSeconds" integer DEFAULT 300 NOT NULL,
    CONSTRAINT "CHK_scheduled_task_running_lease" CHECK ((((status)::text <> 'running'::text) OR ("leaseExpiresAt" IS NOT NULL))),
    CONSTRAINT "CHK_scheduled_task_status" CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'running'::character varying, 'succeeded'::character varying, 'failed'::character varying, 'missed'::character varying, 'cancelled'::character varying])::text[])))
);


--
-- Name: COLUMN scheduled_task."jobId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."jobId" IS 'The scheduled_job this occurrence belongs to.';


--
-- Name: COLUMN scheduled_task."taskType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."taskType" IS 'What kind of work to run, copied from the job so a run is self-contained (no join to execute it). Also lets a run exist without a parent job in future.';


--
-- Name: COLUMN scheduled_task.payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task.payload IS 'Handler input copied from the job. A snapshot, so editing the job later doesn''t change runs already queued.';


--
-- Name: COLUMN scheduled_task."scheduledFor"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."scheduledFor" IS 'The logical fire time this occurrence represents; unique per job, so the same instant cannot be queued twice.';


--
-- Name: COLUMN scheduled_task."runAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."runAt" IS 'Earliest time the executor may pick this up; starts at scheduledFor and is pushed out by retry backoff.';


--
-- Name: COLUMN scheduled_task.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task.status IS 'Lifecycle state; drives which occurrences the claim and reaper scans consider.';


--
-- Name: COLUMN scheduled_task.attempts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task.attempts IS 'Execution attempts started so far; compared against maxAttempts.';


--
-- Name: COLUMN scheduled_task."maxAttempts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."maxAttempts" IS 'Attempt ceiling; once attempts reaches it, a failure is final rather than retried.';


--
-- Name: COLUMN scheduled_task."claimedBy"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."claimedBy" IS 'Id of the instance currently holding the lease; NULL when unclaimed.';


--
-- Name: COLUMN scheduled_task."leaseExpiresAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."leaseExpiresAt" IS 'When the current lease expires; the reaper reclaims running occurrences past this.';


--
-- Name: COLUMN scheduled_task."leaseEpoch"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."leaseEpoch" IS 'Fencing token bumped on each claim; lets a reaped worker detect it lost ownership and not overwrite the new owner''s results.';


--
-- Name: COLUMN scheduled_task."startedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."startedAt" IS 'When the current attempt started running.';


--
-- Name: COLUMN scheduled_task."finishedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."finishedAt" IS 'When the occurrence reached a terminal state; drives retention pruning.';


--
-- Name: COLUMN scheduled_task."errorMessage"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."errorMessage" IS 'Failure detail from the last attempt.';


--
-- Name: COLUMN scheduled_task."dispatchedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."dispatchedAt" IS 'When the current attempt handed off its effect; NULL until then. Splits dispatch-attempted (startedAt) from effect-happened, so the reaper completes a dispatched occurrence rather than redelivering it.';


--
-- Name: COLUMN scheduled_task."missedAfter"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."missedAfter" IS 'When this occurrence stops being worth running (runAt plus the job''s misfire grace). NULL means no deadline.';


--
-- Name: COLUMN scheduled_task."timeoutSeconds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scheduled_task."timeoutSeconds" IS 'How long, in seconds, one attempt of an occurrence may run before the executor stops it.';


--
-- Name: scheduled_task_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.scheduled_task ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.scheduled_task_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: scope; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.scope (
    slug character varying(128) NOT NULL,
    "displayName" text,
    description text
);


--
-- Name: COLUMN scope.slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scope.slug IS 'Unique identifier of the scope for example: "project:create"';


--
-- Name: COLUMN scope."displayName"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scope."displayName" IS 'Name used to display in the UI';


--
-- Name: COLUMN scope.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.scope.description IS 'Text describing the scope in more detail of users';


--
-- Name: secrets_provider_connection; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.secrets_provider_connection (
    id integer NOT NULL,
    "providerKey" character varying(128) NOT NULL,
    type character varying(36) NOT NULL,
    "encryptedSettings" text NOT NULL,
    "isEnabled" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN secrets_provider_connection.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.secrets_provider_connection.type IS 'Type of secrets provider. Possible values: awsSecretsManager, gcpSecretsManager, vault, azureKeyVault, infisical';


--
-- Name: secrets_provider_connection_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.secrets_provider_connection ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.secrets_provider_connection_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: self_healing_configuration; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.self_healing_configuration (
    id integer NOT NULL,
    "projectId" character varying(36) NOT NULL,
    scope character varying(16) NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    "enabledById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_self_healing_configuration_scope" CHECK (((scope)::text = ANY ((ARRAY['all'::character varying, 'selected'::character varying])::text[])))
);


--
-- Name: COLUMN self_healing_configuration.scope; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_configuration.scope IS 'All project workflows or explicit selections';


--
-- Name: COLUMN self_healing_configuration."enabledById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_configuration."enabledById" IS 'User whose access authorizes future investigations';


--
-- Name: self_healing_configuration_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.self_healing_configuration ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.self_healing_configuration_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: self_healing_configuration_reviewer; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.self_healing_configuration_reviewer (
    "configurationId" integer NOT NULL,
    "userId" uuid NOT NULL
);


--
-- Name: self_healing_configuration_workflow; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.self_healing_configuration_workflow (
    "configurationId" integer NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL
);


--
-- Name: COLUMN self_healing_configuration_workflow."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_configuration_workflow."projectId" IS 'Enforces disjoint selections within a project';


--
-- Name: self_healing_investigation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.self_healing_investigation (
    id character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    "backgroundUserId" uuid NOT NULL,
    "executionId" character varying(36) NOT NULL,
    "threadId" uuid NOT NULL,
    "runId" uuid NOT NULL,
    "resultId" character varying(36),
    "finishedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "configurationId" integer NOT NULL,
    "publishedVersionId" character varying(36) NOT NULL
);


--
-- Name: COLUMN self_healing_investigation."workflowId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."workflowId" IS 'Investigated workflow';


--
-- Name: COLUMN self_healing_investigation."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."projectId" IS 'Workflow owner project at admission';


--
-- Name: COLUMN self_healing_investigation."backgroundUserId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."backgroundUserId" IS 'User who enabled the investigation';


--
-- Name: COLUMN self_healing_investigation."executionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."executionId" IS 'Original execution reference retained after pruning; supports both execution engines';


--
-- Name: COLUMN self_healing_investigation."threadId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."threadId" IS 'Private Assistant thread ID; retained after deletion';


--
-- Name: COLUMN self_healing_investigation."runId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."runId" IS 'Assistant run ID; technical status stays in run events';


--
-- Name: COLUMN self_healing_investigation."resultId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."resultId" IS 'Result saved by atomic investigation completion';


--
-- Name: COLUMN self_healing_investigation."finishedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."finishedAt" IS 'When the investigation released its workflow claim';


--
-- Name: COLUMN self_healing_investigation."publishedVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_investigation."publishedVersionId" IS 'Published workflow version checked at admission';


--
-- Name: self_healing_result; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.self_healing_result (
    id character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    "backgroundUserId" uuid NOT NULL,
    outcome character varying(16) NOT NULL,
    summary text NOT NULL,
    report text NOT NULL,
    "completedAt" timestamp(3) with time zone NOT NULL,
    "executionId" character varying(36) NOT NULL,
    "suggestionId" character varying(36),
    usage json NOT NULL,
    "dismissedAt" timestamp(3) with time zone,
    "dismissedById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "configurationId" integer NOT NULL,
    CONSTRAINT "CHK_self_healing_result_outcome" CHECK (((outcome)::text = ANY ((ARRAY['fix_ready'::character varying, 'needs_you'::character varying, 'could_not_fix'::character varying])::text[])))
);


--
-- Name: COLUMN self_healing_result."workflowId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result."workflowId" IS 'Investigated workflow';


--
-- Name: COLUMN self_healing_result."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result."projectId" IS 'Original workflow owner project';


--
-- Name: COLUMN self_healing_result."backgroundUserId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result."backgroundUserId" IS 'User who enabled the investigation';


--
-- Name: COLUMN self_healing_result.outcome; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result.outcome IS 'Accepted investigation outcome, separate from review closure';


--
-- Name: COLUMN self_healing_result.report; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result.report IS 'Saved report, independent of execution and chat data';


--
-- Name: COLUMN self_healing_result."executionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result."executionId" IS 'Execution reference retained after pruning; also supports the external v2 data plane';


--
-- Name: COLUMN self_healing_result."suggestionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result."suggestionId" IS 'Optional isolated workflow suggestion';


--
-- Name: COLUMN self_healing_result.usage; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result.usage IS 'Recorded runtime and accounting usage; null measurements mean unknown';


--
-- Name: COLUMN self_healing_result."dismissedById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.self_healing_result."dismissedById" IS 'Reviewer who dismissed the result';


--
-- Name: settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.settings (
    key character varying(255) NOT NULL,
    value text NOT NULL,
    "loadOnStartup" boolean DEFAULT false NOT NULL
);


--
-- Name: shared_credentials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shared_credentials (
    "credentialsId" character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    role text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: shared_workflow; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shared_workflow (
    "workflowId" character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    role text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: skill; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.skill (
    id character varying(36) NOT NULL,
    "projectId" character varying(36),
    "agentId" character varying(36),
    source character varying(16) NOT NULL,
    "createdById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "availableToAssistant" boolean DEFAULT false NOT NULL,
    "availableToMCP" boolean DEFAULT false NOT NULL,
    CONSTRAINT "CHK_skill_single_target" CHECK ((("agentId" IS NULL) OR ("projectId" IS NULL)))
);


--
-- Name: COLUMN skill.id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill.id IS 'skill_<nanoid>, the same format agents use';


--
-- Name: COLUMN skill."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill."projectId" IS 'Set for a project skill, team or personal. NULL otherwise';


--
-- Name: COLUMN skill."agentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill."agentId" IS 'Set when only this agent can use the skill. projectId is then NULL: the agent holds the project';


--
-- Name: COLUMN skill.source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill.source IS 'How the skill was created, set by the server: "ui" (the skills hub) or "agent" (the agent builder or the copy of agent skills)';


--
-- Name: COLUMN skill."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill."createdById" IS 'Author. NULL after the author is deleted';


--
-- Name: COLUMN skill."availableToAssistant"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill."availableToAssistant" IS 'Whether a user has enabled this skill for the n8n Assistant. Scope and permissions still apply.';


--
-- Name: COLUMN skill."availableToMCP"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill."availableToMCP" IS 'Whether a user has enabled this skill for MCP clients of the n8n MCP server. Scope and permissions still apply.';


--
-- Name: skill_file; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.skill_file (
    "skillVersionId" uuid NOT NULL,
    path character varying(512) NOT NULL,
    content text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN skill_file.path; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill_file.path IS 'Relative path, references/*.md in v1';


--
-- Name: skill_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.skill_version (
    id uuid NOT NULL,
    "skillId" character varying(36) NOT NULL,
    version integer NOT NULL,
    name character varying(128) NOT NULL,
    description character varying(1024) NOT NULL,
    instructions text NOT NULL,
    frontmatter json,
    "contentHash" character varying(64) NOT NULL,
    "createdById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_skill_version_version" CHECK ((version > 0))
);


--
-- Name: COLUMN skill_version.version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill_version.version IS '1..n per skill. A Save that changes the content adds one; none ever changes';


--
-- Name: COLUMN skill_version.name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill_version.name IS 'Free-text skill name, as it was when this version was saved';


--
-- Name: COLUMN skill_version.frontmatter; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill_version.frontmatter IS 'SKILL.md frontmatter fields other than name and description, e.g. allowed-tools';


--
-- Name: COLUMN skill_version."contentHash"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill_version."contentHash" IS 'sha256 of name, description, instructions, frontmatter and files. Save creates no version when the content matches the latest one';


--
-- Name: COLUMN skill_version."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.skill_version."createdById" IS 'Author. NULL after the author is deleted';


--
-- Name: tag_entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tag_entity (
    name character varying(24) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    id character varying(36) NOT NULL
);


--
-- Name: test_case_execution; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_case_execution (
    id character varying(36) NOT NULL,
    "testRunId" character varying(36) NOT NULL,
    "executionId" integer,
    status character varying NOT NULL,
    "runAt" timestamp(3) with time zone,
    "completedAt" timestamp(3) with time zone,
    "errorCode" character varying,
    "errorDetails" json,
    metrics json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    inputs json,
    outputs json,
    "runIndex" integer
);


--
-- Name: test_run; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_run (
    id character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    status character varying NOT NULL,
    "errorCode" character varying,
    "errorDetails" json,
    "runAt" timestamp(3) with time zone,
    "completedAt" timestamp(3) with time zone,
    metrics json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "runningInstanceId" character varying(255),
    "cancelRequested" boolean DEFAULT false NOT NULL,
    "workflowVersionId" character varying(36),
    "evaluationConfigId" character varying(36),
    "evaluationConfigSnapshot" jsonb,
    "collectionId" character varying(36)
);


--
-- Name: token_exchange_jti; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.token_exchange_jti (
    jti character varying(255) NOT NULL,
    "expiresAt" timestamp(3) with time zone NOT NULL,
    "createdAt" timestamp(3) with time zone NOT NULL
);


--
-- Name: trusted_key; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trusted_key (
    "sourceId" character varying(36) NOT NULL,
    kid character varying(255) NOT NULL,
    data text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: trusted_key_source; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trusted_key_source (
    id character varying(36) NOT NULL,
    type character varying(32) NOT NULL,
    config text NOT NULL,
    status character varying(32) DEFAULT 'pending'::character varying NOT NULL,
    "lastError" text,
    "lastRefreshedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: trusted_source; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trusted_source (
    id character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    type character varying(32) NOT NULL,
    issuer character varying NOT NULL,
    "managedBy" character varying(16) NOT NULL,
    status character varying(16) NOT NULL,
    "lastError" text,
    "lastCheckedAt" timestamp(3) with time zone,
    "configVersion" integer NOT NULL,
    config text NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    metadata text,
    "discoveryClaimedAt" timestamp(3) with time zone,
    "discoveryClaimToken" character varying(36)
);


--
-- Name: trusted_source_identity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trusted_source_identity (
    "sourceId" character varying(36) NOT NULL,
    subject character varying NOT NULL,
    "userId" uuid NOT NULL,
    provenance character varying(32) NOT NULL,
    status character varying(16) NOT NULL,
    "lastSeenAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: type_availability_policy; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.type_availability_policy (
    id character varying(36) NOT NULL,
    kind character varying(64) NOT NULL,
    rules json NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    "updatedBy" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: type_availability_policy_attachment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.type_availability_policy_attachment (
    "scopeId" character varying(36) NOT NULL,
    "policyId" character varying(36) NOT NULL,
    priority integer NOT NULL,
    "isFloor" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: type_availability_policy_scope; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.type_availability_policy_scope (
    id character varying(36) NOT NULL,
    kind character varying(64) NOT NULL,
    "projectId" character varying(36),
    "defaultAction" character varying(16) NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    "updatedBy" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_type_availability_policy_scope_defaultAction" CHECK ((("defaultAction")::text = ANY ((ARRAY['allow'::character varying, 'deny'::character varying, 'delegate'::character varying])::text[])))
);


--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255),
    "firstName" character varying(32),
    "lastName" character varying(32),
    password character varying(255),
    "personalizationAnswers" json,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    settings json,
    disabled boolean DEFAULT false NOT NULL,
    "mfaEnabled" boolean DEFAULT false NOT NULL,
    "mfaSecret" text,
    "mfaRecoveryCodes" text,
    "lastActiveAt" date,
    "roleSlug" character varying(128) DEFAULT 'global:member'::character varying NOT NULL,
    kind character varying(16) DEFAULT 'person'::character varying NOT NULL
);


--
-- Name: COLUMN "user".kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."user".kind IS 'Kind of account: person or service';


--
-- Name: user_api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_api_keys (
    id character varying(36) NOT NULL,
    "userId" uuid NOT NULL,
    label character varying(100) NOT NULL,
    "apiKey" character varying NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    scopes json,
    audience character varying DEFAULT 'public-api'::character varying NOT NULL,
    "lastUsedAt" timestamp(3) with time zone
);


--
-- Name: user_favorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_favorites (
    id integer NOT NULL,
    "userId" uuid NOT NULL,
    "resourceId" character varying(255) NOT NULL,
    "resourceType" character varying(64) NOT NULL
);


--
-- Name: user_favorites_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.user_favorites ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.user_favorites_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: variables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.variables (
    key character varying(50) NOT NULL,
    type character varying(50) DEFAULT 'string'::character varying NOT NULL,
    value text,
    id character varying(36) NOT NULL,
    "projectId" character varying(36),
    CONSTRAINT variables_value_max_len CHECK (((value IS NULL) OR (char_length(value) <= 1000)))
);


--
-- Name: webhook_entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webhook_entity (
    "webhookPath" character varying NOT NULL,
    method character varying NOT NULL,
    node character varying NOT NULL,
    "webhookId" character varying,
    "pathLength" integer,
    "workflowId" character varying(36) NOT NULL
);


--
-- Name: workflow_builder_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_builder_session (
    id uuid NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "userId" uuid NOT NULL,
    messages json DEFAULT '[]'::json NOT NULL,
    "previousSummary" text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "activeVersionCardId" character varying(255),
    "resumeAfterRestoreMessageId" character varying(255)
);


--
-- Name: COLUMN workflow_builder_session."previousSummary"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_builder_session."previousSummary" IS 'Summary of prior conversation from compaction (/compact or auto-compact)';


--
-- Name: workflow_dependency; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_dependency (
    id integer NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "workflowVersionId" integer NOT NULL,
    "dependencyType" character varying(32) NOT NULL,
    "dependencyKey" character varying(255) NOT NULL,
    "dependencyInfo" json,
    "indexVersionId" smallint DEFAULT 1 NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "publishedVersionId" character varying(36)
);


--
-- Name: COLUMN workflow_dependency."workflowVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_dependency."workflowVersionId" IS 'Version of the workflow';


--
-- Name: COLUMN workflow_dependency."dependencyType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_dependency."dependencyType" IS 'Type of dependency: "credential", "nodeType", "webhookPath", or "workflowCall"';


--
-- Name: COLUMN workflow_dependency."dependencyKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_dependency."dependencyKey" IS 'ID or name of the dependency';


--
-- Name: COLUMN workflow_dependency."dependencyInfo"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_dependency."dependencyInfo" IS 'Additional info about the dependency, interpreted based on type';


--
-- Name: COLUMN workflow_dependency."indexVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_dependency."indexVersionId" IS 'Version of the index structure';


--
-- Name: workflow_dependency_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.workflow_dependency ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.workflow_dependency_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_entity (
    name character varying(128) NOT NULL,
    active boolean NOT NULL,
    nodes json NOT NULL,
    connections json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    settings json,
    "staticData" json,
    "pinData" json,
    "versionId" character(36) NOT NULL,
    "triggerCount" integer DEFAULT 0 NOT NULL,
    id character varying(36) NOT NULL,
    meta json,
    "parentFolderId" character varying(36) DEFAULT NULL::character varying,
    "isArchived" boolean DEFAULT false NOT NULL,
    "versionCounter" integer DEFAULT 1 NOT NULL,
    description text,
    "activeVersionId" character varying(36),
    "nodeGroups" json DEFAULT '[]'::json NOT NULL,
    "sourceWorkflowId" character varying
);


--
-- Name: workflow_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_history (
    "versionId" character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    authors character varying(255) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    nodes json NOT NULL,
    connections json NOT NULL,
    name character varying(128),
    autosaved boolean DEFAULT false NOT NULL,
    description text,
    "nodeGroups" json DEFAULT '[]'::json NOT NULL
);


--
-- Name: workflow_publication_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_publication_outbox (
    id integer NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "publishedVersionId" character varying(36) NOT NULL,
    status character varying(20) NOT NULL,
    "errorMessage" text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    reason character varying(20) DEFAULT 'publish'::character varying NOT NULL,
    CONSTRAINT "CHK_workflow_publication_outbox_reason" CHECK (((reason)::text = ANY ((ARRAY['publish'::character varying, 'startup'::character varying, 'leadership-takeover'::character varying, 'reconcile'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_publication_outbox_status" CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'in_progress'::character varying, 'completed'::character varying, 'partial_success'::character varying, 'failed'::character varying])::text[])))
);


--
-- Name: COLUMN workflow_publication_outbox."workflowId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publication_outbox."workflowId" IS 'References workflow_entity.id.';


--
-- Name: COLUMN workflow_publication_outbox."publishedVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publication_outbox."publishedVersionId" IS 'References workflow_history.versionId.';


--
-- Name: COLUMN workflow_publication_outbox."errorMessage"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publication_outbox."errorMessage" IS 'Error details for surfacing failed publications to the user.';


--
-- Name: COLUMN workflow_publication_outbox.reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publication_outbox.reason IS 'Why this publication was enqueued: user publish/unpublish, leader startup pass, leadership takeover, or reconciler drift-heal';


--
-- Name: workflow_publication_outbox_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.workflow_publication_outbox ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.workflow_publication_outbox_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_publication_retry_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_publication_retry_state (
    "workflowId" character varying(36) NOT NULL,
    "targetVersionId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: workflow_publication_trigger_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_publication_trigger_status (
    "workflowId" character varying(36) NOT NULL,
    "nodeId" character varying(64) NOT NULL,
    "versionId" character varying(36) NOT NULL,
    status character varying(20) NOT NULL,
    "errorMessage" text,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "triggerKind" character varying(20) NOT NULL,
    CONSTRAINT "CHK_workflow_publication_trigger_status_status" CHECK (((status)::text = ANY ((ARRAY['activated'::character varying, 'failed'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_publication_trigger_status_triggerKind" CHECK ((("triggerKind")::text = ANY ((ARRAY['in-memory'::character varying, 'persisted'::character varying])::text[])))
);


--
-- Name: COLUMN workflow_publication_trigger_status."versionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publication_trigger_status."versionId" IS 'References workflow_history.versionId: the published version these statuses were recorded for';


--
-- Name: COLUMN workflow_publication_trigger_status."triggerKind"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publication_trigger_status."triggerKind" IS 'Where the trigger lives once activated: in-memory (registered on the owning instance) vs persisted (webhook row in webhook_entity)';


--
-- Name: workflow_publish_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_publish_history (
    id integer NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "versionId" character varying(36),
    event character varying(36) NOT NULL,
    "userId" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_workflow_publish_history_event" CHECK (((event)::text = ANY ((ARRAY['activated'::character varying, 'deactivated'::character varying])::text[])))
);


--
-- Name: COLUMN workflow_publish_history.event; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_publish_history.event IS 'Type of history record: activated (workflow is now active), deactivated (workflow is now inactive)';


--
-- Name: workflow_publish_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.workflow_publish_history ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.workflow_publish_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_published_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_published_version (
    "workflowId" character varying(36) NOT NULL,
    "publishedVersionId" character varying(36) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: workflow_review_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_review_activity (
    id integer NOT NULL,
    "workflowReviewRequestId" character varying(36) NOT NULL,
    type character varying(64) NOT NULL,
    "typeVersion" integer DEFAULT 1 NOT NULL,
    data json,
    "createdById" uuid,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN workflow_review_activity.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity.type IS 'Feed entry kind; see WorkflowReviewActivityType in @n8n/api-types';


--
-- Name: COLUMN workflow_review_activity."typeVersion"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity."typeVersion" IS 'Schema version of the `data` payload for this `type`';


--
-- Name: COLUMN workflow_review_activity.data; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity.data IS 'Detail per activity type';


--
-- Name: workflow_review_activity_comment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_review_activity_comment (
    id integer NOT NULL,
    "activityId" integer NOT NULL,
    "createdById" uuid,
    body text,
    history json,
    "updatedAt" timestamp(3) with time zone,
    "deletedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL
);


--
-- Name: COLUMN workflow_review_activity_comment."activityId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity_comment."activityId" IS 'Thread this message belongs to; the activity row is its header';


--
-- Name: COLUMN workflow_review_activity_comment.body; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity_comment.body IS 'Only user-editable text in the feed; nulled on delete';


--
-- Name: COLUMN workflow_review_activity_comment.history; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity_comment.history IS 'Comment revision history.';


--
-- Name: COLUMN workflow_review_activity_comment."updatedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity_comment."updatedAt" IS 'Set when the body is edited';


--
-- Name: COLUMN workflow_review_activity_comment."deletedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_activity_comment."deletedAt" IS 'Set when the comment is deleted';


--
-- Name: workflow_review_activity_comment_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.workflow_review_activity_comment ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.workflow_review_activity_comment_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_review_activity_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.workflow_review_activity ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.workflow_review_activity_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_review_request; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_review_request (
    id character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    state character varying(16) DEFAULT 'open'::character varying NOT NULL,
    decision character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    title character varying(255) NOT NULL,
    description text,
    "createdById" uuid,
    "updatedById" uuid,
    "closedById" uuid,
    "approvedAt" timestamp(3) with time zone,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CHK_workflow_review_request_decision" CHECK (((decision)::text = ANY ((ARRAY['pending'::character varying, 'changes_requested'::character varying, 'approved'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_review_request_state" CHECK (((state)::text = ANY ((ARRAY['open'::character varying, 'closed'::character varying])::text[])))
);


--
-- Name: COLUMN workflow_review_request.state; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_request.state IS 'Review lifecycle: open reviews accept actions; closed reviews are done';


--
-- Name: COLUMN workflow_review_request.decision; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_request.decision IS 'Latest review outcome while the request is open';


--
-- Name: workflow_review_request_authors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_review_request_authors (
    "workflowReviewRequestId" character varying(36) NOT NULL,
    "userId" uuid NOT NULL
);


--
-- Name: workflow_review_request_reviewers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_review_request_reviewers (
    "workflowReviewRequestId" character varying(36) NOT NULL,
    "userId" uuid NOT NULL
);


--
-- Name: workflow_review_request_workflow; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_review_request_workflow (
    id character varying(36) NOT NULL,
    "workflowReviewRequestId" character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "workflowVersionId" character varying(36),
    "baselineVersionId" character varying(36)
);


--
-- Name: COLUMN workflow_review_request_workflow."workflowVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_request_workflow."workflowVersionId" IS 'Pinned workflow_history version for this review item';


--
-- Name: COLUMN workflow_review_request_workflow."baselineVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_review_request_workflow."baselineVersionId" IS 'Published workflow_history version captured when the review was approved';


--
-- Name: workflow_statistics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_statistics (
    count bigint DEFAULT 0,
    "latestEvent" timestamp(3) with time zone,
    name character varying(128) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "rootCount" bigint DEFAULT 0,
    id integer NOT NULL,
    "workflowName" character varying(128)
);


--
-- Name: workflow_statistics_delta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_statistics_delta (
    id bigint NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    name character varying(128) NOT NULL,
    "rootCountDelta" smallint NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "workflowName" character varying(128)
)
WITH (autovacuum_vacuum_scale_factor='0.0', autovacuum_vacuum_threshold='1000', autovacuum_vacuum_cost_delay='0');


--
-- Name: workflow_statistics_delta_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.workflow_statistics_delta ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.workflow_statistics_delta_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: workflow_statistics_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.workflow_statistics_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: workflow_statistics_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.workflow_statistics_id_seq OWNED BY public.workflow_statistics.id;


--
-- Name: workflow_suggestion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_suggestion (
    id character varying(36) NOT NULL,
    "workflowId" character varying(36) NOT NULL,
    "projectId" character varying(36) NOT NULL,
    "backgroundUserId" uuid NOT NULL,
    "expectedBaseline" json NOT NULL,
    state character varying(16) NOT NULL,
    "closedReason" character varying(16),
    "closedAt" timestamp(3) with time zone,
    payload json NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "resultKind" character varying(16) NOT NULL,
    "appliedVersionId" character varying(36),
    "appliedChecksum" character varying(64),
    "appliedAction" character varying(32),
    "appliedActorId" uuid,
    CONSTRAINT "CHK_workflow_suggestion_appliedAction" CHECK ((("appliedAction")::text = ANY ((ARRAY['apply'::character varying, 'approve-and-publish'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_suggestion_closedReason" CHECK ((("closedReason")::text = ANY ((ARRAY['outdated'::character varying, 'applied'::character varying, 'discarded'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_suggestion_resultKind" CHECK ((("resultKind")::text = ANY ((ARRAY['fix_ready'::character varying, 'needs_you'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_suggestion_state" CHECK (((state)::text = ANY ((ARRAY['pending'::character varying, 'closed'::character varying])::text[])))
);


--
-- Name: COLUMN workflow_suggestion."workflowId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."workflowId" IS 'Target workflow';


--
-- Name: COLUMN workflow_suggestion."projectId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."projectId" IS 'Original owner project';


--
-- Name: COLUMN workflow_suggestion."backgroundUserId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."backgroundUserId" IS 'User who enabled the investigation';


--
-- Name: COLUMN workflow_suggestion."expectedBaseline"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."expectedBaseline" IS 'savedVersionId, publishedVersionId, and checksum captured from the original workflow';


--
-- Name: COLUMN workflow_suggestion.state; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion.state IS 'Suggestion lifecycle state';


--
-- Name: COLUMN workflow_suggestion."closedReason"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."closedReason" IS 'Reason the suggestion closed';


--
-- Name: COLUMN workflow_suggestion.payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion.payload IS 'Original workflow snapshot, candidate nodes and connections, explanation, and error context';


--
-- Name: COLUMN workflow_suggestion."resultKind"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."resultKind" IS 'Investigation outcome; only fix_ready permits Apply';


--
-- Name: COLUMN workflow_suggestion."appliedVersionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."appliedVersionId" IS 'Saved version ID retained after its history is deleted';


--
-- Name: COLUMN workflow_suggestion."appliedChecksum"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."appliedChecksum" IS 'SHA-256 checksum of the saved workflow';


--
-- Name: COLUMN workflow_suggestion."appliedAction"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."appliedAction" IS 'Action that saved the reviewed fix';


--
-- Name: COLUMN workflow_suggestion."appliedActorId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion."appliedActorId" IS 'Human actor ID retained after the user is deleted';


--
-- Name: workflow_suggestion_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflow_suggestion_activity (
    id character varying(36) NOT NULL,
    "suggestionId" character varying(36) NOT NULL,
    action character varying(16) NOT NULL,
    author character varying(16) NOT NULL,
    "createdAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "updatedAt" timestamp(3) with time zone DEFAULT CURRENT_TIMESTAMP(3) NOT NULL,
    "actorId" uuid,
    CONSTRAINT "CHK_workflow_suggestion_activity_action" CHECK (((action)::text = ANY ((ARRAY['submitted'::character varying, 'applied'::character varying, 'discarded'::character varying, 'outdated'::character varying, 'published'::character varying, 'publish_failed'::character varying])::text[]))),
    CONSTRAINT "CHK_workflow_suggestion_activity_author" CHECK (((author)::text = ANY ((ARRAY['assistant'::character varying, 'human'::character varying, 'system'::character varying])::text[])))
);


--
-- Name: COLUMN workflow_suggestion_activity.action; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion_activity.action IS 'Proposal activity action';


--
-- Name: COLUMN workflow_suggestion_activity.author; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion_activity.author IS 'Authorship, separate from the background user';


--
-- Name: COLUMN workflow_suggestion_activity."actorId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workflow_suggestion_activity."actorId" IS 'Human who took the action; null for Assistant and system activity';


--
-- Name: workflows_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workflows_tags (
    "workflowId" character varying(36) NOT NULL,
    "tagId" character varying(36) NOT NULL
);


--
-- Name: auth_provider_sync_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_provider_sync_history ALTER COLUMN id SET DEFAULT nextval('public.auth_provider_sync_history_id_seq'::regclass);


--
-- Name: execution_annotations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_annotations ALTER COLUMN id SET DEFAULT nextval('public.execution_annotations_id_seq'::regclass);


--
-- Name: execution_entity id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_entity ALTER COLUMN id SET DEFAULT nextval('public.execution_entity_id_seq'::regclass);


--
-- Name: execution_metadata id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_metadata ALTER COLUMN id SET DEFAULT nextval('public.execution_metadata_temp_id_seq'::regclass);


--
-- Name: instance_version_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_version_history ALTER COLUMN id SET DEFAULT nextval('public.instance_version_history_id_seq'::regclass);


--
-- Name: migrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations ALTER COLUMN id SET DEFAULT nextval('public.migrations_id_seq'::regclass);


--
-- Name: workflow_statistics id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_statistics ALTER COLUMN id SET DEFAULT nextval('public.workflow_statistics_id_seq'::regclass);


--
-- Name: binary_data CHK_binary_data_sourceType; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.binary_data
    ADD CONSTRAINT "CHK_binary_data_sourceType" CHECK ((("sourceType")::text = ANY ((ARRAY['execution'::character varying, 'chat_message_attachment'::character varying, 'agent_file'::character varying, 'agent_chat_attachment'::character varying, 'app_artifact'::character varying])::text[]))) NOT VALID;


--
-- Name: scheduled_job CHK_scheduled_job_timeoutSeconds; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.scheduled_job
    ADD CONSTRAINT "CHK_scheduled_job_timeoutSeconds" CHECK ((("timeoutSeconds" > 0) AND ("timeoutSeconds" <= 2147483))) NOT VALID;


--
-- Name: scheduled_task CHK_scheduled_task_timeoutSeconds; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.scheduled_task
    ADD CONSTRAINT "CHK_scheduled_task_timeoutSeconds" CHECK ((("timeoutSeconds" > 0) AND ("timeoutSeconds" <= 2147483))) NOT VALID;


--
-- Name: user CHK_user_kind; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."user"
    ADD CONSTRAINT "CHK_user_kind" CHECK (((kind)::text = ANY ((ARRAY['person'::character varying, 'service'::character varying])::text[]))) NOT VALID;


--
-- Name: test_run PK_011c050f566e9db509a0fadb9b9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run
    ADD CONSTRAINT "PK_011c050f566e9db509a0fadb9b9" PRIMARY KEY (id);


--
-- Name: project_secrets_provider_access PK_0402b7fcec5415246656f102f83; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_secrets_provider_access
    ADD CONSTRAINT "PK_0402b7fcec5415246656f102f83" PRIMARY KEY ("secretsProviderConnectionId", "projectId");


--
-- Name: agent_eval_rating PK_04b7709a435e0c07520ceb37393; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_rating
    ADD CONSTRAINT "PK_04b7709a435e0c07520ceb37393" PRIMARY KEY (id);


--
-- Name: skill_version PK_05167d59ac7599128e22400172d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill_version
    ADD CONSTRAINT "PK_05167d59ac7599128e22400172d" PRIMARY KEY (id);


--
-- Name: installed_packages PK_08cc9197c39b028c1e9beca225940576fd1a5804; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installed_packages
    ADD CONSTRAINT "PK_08cc9197c39b028c1e9beca225940576fd1a5804" PRIMARY KEY ("packageName");


--
-- Name: self_healing_result PK_0a772d117fddff1eaf6a759e1b6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "PK_0a772d117fddff1eaf6a759e1b6" PRIMARY KEY (id);


--
-- Name: agent_budget_applied_call PK_0d91039b74f93ae1bdfc485e2ba; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_budget_applied_call
    ADD CONSTRAINT "PK_0d91039b74f93ae1bdfc485e2ba" PRIMARY KEY ("callId");


--
-- Name: instance_ai_events PK_12489cd6197feeac2089acc7ef6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_events
    ADD CONSTRAINT "PK_12489cd6197feeac2089acc7ef6" PRIMARY KEY ("threadId", seq);


--
-- Name: mcp_registry_server PK_12fd89a1fb8489513b0a91f5d31; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mcp_registry_server
    ADD CONSTRAINT "PK_12fd89a1fb8489513b0a91f5d31" PRIMARY KEY (slug);


--
-- Name: workflow_publication_trigger_status PK_14aa18b83513fb92d7523909e02; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publication_trigger_status
    ADD CONSTRAINT "PK_14aa18b83513fb92d7523909e02" PRIMARY KEY ("workflowId", "nodeId");


--
-- Name: instance_ai_messages PK_156c6f287225e9befe0181bb02b; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_messages
    ADD CONSTRAINT "PK_156c6f287225e9befe0181bb02b" PRIMARY KEY (id);


--
-- Name: skill_file PK_160721f9e4c22026c16138af2a1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill_file
    ADD CONSTRAINT "PK_160721f9e4c22026c16138af2a1" PRIMARY KEY ("skillVersionId", path);


--
-- Name: agent_task_definition PK_1756c11c637903e97629a7a784a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_task_definition
    ADD CONSTRAINT "PK_1756c11c637903e97629a7a784a" PRIMARY KEY (id);


--
-- Name: execution_metadata PK_17a0b6284f8d626aae88e1c16e4; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_metadata
    ADD CONSTRAINT "PK_17a0b6284f8d626aae88e1c16e4" PRIMARY KEY (id);


--
-- Name: agent_thread_grants PK_18777b98ed446901dd7453424ce; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_thread_grants
    ADD CONSTRAINT "PK_18777b98ed446901dd7453424ce" PRIMARY KEY ("threadId", "grantKey");


--
-- Name: agent_skill_dependency PK_18a54f60491d3e2aa2200b70f4a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_skill_dependency
    ADD CONSTRAINT "PK_18a54f60491d3e2aa2200b70f4a" PRIMARY KEY ("agentId", "skillId");


--
-- Name: role_mapping_rule_project PK_198c5b5aea509d139274efcaf9a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping_rule_project
    ADD CONSTRAINT "PK_198c5b5aea509d139274efcaf9a" PRIMARY KEY ("roleMappingRuleId", "projectId");


--
-- Name: project_relation PK_1caaa312a5d7184a003be0f0cb6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_relation
    ADD CONSTRAINT "PK_1caaa312a5d7184a003be0f0cb6" PRIMARY KEY ("projectId", "userId");


--
-- Name: chat_hub_sessions PK_1eafef1273c70e4464fec703412; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_sessions
    ADD CONSTRAINT "PK_1eafef1273c70e4464fec703412" PRIMARY KEY (id);


--
-- Name: idempotency_key PK_213f125e14469be304f9ff1d452; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_key
    ADD CONSTRAINT "PK_213f125e14469be304f9ff1d452" PRIMARY KEY (id);


--
-- Name: agent_task_snapshot PK_2142a8bcda2360c3c5e34f82640; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_task_snapshot
    ADD CONSTRAINT "PK_2142a8bcda2360c3c5e34f82640" PRIMARY KEY ("versionId", "taskId");


--
-- Name: instance_ai_iteration_logs PK_21c2b214b44bc6c34a6d3551c90; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_iteration_logs
    ADD CONSTRAINT "PK_21c2b214b44bc6c34a6d3551c90" PRIMARY KEY (id);


--
-- Name: agent_execution_threads PK_22373dbf6ba6929d8ac50093309; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_threads
    ADD CONSTRAINT "PK_22373dbf6ba6929d8ac50093309" PRIMARY KEY (id);


--
-- Name: instance_ai_pending_confirmations PK_25c38179c8d45095b168adfff80; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_pending_confirmations
    ADD CONSTRAINT "PK_25c38179c8d45095b168adfff80" PRIMARY KEY ("requestId");


--
-- Name: type_availability_policy_scope PK_26178b723c376150b45eabdb8e7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.type_availability_policy_scope
    ADD CONSTRAINT "PK_26178b723c376150b45eabdb8e7" PRIMARY KEY (id);


--
-- Name: agents_memory_entry_sources PK_278f05e98e74baaaa93f52b4bab; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_sources
    ADD CONSTRAINT "PK_278f05e98e74baaaa93f52b4bab" PRIMARY KEY (id);


--
-- Name: folder_tag PK_27e4e00852f6b06a925a4d83a3e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folder_tag
    ADD CONSTRAINT "PK_27e4e00852f6b06a925a4d83a3e" PRIMARY KEY ("folderId", "tagId");


--
-- Name: agent_eval_run PK_280832ca3f1b43663cc0e25e77f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_run
    ADD CONSTRAINT "PK_280832ca3f1b43663cc0e25e77f" PRIMARY KEY (id);


--
-- Name: migration_finding_sync PK_2c7b962263dcafdf86a0ba7086d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_finding_sync
    ADD CONSTRAINT "PK_2c7b962263dcafdf86a0ba7086d" PRIMARY KEY ("targetVersion");


--
-- Name: trusted_source PK_2eea0a99b54a2022620817b1ffb; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_source
    ADD CONSTRAINT "PK_2eea0a99b54a2022620817b1ffb" PRIMARY KEY (id);


--
-- Name: app_artifact PK_307f7470d2b759f7c4bc056d3a5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_artifact
    ADD CONSTRAINT "PK_307f7470d2b759f7c4bc056d3a5" PRIMARY KEY (id);


--
-- Name: instance_ai_threads PK_35575100e45cdedeb89ae0643e9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_threads
    ADD CONSTRAINT "PK_35575100e45cdedeb89ae0643e9" PRIMARY KEY (id);


--
-- Name: role PK_35c9b140caaf6da09cfabb0d675; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role
    ADD CONSTRAINT "PK_35c9b140caaf6da09cfabb0d675" PRIMARY KEY (slug);


--
-- Name: workflow_suggestion_activity PK_382a74180d2539b68f5990db193; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion_activity
    ADD CONSTRAINT "PK_382a74180d2539b68f5990db193" PRIMARY KEY (id);


--
-- Name: secrets_provider_connection PK_4350ae85e76f9ba7df1370acb5d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.secrets_provider_connection
    ADD CONSTRAINT "PK_4350ae85e76f9ba7df1370acb5d" PRIMARY KEY (id);


--
-- Name: instance_ai_resources PK_45b5b0b6f715dae4292b86603d8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_resources
    ADD CONSTRAINT "PK_45b5b0b6f715dae4292b86603d8" PRIMARY KEY (id);


--
-- Name: workflow_review_request_reviewers PK_4715c6035e0ebc4f3e8716f1e34; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_reviewers
    ADD CONSTRAINT "PK_4715c6035e0ebc4f3e8716f1e34" PRIMARY KEY ("workflowReviewRequestId", "userId");


--
-- Name: agents_threads PK_4a3feb0a13ffe315c009cce64e5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_threads
    ADD CONSTRAINT "PK_4a3feb0a13ffe315c009cce64e5" PRIMARY KEY (id);


--
-- Name: instance_monitoring_report PK_4a5cb8aa51c67e4f5a7eb0f9509; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_monitoring_report
    ADD CONSTRAINT "PK_4a5cb8aa51c67e4f5a7eb0f9509" PRIMARY KEY (id);


--
-- Name: agent_workflow_dependency PK_4b9cb5e8db0dd16bb843b76465a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_workflow_dependency
    ADD CONSTRAINT "PK_4b9cb5e8db0dd16bb843b76465a" PRIMARY KEY ("agentId", "workflowId");


--
-- Name: project PK_4d68b1358bb5b766d3e78f32f57; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project
    ADD CONSTRAINT "PK_4d68b1358bb5b766d3e78f32f57" PRIMARY KEY (id);


--
-- Name: instance_ai_observations PK_4d9b514cdf0f0b577650caf2ac2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observations
    ADD CONSTRAINT "PK_4d9b514cdf0f0b577650caf2ac2" PRIMARY KEY (id);


--
-- Name: agent_channel_status PK_4e1ca943734d575679a56f4da90; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_channel_status
    ADD CONSTRAINT "PK_4e1ca943734d575679a56f4da90" PRIMARY KEY ("agentId", "integrationType", "credentialId", "hostId");


--
-- Name: self_healing_configuration_workflow PK_4e321fd18a7352bced022188f93; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_workflow
    ADD CONSTRAINT "PK_4e321fd18a7352bced022188f93" PRIMARY KEY ("configurationId", "workflowId");


--
-- Name: agent_checkpoints PK_50a27cbafa6806c9b162304b5fd; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_checkpoints
    ADD CONSTRAINT "PK_50a27cbafa6806c9b162304b5fd" PRIMARY KEY ("runId");


--
-- Name: dynamic_credential_entry PK_5135ffcabecad4727ff6b9b803d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_entry
    ADD CONSTRAINT "PK_5135ffcabecad4727ff6b9b803d" PRIMARY KEY (credential_id, subject_id, resolver_id);


--
-- Name: workflow_dependency PK_52325e34cd7a2f0f67b0f3cad65; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_dependency
    ADD CONSTRAINT "PK_52325e34cd7a2f0f67b0f3cad65" PRIMARY KEY (id);


--
-- Name: workflow_suggestion PK_529f3c424f40b3174e5e77e1cf3; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion
    ADD CONSTRAINT "PK_529f3c424f40b3174e5e77e1cf3" PRIMARY KEY (id);


--
-- Name: instance_ai_checkpoints PK_5315a45f0846d1f9d128c18a2ed; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_checkpoints
    ADD CONSTRAINT "PK_5315a45f0846d1f9d128c18a2ed" PRIMARY KEY (key);


--
-- Name: agent_credential_dependency PK_546f5d9cfaf5ea78efcc6f5d0a2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_credential_dependency
    ADD CONSTRAINT "PK_546f5d9cfaf5ea78efcc6f5d0a2" PRIMARY KEY ("agentId", "credentialId");


--
-- Name: instance_ai_thread_grants PK_56107d26ebeabf780c5cf311d66; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_thread_grants
    ADD CONSTRAINT "PK_56107d26ebeabf780c5cf311d66" PRIMARY KEY ("threadId", "userId", "grantKey");


--
-- Name: invalid_auth_token PK_5779069b7235b256d91f7af1a15; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invalid_auth_token
    ADD CONSTRAINT "PK_5779069b7235b256d91f7af1a15" PRIMARY KEY (token);


--
-- Name: evaluation_config PK_59c14dccf8989df94070c2dcfda; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_config
    ADD CONSTRAINT "PK_59c14dccf8989df94070c2dcfda" PRIMARY KEY (id);


--
-- Name: migration_workflow_owner PK_59cde25bbb0edbb82286e4806d2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_workflow_owner
    ADD CONSTRAINT "PK_59cde25bbb0edbb82286e4806d2" PRIMARY KEY ("workflowId");


--
-- Name: workflow_review_activity_comment PK_5a2a7dea8b7e6afa1001129da27; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_activity_comment
    ADD CONSTRAINT "PK_5a2a7dea8b7e6afa1001129da27" PRIMARY KEY (id);


--
-- Name: instance_ai_observation_cursors PK_5b6319b2e9a37c1064a72428f9a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observation_cursors
    ADD CONSTRAINT "PK_5b6319b2e9a37c1064a72428f9a" PRIMARY KEY ("observationScopeId");


--
-- Name: shared_workflow PK_5ba87620386b847201c9531c58f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_workflow
    ADD CONSTRAINT "PK_5ba87620386b847201c9531c58f" PRIMARY KEY ("workflowId", "projectId");


--
-- Name: workflow_published_version PK_5c76fb7ee939fe2530374d3f75a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_published_version
    ADD CONSTRAINT "PK_5c76fb7ee939fe2530374d3f75a" PRIMARY KEY ("workflowId");


--
-- Name: instance_ai_thread_tabs PK_61fc902b3494c9b06fbb86a7664; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_thread_tabs
    ADD CONSTRAINT "PK_61fc902b3494c9b06fbb86a7664" PRIMARY KEY ("threadId", "userId");


--
-- Name: folder PK_6278a41a706740c94c02e288df8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folder
    ADD CONSTRAINT "PK_6278a41a706740c94c02e288df8" PRIMARY KEY (id);


--
-- Name: agent_history PK_65ffcfe7a8e112fb826311fb092; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_history
    ADD CONSTRAINT "PK_65ffcfe7a8e112fb826311fb092" PRIMARY KEY ("versionId");


--
-- Name: migration_finding PK_6673f5c38158b0d3c0e96f9f57d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_finding
    ADD CONSTRAINT "PK_6673f5c38158b0d3c0e96f9f57d" PRIMARY KEY (id);


--
-- Name: data_table_column PK_673cb121ee4a8a5e27850c72c51; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_table_column
    ADD CONSTRAINT "PK_673cb121ee4a8a5e27850c72c51" PRIMARY KEY (id);


--
-- Name: agent_files PK_692920e59217af7d124cd95106f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_files
    ADD CONSTRAINT "PK_692920e59217af7d124cd95106f" PRIMARY KEY (id);


--
-- Name: chat_hub_tools PK_696d26426c704fba79b2c195ef5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_tools
    ADD CONSTRAINT "PK_696d26426c704fba79b2c195ef5" PRIMARY KEY (id);


--
-- Name: annotation_tag_entity PK_69dfa041592c30bbc0d4b84aa00; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.annotation_tag_entity
    ADD CONSTRAINT "PK_69dfa041592c30bbc0d4b84aa00" PRIMARY KEY (id);


--
-- Name: user_favorites PK_6c472a19a7423cfbbf6b7c75939; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT "PK_6c472a19a7423cfbbf6b7c75939" PRIMARY KEY (id);


--
-- Name: agent_background_job PK_6e0db58281aa2b4c956dc0d58e9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_background_job
    ADD CONSTRAINT "PK_6e0db58281aa2b4c956dc0d58e9" PRIMARY KEY (id);


--
-- Name: promotion_provider PK_6e968555ff44699f59ad10be765; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_provider
    ADD CONSTRAINT "PK_6e968555ff44699f59ad10be765" PRIMARY KEY (id);


--
-- Name: project_pool_settings PK_6f5617b5fb0db43f92e39f5b626; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_pool_settings
    ADD CONSTRAINT "PK_6f5617b5fb0db43f92e39f5b626" PRIMARY KEY ("projectId");


--
-- Name: instance_ai_observational_memory PK_7192dd00cddba039bf1d3e6a098; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observational_memory
    ADD CONSTRAINT "PK_7192dd00cddba039bf1d3e6a098" PRIMARY KEY (id);


--
-- Name: agent_message_queue PK_733d8c959a6057f04f4da5ab721; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_message_queue
    ADD CONSTRAINT "PK_733d8c959a6057f04f4da5ab721" PRIMARY KEY (id);


--
-- Name: self_healing_investigation PK_735895e1c137cd827884cfa843a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_investigation
    ADD CONSTRAINT "PK_735895e1c137cd827884cfa843a" PRIMARY KEY (id);


--
-- Name: promotion_environment PK_740c935ab8d2563fe8cb61c7b3b; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_environment
    ADD CONSTRAINT "PK_740c935ab8d2563fe8cb61c7b3b" PRIMARY KEY (id);


--
-- Name: oauth_refresh_tokens PK_74abaed0b30711b6532598b0392; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_refresh_tokens
    ADD CONSTRAINT "PK_74abaed0b30711b6532598b0392" PRIMARY KEY (token);


--
-- Name: dynamic_credential_user_entry PK_74f548e633abc66dc27c8f0ca77; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_user_entry
    ADD CONSTRAINT "PK_74f548e633abc66dc27c8f0ca77" PRIMARY KEY ("credentialId", "userId", "resolverId");


--
-- Name: agent_chat_subscriptions PK_76598cf91038bee1f3ac94c94bc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_chat_subscriptions
    ADD CONSTRAINT "PK_76598cf91038bee1f3ac94c94bc" PRIMARY KEY ("agentId", "integrationType", "credentialId", "threadId");


--
-- Name: chat_hub_messages PK_7704a5add6baed43eef835f0bfb; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "PK_7704a5add6baed43eef835f0bfb" PRIMARY KEY (id);


--
-- Name: execution_annotations PK_7afcf93ffa20c4252869a7c6a23; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_annotations
    ADD CONSTRAINT "PK_7afcf93ffa20c4252869a7c6a23" PRIMARY KEY (id);


--
-- Name: workflow_publication_retry_state PK_7b73bc41b329a0d7ad736f79bb2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publication_retry_state
    ADD CONSTRAINT "PK_7b73bc41b329a0d7ad736f79bb2" PRIMARY KEY ("workflowId");


--
-- Name: type_availability_policy PK_7dc9809c6d53a6b8b8a62cd7798; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.type_availability_policy
    ADD CONSTRAINT "PK_7dc9809c6d53a6b8b8a62cd7798" PRIMARY KEY (id);


--
-- Name: agents_observation_locks PK_7e2e315162ac3d80587e15ac2c3; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observation_locks
    ADD CONSTRAINT "PK_7e2e315162ac3d80587e15ac2c3" PRIMARY KEY ("agentId", "observationScopeId", "taskKind");


--
-- Name: credential_dependency PK_80212729ed0ffa0709417ab28f4; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credential_dependency
    ADD CONSTRAINT "PK_80212729ed0ffa0709417ab28f4" PRIMARY KEY (id);


--
-- Name: agents_messages PK_81020dc608dfb0af1ede386d907; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_messages
    ADD CONSTRAINT "PK_81020dc608dfb0af1ede386d907" PRIMARY KEY (id);


--
-- Name: ai_builder_temporary_workflow PK_85a87a1ba0f61999fe11dc56325; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_builder_temporary_workflow
    ADD CONSTRAINT "PK_85a87a1ba0f61999fe11dc56325" PRIMARY KEY ("workflowId");


--
-- Name: oauth_user_consents PK_85b9ada746802c8993103470f05; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_user_consents
    ADD CONSTRAINT "PK_85b9ada746802c8993103470f05" PRIMARY KEY (id);


--
-- Name: instance_version_history PK_874f58cb616935bf49d9dbd67e9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_version_history
    ADD CONSTRAINT "PK_874f58cb616935bf49d9dbd67e9" PRIMARY KEY (id);


--
-- Name: chat_hub_session_tools PK_87aea76ff4c274c4a5ac838ebe3; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_session_tools
    ADD CONSTRAINT "PK_87aea76ff4c274c4a5ac838ebe3" PRIMARY KEY ("sessionId", "toolId");


--
-- Name: scheduled_job PK_893185383f029ca8d57bb781fa8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_job
    ADD CONSTRAINT "PK_893185383f029ca8d57bb781fa8" PRIMARY KEY (id);


--
-- Name: migrations PK_8c82d7f526340ab734260ea46be; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations
    ADD CONSTRAINT "PK_8c82d7f526340ab734260ea46be" PRIMARY KEY (id);


--
-- Name: installed_nodes PK_8ebd28194e4f792f96b5933423fc439df97d9689; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installed_nodes
    ADD CONSTRAINT "PK_8ebd28194e4f792f96b5933423fc439df97d9689" PRIMARY KEY (name);


--
-- Name: shared_credentials PK_8ef3a59796a228913f251779cff; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_credentials
    ADD CONSTRAINT "PK_8ef3a59796a228913f251779cff" PRIMARY KEY ("credentialsId", "projectId");


--
-- Name: test_case_execution PK_90c121f77a78a6580e94b794bce; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT "PK_90c121f77a78a6580e94b794bce" PRIMARY KEY (id);


--
-- Name: instance_ai_workflow_snapshots PK_93f2696eb321dfe1d7defe7073f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_workflow_snapshots
    ADD CONSTRAINT "PK_93f2696eb321dfe1d7defe7073f" PRIMARY KEY ("runId", "workflowName");


--
-- Name: app PK_9478629fc093d229df09e560aea; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app
    ADD CONSTRAINT "PK_9478629fc093d229df09e560aea" PRIMARY KEY (id);


--
-- Name: deployment_key PK_94bb7aeb5def5a0284a5fe9f9a0; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deployment_key
    ADD CONSTRAINT "PK_94bb7aeb5def5a0284a5fe9f9a0" PRIMARY KEY (id);


--
-- Name: type_availability_policy_attachment PK_96c1ba2b399ed0aabb047d04f07; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.type_availability_policy_attachment
    ADD CONSTRAINT "PK_96c1ba2b399ed0aabb047d04f07" PRIMARY KEY ("scopeId", "policyId");


--
-- Name: user_api_keys PK_978fa5caa3468f463dac9d92e69; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_api_keys
    ADD CONSTRAINT "PK_978fa5caa3468f463dac9d92e69" PRIMARY KEY (id);


--
-- Name: execution_annotation_tags PK_979ec03d31294cca484be65d11f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_annotation_tags
    ADD CONSTRAINT "PK_979ec03d31294cca484be65d11f" PRIMARY KEY ("annotationId", "tagId");


--
-- Name: instance_credential_assignment PK_984b0a98726485c9a330cde6b2f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_credential_assignment
    ADD CONSTRAINT "PK_984b0a98726485c9a330cde6b2f" PRIMARY KEY ("credentialUseId");


--
-- Name: trusted_key_source PK_99e8908ce2c2cdccce487db7fc6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_key_source
    ADD CONSTRAINT "PK_99e8908ce2c2cdccce487db7fc6" PRIMARY KEY (id);


--
-- Name: agents_observations PK_9ad319654d12c2649f7caf27135; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observations
    ADD CONSTRAINT "PK_9ad319654d12c2649f7caf27135" PRIMARY KEY (id);


--
-- Name: agent_chat_attachments PK_9c1250f77b41d1a0e71a3f1414a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_chat_attachments
    ADD CONSTRAINT "PK_9c1250f77b41d1a0e71a3f1414a" PRIMARY KEY (id);


--
-- Name: agents PK_9c653f28ae19c5884d5baf6a1d9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents
    ADD CONSTRAINT "PK_9c653f28ae19c5884d5baf6a1d9" PRIMARY KEY (id);


--
-- Name: skill PK_a0d33334424e64fb78dc3ce7196; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill
    ADD CONSTRAINT "PK_a0d33334424e64fb78dc3ce7196" PRIMARY KEY (id);


--
-- Name: agent_plan_history PK_a643cfc7a42df9e579ab05a7950; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_plan_history
    ADD CONSTRAINT "PK_a643cfc7a42df9e579ab05a7950" PRIMARY KEY ("planId", revision);


--
-- Name: agents_memory_entry_locks PK_a8e0f570d04a174292bea104ae6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_locks
    ADD CONSTRAINT "PK_a8e0f570d04a174292bea104ae6" PRIMARY KEY ("agentId", "resourceId");


--
-- Name: trusted_source_identity PK_aaeab0a64d04b4c5620140f0221; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_source_identity
    ADD CONSTRAINT "PK_aaeab0a64d04b4c5620140f0221" PRIMARY KEY ("sourceId", subject);


--
-- Name: agent_eval_dataset PK_ac887efbb3580a577f1442cfa89; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_dataset
    ADD CONSTRAINT "PK_ac887efbb3580a577f1442cfa89" PRIMARY KEY (id);


--
-- Name: workflow_review_request PK_ae17b90023bcd05e003cd8f64dc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request
    ADD CONSTRAINT "PK_ae17b90023bcd05e003cd8f64dc" PRIMARY KEY (id);


--
-- Name: workflow_review_request_authors PK_ae197bb5135d422f6392a879e0c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_authors
    ADD CONSTRAINT "PK_ae197bb5135d422f6392a879e0c" PRIMARY KEY ("workflowReviewRequestId", "userId");


--
-- Name: webhook_entity PK_b21ace2e13596ccd87dc9bf4ea6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_entity
    ADD CONSTRAINT "PK_b21ace2e13596ccd87dc9bf4ea6" PRIMARY KEY ("webhookPath", method);


--
-- Name: promotion_environment_project PK_b24efcd0701a03db59013dbafc8; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_environment_project
    ADD CONSTRAINT "PK_b24efcd0701a03db59013dbafc8" PRIMARY KEY ("projectId", direction);


--
-- Name: workflow_publication_outbox PK_b3e2eeee36a4bd044d56468d311; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publication_outbox
    ADD CONSTRAINT "PK_b3e2eeee36a4bd044d56468d311" PRIMARY KEY (id);


--
-- Name: insights_by_period PK_b606942249b90cc39b0265f0575; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_by_period
    ADD CONSTRAINT "PK_b606942249b90cc39b0265f0575" PRIMARY KEY (id);


--
-- Name: workflow_history PK_b6572dd6173e4cd06fe79937b58; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_history
    ADD CONSTRAINT "PK_b6572dd6173e4cd06fe79937b58" PRIMARY KEY ("versionId");


--
-- Name: dynamic_credential_resolver PK_b76cfb088dcdaf5275e9980bb64; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_resolver
    ADD CONSTRAINT "PK_b76cfb088dcdaf5275e9980bb64" PRIMARY KEY (id);


--
-- Name: agent_execution PK_ba438acc8532addc12d1ef17049; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution
    ADD CONSTRAINT "PK_ba438acc8532addc12d1ef17049" PRIMARY KEY (id);


--
-- Name: workflow_review_request_workflow PK_be3bf4facb054cf2b2b116b3b9c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_workflow
    ADD CONSTRAINT "PK_be3bf4facb054cf2b2b116b3b9c" PRIMARY KEY (id);


--
-- Name: agents_memory_entries PK_bfbc45dc88f66fae4e4b4a15fec; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entries
    ADD CONSTRAINT "PK_bfbc45dc88f66fae4e4b4a15fec" PRIMARY KEY (id);


--
-- Name: scope PK_bfc45df0481abd7f355d6187da1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scope
    ADD CONSTRAINT "PK_bfc45df0481abd7f355d6187da1" PRIMARY KEY (slug);


--
-- Name: agent_plan PK_c2b705709b763e796e29b1f6282; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_plan
    ADD CONSTRAINT "PK_c2b705709b763e796e29b1f6282" PRIMARY KEY (id);


--
-- Name: activity_event PK_c2c1e9fdda754a6bf7f664d7e04; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event
    ADD CONSTRAINT "PK_c2c1e9fdda754a6bf7f664d7e04" PRIMARY KEY (id);


--
-- Name: oauth_clients PK_c4759172d3431bae6f04e678e0d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_clients
    ADD CONSTRAINT "PK_c4759172d3431bae6f04e678e0d" PRIMARY KEY (id);


--
-- Name: workflow_publish_history PK_c788f7caf88e91e365c97d6d04a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publish_history
    ADD CONSTRAINT "PK_c788f7caf88e91e365c97d6d04a" PRIMARY KEY (id);


--
-- Name: self_healing_configuration_reviewer PK_c986489025d4299c71802ee4b86; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_reviewer
    ADD CONSTRAINT "PK_c986489025d4299c71802ee4b86" PRIMARY KEY ("configurationId", "userId");


--
-- Name: processed_data PK_ca04b9d8dc72de268fe07a65773; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.processed_data
    ADD CONSTRAINT "PK_ca04b9d8dc72de268fe07a65773" PRIMARY KEY ("workflowId", context);


--
-- Name: agent_budget_spend PK_ca88e3ef81cc367fc55807e582c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_budget_spend
    ADD CONSTRAINT "PK_ca88e3ef81cc367fc55807e582c" PRIMARY KEY (key);


--
-- Name: chat_hub_agent_tools PK_cc8806fdea48297a7d497035d72; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_agent_tools
    ADD CONSTRAINT "PK_cc8806fdea48297a7d497035d72" PRIMARY KEY ("agentId", "toolId");


--
-- Name: agent_execution_message_links PK_cf07f3f98aad61dbb08fac1cdb9; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_message_links
    ADD CONSTRAINT "PK_cf07f3f98aad61dbb08fac1cdb9" PRIMARY KEY ("executionId", "messageId");


--
-- Name: agent_eval_result PK_d40a22dc56dc200313c1f0e41ac; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_result
    ADD CONSTRAINT "PK_d40a22dc56dc200313c1f0e41ac" PRIMARY KEY (id);


--
-- Name: agents_memory_entry_candidates PK_d5c36484cafd23222df4c564159; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_candidates
    ADD CONSTRAINT "PK_d5c36484cafd23222df4c564159" PRIMARY KEY (id);


--
-- Name: scheduled_task PK_d690af24e57e30594c1948af1e6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_task
    ADD CONSTRAINT "PK_d690af24e57e30594c1948af1e6" PRIMARY KEY (id);


--
-- Name: role_mapping_rule PK_d772c8ec1a89b52d31c882bc560; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping_rule
    ADD CONSTRAINT "PK_d772c8ec1a89b52d31c882bc560" PRIMARY KEY (id);


--
-- Name: token_exchange_jti PK_d8e8a6f737d530fdd2dd716e89c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_exchange_jti
    ADD CONSTRAINT "PK_d8e8a6f737d530fdd2dd716e89c" PRIMARY KEY (jti);


--
-- Name: settings PK_dc0fe14e6d9943f268e7b119f69ab8bd; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT "PK_dc0fe14e6d9943f268e7b119f69ab8bd" PRIMARY KEY (key);


--
-- Name: trusted_key PK_dc7d93798f3dbb6959f974c97e1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_key
    ADD CONSTRAINT "PK_dc7d93798f3dbb6959f974c97e1" PRIMARY KEY ("sourceId", kid);


--
-- Name: oauth_access_tokens PK_dcd71f96a5d5f4bf79e67d322bf; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_access_tokens
    ADD CONSTRAINT "PK_dcd71f96a5d5f4bf79e67d322bf" PRIMARY KEY (token);


--
-- Name: agent_version_skill_dependency PK_df0a2577371b94f3c7008d81822; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_version_skill_dependency
    ADD CONSTRAINT "PK_df0a2577371b94f3c7008d81822" PRIMARY KEY ("agentVersionId", "skillId");


--
-- Name: data_table PK_e226d0001b9e6097cbfe70617cb; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_table
    ADD CONSTRAINT "PK_e226d0001b9e6097cbfe70617cb" PRIMARY KEY (id);


--
-- Name: instance_ai_mcp_registry_connections PK_e34e4d15d78eabbe8217e33ef03; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_mcp_registry_connections
    ADD CONSTRAINT "PK_e34e4d15d78eabbe8217e33ef03" PRIMARY KEY (id);


--
-- Name: workflow_builder_session PK_e69ef0d385986e273423b0e8695; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_builder_session
    ADD CONSTRAINT "PK_e69ef0d385986e273423b0e8695" PRIMARY KEY (id);


--
-- Name: evaluation_collection PK_e720b6efc1e45b878ebb0b2ca30; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_collection
    ADD CONSTRAINT "PK_e720b6efc1e45b878ebb0b2ca30" PRIMARY KEY (id);


--
-- Name: ai_preference PK_e7dbbeec9da3e06f6a20669e6e7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_preference
    ADD CONSTRAINT "PK_e7dbbeec9da3e06f6a20669e6e7" PRIMARY KEY (id);


--
-- Name: user PK_ea8f538c94b6e352418254ed6474a81f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "PK_ea8f538c94b6e352418254ed6474a81f" PRIMARY KEY (id);


--
-- Name: agents_observation_cursors PK_eb777ac57ab872d38f8ebd19317; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observation_cursors
    ADD CONSTRAINT "PK_eb777ac57ab872d38f8ebd19317" PRIMARY KEY ("agentId", "observationScopeId");


--
-- Name: insights_raw PK_ec15125755151e3a7e00e00014f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_raw
    ADD CONSTRAINT "PK_ec15125755151e3a7e00e00014f" PRIMARY KEY (id);


--
-- Name: poller_state PK_eda59336a5dd1e6a12f4d4b7287; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poller_state
    ADD CONSTRAINT "PK_eda59336a5dd1e6a12f4d4b7287" PRIMARY KEY ("workflowId", "nodeId");


--
-- Name: workflow_review_activity PK_f1e66ba0b645dec566057ad21e6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_activity
    ADD CONSTRAINT "PK_f1e66ba0b645dec566057ad21e6" PRIMARY KEY (id);


--
-- Name: app_version PK_f2573b981a7eac664875e7483ac; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_version
    ADD CONSTRAINT "PK_f2573b981a7eac664875e7483ac" PRIMARY KEY (id);


--
-- Name: chat_hub_agents PK_f39a3b36bbdf0e2979ddb21cf78; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_agents
    ADD CONSTRAINT "PK_f39a3b36bbdf0e2979ddb21cf78" PRIMARY KEY (id);


--
-- Name: insights_metadata PK_f448a94c35218b6208ce20cf5a1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_metadata
    ADD CONSTRAINT "PK_f448a94c35218b6208ce20cf5a1" PRIMARY KEY ("metaId");


--
-- Name: agent_task_run_lock PK_f593adaf7230e964d3c25deda64; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_task_run_lock
    ADD CONSTRAINT "PK_f593adaf7230e964d3c25deda64" PRIMARY KEY ("agentId", "taskId");


--
-- Name: promotion_run PK_f5b941d810bf2eb7a5f8327f446; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_run
    ADD CONSTRAINT "PK_f5b941d810bf2eb7a5f8327f446" PRIMARY KEY (id);


--
-- Name: agents_resources PK_fa6b20b2d31a9991529dbf8ef7d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_resources
    ADD CONSTRAINT "PK_fa6b20b2d31a9991529dbf8ef7d" PRIMARY KEY (id);


--
-- Name: oauth_authorization_codes PK_fb91ab932cfbd694061501cc20f; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_authorization_codes
    ADD CONSTRAINT "PK_fb91ab932cfbd694061501cc20f" PRIMARY KEY (code);


--
-- Name: binary_data PK_fc3691585b39408bb0551122af6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.binary_data
    ADD CONSTRAINT "PK_fc3691585b39408bb0551122af6" PRIMARY KEY ("fileId");


--
-- Name: instance_ai_observation_locks PK_fc491dd378b9448655c3c683f85; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observation_locks
    ADD CONSTRAINT "PK_fc491dd378b9448655c3c683f85" PRIMARY KEY ("observationScopeId", "taskKind");


--
-- Name: promotion_review PK_fe93e2f1add228dc14d3330c8e5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_review
    ADD CONSTRAINT "PK_fe93e2f1add228dc14d3330c8e5" PRIMARY KEY (id);


--
-- Name: self_healing_configuration PK_ffe1ae2a729e3035ddbdc5f22b6; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration
    ADD CONSTRAINT "PK_ffe1ae2a729e3035ddbdc5f22b6" PRIMARY KEY (id);


--
-- Name: role_scope PK_role_scope; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_scope
    ADD CONSTRAINT "PK_role_scope" PRIMARY KEY ("roleSlug", "scopeSlug");


--
-- Name: oauth_user_consents UQ_083721d99ce8db4033e2958ebb4; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_user_consents
    ADD CONSTRAINT "UQ_083721d99ce8db4033e2958ebb4" UNIQUE ("userId", "clientId");


--
-- Name: evaluation_config UQ_3c3c99a712e971835c52292e44c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_config
    ADD CONSTRAINT "UQ_3c3c99a712e971835c52292e44c" UNIQUE ("workflowId", name);


--
-- Name: data_table_column UQ_8082ec4890f892f0bc77473a123; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_table_column
    ADD CONSTRAINT "UQ_8082ec4890f892f0bc77473a123" UNIQUE ("dataTableId", name);


--
-- Name: skill_version UQ_93bb78a1eb4e0890fac6b69df95; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill_version
    ADD CONSTRAINT "UQ_93bb78a1eb4e0890fac6b69df95" UNIQUE ("skillId", version);


--
-- Name: data_table UQ_b23096ef747281ac944d28e8b0d; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_table
    ADD CONSTRAINT "UQ_b23096ef747281ac944d28e8b0d" UNIQUE ("projectId", name);


--
-- Name: role_mapping_rule UQ_b33ac896ad3099fc8de36fdc1c4; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping_rule
    ADD CONSTRAINT "UQ_b33ac896ad3099fc8de36fdc1c4" UNIQUE (type, "order");


--
-- Name: user_favorites UQ_cf6ae658ead9ffc124723413c65; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT "UQ_cf6ae658ead9ffc124723413c65" UNIQUE ("userId", "resourceId", "resourceType");


--
-- Name: user UQ_e12875dfb3b1d92d7d7c5377e2; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e2" UNIQUE (email);


--
-- Name: workflow_builder_session UQ_ec2aa73632932d485a1d5192ce1; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_builder_session
    ADD CONSTRAINT "UQ_ec2aa73632932d485a1d5192ce1" UNIQUE ("workflowId", "userId");


--
-- Name: auth_identity auth_identity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_identity
    ADD CONSTRAINT auth_identity_pkey PRIMARY KEY ("providerId", "providerType");


--
-- Name: auth_provider_sync_history auth_provider_sync_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_provider_sync_history
    ADD CONSTRAINT auth_provider_sync_history_pkey PRIMARY KEY (id);


--
-- Name: credentials_entity credentials_entity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credentials_entity
    ADD CONSTRAINT credentials_entity_pkey PRIMARY KEY (id);


--
-- Name: event_destinations event_destinations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_destinations
    ADD CONSTRAINT event_destinations_pkey PRIMARY KEY (id);


--
-- Name: execution_data execution_data_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_data
    ADD CONSTRAINT execution_data_pkey PRIMARY KEY ("executionId");


--
-- Name: execution_entity pk_e3e63bbf986767844bbe1166d4e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_entity
    ADD CONSTRAINT pk_e3e63bbf986767844bbe1166d4e PRIMARY KEY (id);


--
-- Name: workflows_tags pk_workflows_tags; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflows_tags
    ADD CONSTRAINT pk_workflows_tags PRIMARY KEY ("workflowId", "tagId");


--
-- Name: tag_entity tag_entity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tag_entity
    ADD CONSTRAINT tag_entity_pkey PRIMARY KEY (id);


--
-- Name: variables variables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.variables
    ADD CONSTRAINT variables_pkey PRIMARY KEY (id);


--
-- Name: workflow_entity workflow_entity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_entity
    ADD CONSTRAINT workflow_entity_pkey PRIMARY KEY (id);


--
-- Name: workflow_statistics_delta workflow_statistics_delta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_statistics_delta
    ADD CONSTRAINT workflow_statistics_delta_pkey PRIMARY KEY (id);


--
-- Name: workflow_statistics workflow_statistics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_statistics
    ADD CONSTRAINT workflow_statistics_pkey PRIMARY KEY (id);


--
-- Name: IDX_02751202c9a2ad75f2d8e14f5e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_02751202c9a2ad75f2d8e14f5e" ON public.instance_ai_iteration_logs USING btree ("threadId", "taskKey", "createdAt");


--
-- Name: IDX_0468a9dc35597314e641d4722a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0468a9dc35597314e641d4722a" ON public.agent_execution_threads USING btree ("agentId");


--
-- Name: IDX_068f21aefba31ae621482f396d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_068f21aefba31ae621482f396d" ON public.agent_skill_dependency USING btree ("skillId");


--
-- Name: IDX_070b5de842ece9ccdda0d9738b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_070b5de842ece9ccdda0d9738b" ON public.workflow_publish_history USING btree ("workflowId", "versionId");


--
-- Name: IDX_07cb1e4a302629c5fa5d74d2bb; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_07cb1e4a302629c5fa5d74d2bb" ON public.agents_observations USING btree ("agentId", "observationScopeId", status);


--
-- Name: IDX_0a8f9425ffdc01cce5876bc624; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0a8f9425ffdc01cce5876bc624" ON public.self_healing_configuration USING btree ("projectId");


--
-- Name: IDX_0babdf6e3b897a86fe4678355e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0babdf6e3b897a86fe4678355e" ON public.instance_ai_pending_confirmations USING btree ("checkpointKey");


--
-- Name: IDX_0d5db648188d338df7fb2a8064; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0d5db648188d338df7fb2a8064" ON public.instance_ai_observations USING btree ("observationScopeId", status, "createdAt", id);


--
-- Name: IDX_0e2f8bf92a7a9c88b89670f701; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0e2f8bf92a7a9c88b89670f701" ON public.agent_execution_threads USING btree ("projectId");


--
-- Name: IDX_0edf1226b77ddc525eae493807; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0edf1226b77ddc525eae493807" ON public.agents_memory_entries USING btree ("supersededBy");


--
-- Name: IDX_0f273c2cd9e1a097a8ba044fe9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_0f273c2cd9e1a097a8ba044fe9" ON public.workflow_suggestion USING btree ("projectId");


--
-- Name: IDX_10fe500ee8877351841799369b; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_10fe500ee8877351841799369b" ON public.agent_execution_message_links USING btree ("executionId", direction, "position");


--
-- Name: IDX_127ee1078ffa952bb37b511efa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_127ee1078ffa952bb37b511efa" ON public.agents_observations USING btree ("supersededBy");


--
-- Name: IDX_1443a75e59adbfb796071d6639; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_1443a75e59adbfb796071d6639" ON public.agents_memory_entries USING btree ("resourceId");


--
-- Name: IDX_14f68deffaf858465715995508; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_14f68deffaf858465715995508" ON public.folder USING btree ("projectId", id);


--
-- Name: IDX_16db3adb7b19df1ee55ff06b27; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_16db3adb7b19df1ee55ff06b27" ON public.instance_ai_mcp_registry_connections USING btree ("userId", "serverSlug", "credentialId");


--
-- Name: IDX_1d11050a381548c42c32cc25c4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_1d11050a381548c42c32cc25c4" ON public.user_favorites USING btree ("resourceType", "resourceId");


--
-- Name: IDX_1d8ab99d5861c9388d2dc1cf73; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_1d8ab99d5861c9388d2dc1cf73" ON public.insights_metadata USING btree ("workflowId");


--
-- Name: IDX_1dd5c393ad0517be3c31a7af83; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_1dd5c393ad0517be3c31a7af83" ON public.user_favorites USING btree ("userId");


--
-- Name: IDX_1e31657f5fe46816c34be7c1b4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_1e31657f5fe46816c34be7c1b4" ON public.workflow_history USING btree ("workflowId");


--
-- Name: IDX_1eeb64cb9d66a927988de759e6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_1eeb64cb9d66a927988de759e6" ON public.instance_ai_messages USING btree ("threadId");


--
-- Name: IDX_1ef35bac35d20bdae979d917a3; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_1ef35bac35d20bdae979d917a3" ON public.user_api_keys USING btree ("apiKey");


--
-- Name: IDX_2349d84b4f2a660fc264f38fef; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_2349d84b4f2a660fc264f38fef" ON public.agent_message_queue USING btree ("executionId");


--
-- Name: IDX_24923f35caa34c1f264576a791; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_24923f35caa34c1f264576a791" ON public.self_healing_investigation USING btree ("backgroundUserId");


--
-- Name: IDX_25289244569e505292cde510d7; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_25289244569e505292cde510d7" ON public.idempotency_key USING btree ("userId", "idempotencyKey");


--
-- Name: IDX_271ca62ab23c15694161fbfe70; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_271ca62ab23c15694161fbfe70" ON public.self_healing_configuration_workflow USING btree ("projectId", "workflowId");


--
-- Name: IDX_2ab536cbf97d71bad59517afee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_2ab536cbf97d71bad59517afee" ON public.app_version USING btree ("bundleArtifactId");


--
-- Name: IDX_2b04620d7af4060ba89412123e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_2b04620d7af4060ba89412123e" ON public.self_healing_configuration USING btree ("enabledById");


--
-- Name: IDX_2b23f3f24a70bebb990203b011; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_2b23f3f24a70bebb990203b011" ON public.instance_ai_checkpoints USING btree ("threadId");


--
-- Name: IDX_32cdd799675715fb1d2a8683e9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_32cdd799675715fb1d2a8683e9" ON public.instance_ai_events USING btree ("threadId", "runId");


--
-- Name: IDX_35a78869286c65d9330d02b88f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_35a78869286c65d9330d02b88f" ON public.role_mapping_rule_project USING btree ("projectId");


--
-- Name: IDX_38536b1937c55d305af4d69a97; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_38536b1937c55d305af4d69a97" ON public.idempotency_key USING btree ("createdAt");


--
-- Name: IDX_39b07732e819fb561d74c38763; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_39b07732e819fb561d74c38763" ON public.ai_builder_temporary_workflow USING btree ("threadId");


--
-- Name: IDX_39ca447735d378e365f4227abf; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_39ca447735d378e365f4227abf" ON public.agent_eval_run USING btree ("datasetId");


--
-- Name: IDX_3cb48b62bf261b7a6da666fee2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_3cb48b62bf261b7a6da666fee2" ON public.self_healing_result USING btree ("projectId");


--
-- Name: IDX_401b94abf83d1ac7a841f31330; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_401b94abf83d1ac7a841f31330" ON public.instance_ai_thread_grants USING btree ("userId");


--
-- Name: IDX_402ed37bff0d3134f6e782455e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_402ed37bff0d3134f6e782455e" ON public.skill USING btree ("projectId");


--
-- Name: IDX_40a2d1248a6d984f442de2fac1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_40a2d1248a6d984f442de2fac1" ON public.agent_eval_result USING btree ("runId");


--
-- Name: IDX_4109834dc3cb1c77748ed11e13; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_4109834dc3cb1c77748ed11e13" ON public.instance_ai_thread_tabs USING btree ("userId");


--
-- Name: IDX_451d387a182fa8dd8002dfc3a7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_451d387a182fa8dd8002dfc3a7" ON public.agents_memory_entry_sources USING btree ("threadId");


--
-- Name: IDX_45dafc48fe2ce95eac30fc8ffd; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_45dafc48fe2ce95eac30fc8ffd" ON public.agent_files USING btree ("agentId", "createdAt");


--
-- Name: IDX_4c72ebdb265d1775bf61147af0; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_4c72ebdb265d1775bf61147af0" ON public.chat_hub_tools USING btree ("ownerId", name);


--
-- Name: IDX_4cfd8a70ebb0a5b0cf047dca3c; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_4cfd8a70ebb0a5b0cf047dca3c" ON public.agents_observations USING btree ("observationScopeId");


--
-- Name: IDX_4ea340a1847ad0e40a0b0360fe; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_4ea340a1847ad0e40a0b0360fe" ON public.ai_preference USING btree ("projectId");


--
-- Name: IDX_501e2d1701a10e24fb69ab5fc5; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_501e2d1701a10e24fb69ab5fc5" ON public.agents_observations USING btree ("parentId");


--
-- Name: IDX_5123f71435736664d2676084a8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5123f71435736664d2676084a8" ON public.agents_memory_entry_candidates USING btree ("resourceId");


--
-- Name: IDX_519e3445a1740f2ddbab2749b5; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_519e3445a1740f2ddbab2749b5" ON public.trusted_source USING btree (issuer);


--
-- Name: IDX_5246e9ee176a2e10dc9977e521; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5246e9ee176a2e10dc9977e521" ON public.promotion_environment USING btree ("providerId");


--
-- Name: IDX_54fa1b94f34a409beafae567a4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_54fa1b94f34a409beafae567a4" ON public.agents_threads USING btree ("resourceId");


--
-- Name: IDX_56900edc3cfd16612e2ef2c6a8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_56900edc3cfd16612e2ef2c6a8" ON public.binary_data USING btree ("sourceType", "sourceId");


--
-- Name: IDX_5e31c210f896d539964bf99fe3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5e31c210f896d539964bf99fe3" ON public.agent_checkpoints USING btree ("agentId");


--
-- Name: IDX_5ec8e8c8d3539f3696cf73b43b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5ec8e8c8d3539f3696cf73b43b" ON public.credential_dependency USING btree ("credentialId");


--
-- Name: IDX_5f0643f6717905a05164090dde; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5f0643f6717905a05164090dde" ON public.project_relation USING btree ("userId");


--
-- Name: IDX_5fe8a74722bbd043487ab35a97; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_5fe8a74722bbd043487ab35a97" ON public.promotion_review USING btree ("environmentId");


--
-- Name: IDX_60b6a84299eeb3f671dfec7693; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_60b6a84299eeb3f671dfec7693" ON public.insights_by_period USING btree ("periodStart", type, "periodUnit", "metaId");


--
-- Name: IDX_61448d56d61802b5dfde5cdb00; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_61448d56d61802b5dfde5cdb00" ON public.project_relation USING btree ("projectId");


--
-- Name: IDX_62476b94b56d9dc7ed9ed75d3d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_62476b94b56d9dc7ed9ed75d3d" ON public.dynamic_credential_entry USING btree (subject_id);


--
-- Name: IDX_63d3c3a68b9cebf05f967f0b1c; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_63d3c3a68b9cebf05f967f0b1c" ON public.agent_execution USING btree ("threadId", "createdAt");


--
-- Name: IDX_63d7bbae72c767cf162d459fcc; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_63d7bbae72c767cf162d459fcc" ON public.user_api_keys USING btree ("userId", label);


--
-- Name: IDX_674705e4c8a3d3eb0736f8e8ee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_674705e4c8a3d3eb0736f8e8ee" ON public.type_availability_policy_attachment USING btree ("policyId");


--
-- Name: IDX_6806b43c8a0d11460f0c2552eb; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_6806b43c8a0d11460f0c2552eb" ON public.agent_chat_attachments USING btree ("projectId", "threadId");


--
-- Name: IDX_6b55089892e447c2f82e5ec60e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_6b55089892e447c2f82e5ec60e" ON public.agents_observation_locks USING btree ("observationScopeId");


--
-- Name: IDX_6dc22e132cf1a34e5bca672b99; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_6dc22e132cf1a34e5bca672b99" ON public.agents_memory_entry_candidates USING btree ("agentId", "resourceId", status, "createdAt", id);


--
-- Name: IDX_6edec973a6450990977bb854c3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_6edec973a6450990977bb854c3" ON public.dynamic_credential_user_entry USING btree ("resolverId");


--
-- Name: IDX_768189b506cc26c4fe878b87cb; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_768189b506cc26c4fe878b87cb" ON public.instance_ai_checkpoints USING btree ("runId");


--
-- Name: IDX_76e212c6867fbaa06bf0decd6f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_76e212c6867fbaa06bf0decd6f" ON public.instance_ai_messages USING btree ("resourceId");


--
-- Name: IDX_7d4fb6af107e507d9a86293cf9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_7d4fb6af107e507d9a86293cf9" ON public.skill USING btree ("agentId");


--
-- Name: IDX_7e9556f25f995653997be3322b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_7e9556f25f995653997be3322b" ON public.agent_chat_attachments USING btree ("agentId", "threadId");


--
-- Name: IDX_7e9db6a9fc5e58a6ed613387aa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_7e9db6a9fc5e58a6ed613387aa" ON public.promotion_environment_project USING btree ("environmentId");


--
-- Name: IDX_82d6930410e9e6c7d04c515079; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_82d6930410e9e6c7d04c515079" ON public.promotion_review USING btree (state, "createdAt");


--
-- Name: IDX_8366669b58b0f63a07cf2bbffc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_8366669b58b0f63a07cf2bbffc" ON public.self_healing_result USING btree ("backgroundUserId");


--
-- Name: IDX_87aa187d27ea67eafd16490515; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_87aa187d27ea67eafd16490515" ON public.agents_observation_cursors USING btree ("observationScopeId");


--
-- Name: IDX_87cd5a8da20304b089ea2f83fe; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_87cd5a8da20304b089ea2f83fe" ON public.agent_history USING btree ("agentId");


--
-- Name: IDX_88d7006b4ae5e8fd891189886b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_88d7006b4ae5e8fd891189886b" ON public.migration_finding USING btree ("workflowId");


--
-- Name: IDX_8d6481028c7d874ef4d2eabff9; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_8d6481028c7d874ef4d2eabff9" ON public.migration_finding USING btree ("targetVersion", "ruleId", "workflowId");


--
-- Name: IDX_8e4b4774db42f1e6dda3452b2a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_8e4b4774db42f1e6dda3452b2a" ON public.test_case_execution USING btree ("testRunId");


--
-- Name: IDX_91ee85fa9619dd6776725e117b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_91ee85fa9619dd6776725e117b" ON public.credential_dependency USING btree ("dependencyType", "dependencyId");


--
-- Name: IDX_92f13cb6bc694227e069447f7b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_92f13cb6bc694227e069447f7b" ON public.instance_ai_observational_memory USING btree ("lookupKey");


--
-- Name: IDX_93d62baabe9858816b5adafb44; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_93d62baabe9858816b5adafb44" ON public.agent_background_job USING btree ("parentThreadId", status);


--
-- Name: IDX_9594c0983cfee1c8ff49b05848; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9594c0983cfee1c8ff49b05848" ON public.agents_memory_entry_locks USING btree ("resourceId");


--
-- Name: IDX_9626b8dc1bee96a86a3ee09d73; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9626b8dc1bee96a86a3ee09d73" ON public.instance_credential_assignment USING btree ("credentialId");


--
-- Name: IDX_97f863fa83c4786f1956508496; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_97f863fa83c4786f1956508496" ON public.execution_annotations USING btree ("executionId");


--
-- Name: IDX_98095dea3ff814d4ee37a1380e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_98095dea3ff814d4ee37a1380e" ON public.self_healing_result USING btree ("dismissedById");


--
-- Name: IDX_9a3fe8a8f872917949d8de1bb4; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9a3fe8a8f872917949d8de1bb4" ON public.self_healing_result USING btree ("workflowId");


--
-- Name: IDX_9c9ee9df586e60bb723234e499; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9c9ee9df586e60bb723234e499" ON public.dynamic_credential_resolver USING btree (type);


--
-- Name: IDX_9cadae6591c64498f1b58a2cef; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9cadae6591c64498f1b58a2cef" ON public.agent_eval_rating USING btree ("resultId");


--
-- Name: IDX_9d3a6fd750f7746de453cf4d5e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9d3a6fd750f7746de453cf4d5e" ON public.agent_eval_dataset USING btree ("agentId");


--
-- Name: IDX_9f1db6f02f5a0d1ae2f2b41a32; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_9f1db6f02f5a0d1ae2f2b41a32" ON public.app_version USING btree ("sourceArtifactId");


--
-- Name: IDX_UniqueRoleDisplayName; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_UniqueRoleDisplayName" ON public.role USING btree ("displayName");


--
-- Name: IDX_a03e04e94bea8439dd166d4b52; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_a03e04e94bea8439dd166d4b52" ON public.agents_memory_entries USING btree ("agentId", "resourceId", "contentHash");


--
-- Name: IDX_a2694df196a66064edbdbe38b9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a2694df196a66064edbdbe38b9" ON public.agent_workflow_dependency USING btree ("workflowId");


--
-- Name: IDX_a30d560207c4071d98aa03c179; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a30d560207c4071d98aa03c179" ON public.agents USING btree ("projectId");


--
-- Name: IDX_a353ac251315ef0af6ad3c9f0a; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_a353ac251315ef0af6ad3c9f0a" ON public.agents_memory_entry_sources USING btree ("memoryEntryId", "observationId", "evidenceHash");


--
-- Name: IDX_a3697779b366e131b2bbdae297; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a3697779b366e131b2bbdae297" ON public.execution_annotation_tags USING btree ("tagId");


--
-- Name: IDX_a36dc616fabc3f736bb82410a2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a36dc616fabc3f736bb82410a2" ON public.dynamic_credential_user_entry USING btree ("userId");


--
-- Name: IDX_a371ee6b8e0ebb5635f8baa46d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a371ee6b8e0ebb5635f8baa46d" ON public.instance_ai_workflow_snapshots USING btree ("workflowName", status);


--
-- Name: IDX_a48ce930c3bc7604894b8f0eaa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a48ce930c3bc7604894b8f0eaa" ON public.evaluation_collection USING btree ("workflowId");


--
-- Name: IDX_a4ff2d9b9628ea988fa9e7d0bf; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a4ff2d9b9628ea988fa9e7d0bf" ON public.workflow_dependency USING btree ("workflowId");


--
-- Name: IDX_a680ac96aae02dc887bbaac512; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_a680ac96aae02dc887bbaac512" ON public.instance_ai_observational_memory USING btree (scope, "threadId", "resourceId");


--
-- Name: IDX_a72ec0a4fc0c1d6aa1d7a177e3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a72ec0a4fc0c1d6aa1d7a177e3" ON public.agent_plan USING btree ("threadId");


--
-- Name: IDX_a73a1fa47c9e5097660f1161b3; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_a73a1fa47c9e5097660f1161b3" ON public.app USING btree (namespace);


--
-- Name: IDX_a7c67724df9ef3d12f6da773c1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a7c67724df9ef3d12f6da773c1" ON public.agent_channel_status USING btree ("expiresAt");


--
-- Name: IDX_a80e0ee839a2f10ba4b86e1999; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_a80e0ee839a2f10ba4b86e1999" ON public.instance_ai_observations USING btree ("supersededBy");


--
-- Name: IDX_a8ffa8017c56cb2920a47cc92a; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_a8ffa8017c56cb2920a47cc92a" ON public.workflow_suggestion_activity USING btree ("suggestionId", action);


--
-- Name: IDX_ac7ada75df7cc8ced228921d5a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ac7ada75df7cc8ced228921d5a" ON public.agents_memory_entry_candidates USING btree ("threadId");


--
-- Name: IDX_activity_event_project; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_activity_event_project" ON public.activity_event USING btree ("projectId", id);


--
-- Name: IDX_activity_event_resource; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_activity_event_resource" ON public.activity_event USING btree ("resourceId", id);


--
-- Name: IDX_activity_event_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_activity_event_user" ON public.activity_event USING btree ("userId", id);


--
-- Name: IDX_ae51b54c4bb430cf92f48b623f; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_ae51b54c4bb430cf92f48b623f" ON public.annotation_tag_entity USING btree (name);


--
-- Name: IDX_aff2807b31eccbafe59d0474f0; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_aff2807b31eccbafe59d0474f0" ON public.agents_memory_entries USING btree ("agentId", "resourceId", status, "createdAt", id);


--
-- Name: IDX_agent_background_job_childExecutionId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_background_job_childExecutionId" ON public.agent_background_job USING btree ("childExecutionId") WHERE ("childExecutionId" IS NOT NULL);


--
-- Name: IDX_agent_background_job_parentThreadId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_background_job_parentThreadId" ON public.agent_background_job USING btree ("parentThreadId") WHERE (((status)::text <> 'running'::text) AND ("notifiedAt" IS NULL));


--
-- Name: IDX_agent_background_job_planId_planTaskId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_background_job_planId_planTaskId" ON public.agent_background_job USING btree ("planId", "planTaskId");


--
-- Name: IDX_agent_background_job_sourceExecutionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_background_job_sourceExecutionId" ON public.agent_background_job USING btree ("sourceExecutionId");


--
-- Name: IDX_agent_background_job_timeoutAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_background_job_timeoutAt" ON public.agent_background_job USING btree ("timeoutAt") WHERE ((status)::text = ANY ((ARRAY['running'::character varying, 'suspended'::character varying])::text[]));


--
-- Name: IDX_agent_checkpoints_thread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_checkpoints_thread" ON public.agent_checkpoints USING btree ("agentId", "threadId", expired, "updatedAt");


--
-- Name: IDX_agent_checkpoints_threadId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_checkpoints_threadId" ON public.agent_checkpoints USING btree ("threadId");


--
-- Name: IDX_agent_execution_parentExecutionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_execution_parentExecutionId" ON public.agent_execution USING btree ("parentExecutionId");


--
-- Name: IDX_agent_execution_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_execution_status" ON public.agent_execution USING btree (status) WHERE ((status)::text = 'running'::text);


--
-- Name: IDX_agent_execution_threads_ownerId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_execution_threads_ownerId" ON public.agent_execution_threads USING btree ("ownerId");


--
-- Name: IDX_agent_execution_threads_taskVersionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_execution_threads_taskVersionId" ON public.agent_execution_threads USING btree ("taskVersionId");


--
-- Name: IDX_agent_files_agentId_binaryDataId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_files_agentId_binaryDataId" ON public.agent_files USING btree ("agentId", "binaryDataId");


--
-- Name: IDX_agent_files_agentId_fileName; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_files_agentId_fileName" ON public.agent_files USING btree ("agentId", "fileName");


--
-- Name: IDX_agent_message_queue_messageId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_message_queue_messageId" ON public.agent_message_queue USING btree ("messageId");


--
-- Name: IDX_agent_message_queue_steeringExecutionId_steeringOrder; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_message_queue_steeringExecutionId_steeringOrder" ON public.agent_message_queue USING btree ("steeringExecutionId", "steeringOrder") WHERE ("steeringExecutionId" IS NOT NULL);


--
-- Name: IDX_agent_message_queue_threadId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_message_queue_threadId" ON public.agent_message_queue USING btree ("threadId") WHERE ("executionId" IS NOT NULL);


--
-- Name: IDX_agent_message_queue_threadId_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agent_message_queue_threadId_position" ON public.agent_message_queue USING btree ("threadId", "position");


--
-- Name: IDX_agent_plan_threadId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agent_plan_threadId" ON public.agent_plan USING btree ("threadId") WHERE ("closedAt" IS NULL);


--
-- Name: IDX_agents_mem_src_candidate_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_agents_mem_src_candidate_unique" ON public.agents_memory_entry_sources USING btree ("memoryEntryId", "candidateId", "evidenceHash") WHERE ("candidateId" IS NOT NULL);


--
-- Name: IDX_agents_memory_entry_sources_candidateId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agents_memory_entry_sources_candidateId" ON public.agents_memory_entry_sources USING btree ("candidateId");


--
-- Name: IDX_agents_messages_model_context; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agents_messages_model_context" ON public.agents_messages USING btree ("threadId", COALESCE("modelContextAt", "createdAt"), id);


--
-- Name: IDX_agents_messages_resourceId_threadId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agents_messages_resourceId_threadId" ON public.agents_messages USING btree ("resourceId", "threadId");


--
-- Name: IDX_agents_messages_threadId_createdAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agents_messages_threadId_createdAt" ON public.agents_messages USING btree ("threadId", "createdAt");


--
-- Name: IDX_agents_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_agents_projectId" ON public.agents USING btree ("projectId");


--
-- Name: IDX_b24c3e6b803dc496c8702f12ab; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_b24c3e6b803dc496c8702f12ab" ON public.promotion_run USING btree ("reviewId");


--
-- Name: IDX_b415d749769e092f51575def2d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_b415d749769e092f51575def2d" ON public.workflow_suggestion USING btree ("backgroundUserId");


--
-- Name: IDX_ba67ee8dc311830a2eea89b6e9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ba67ee8dc311830a2eea89b6e9" ON public.instance_ai_pending_confirmations USING btree ("threadId");


--
-- Name: IDX_bb66e404c35996b0d694617750; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_bb66e404c35996b0d694617750" ON public.role_mapping_rule USING btree (role);


--
-- Name: IDX_bcc1e89f2ab58755614b601168; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_bcc1e89f2ab58755614b601168" ON public.trusted_source_identity USING btree ("userId");


--
-- Name: IDX_be7d0a2fd1360c9fa09baf84f6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_be7d0a2fd1360c9fa09baf84f6" ON public.agent_execution_message_links USING btree ("messageId");


--
-- Name: IDX_be9d0eca0b19fb93d4eb74b327; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_be9d0eca0b19fb93d4eb74b327" ON public.instance_ai_checkpoints USING btree ("resourceId");


--
-- Name: IDX_bfd82d710c4ea7de5c38a64dd7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_bfd82d710c4ea7de5c38a64dd7" ON public.self_healing_configuration_workflow USING btree ("workflowId");


--
-- Name: IDX_bfdc789961ad0537486e0e2d29; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_bfdc789961ad0537486e0e2d29" ON public.self_healing_investigation USING btree ("workflowId", "executionId");


--
-- Name: IDX_c1519757391996eb06064f0e7c; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c1519757391996eb06064f0e7c" ON public.execution_annotation_tags USING btree ("annotationId");


--
-- Name: IDX_c494292243a7e510acd0331c3d; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c494292243a7e510acd0331c3d" ON public.agent_version_skill_dependency USING btree ("skillId");


--
-- Name: IDX_c75ec632fe0b5b1905edb9cd7f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c75ec632fe0b5b1905edb9cd7f" ON public.agent_channel_status USING btree ("hostId");


--
-- Name: IDX_ca0a32194dd73ba54acb0adabf; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ca0a32194dd73ba54acb0adabf" ON public.app USING btree ("draftVersionId");


--
-- Name: IDX_ca859918be95d42fa6f698791c; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ca859918be95d42fa6f698791c" ON public.migration_workflow_owner USING btree ("userId");


--
-- Name: IDX_cb7c15d22fd068a0806aa57fc0; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_cb7c15d22fd068a0806aa57fc0" ON public.agents_memory_entry_sources USING btree ("observationId");


--
-- Name: IDX_cec8eea3bf49551482ccb4933e; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_cec8eea3bf49551482ccb4933e" ON public.execution_metadata USING btree ("executionId", key);


--
-- Name: IDX_chat_hub_messages_sessionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_chat_hub_messages_sessionId" ON public.chat_hub_messages USING btree ("sessionId");


--
-- Name: IDX_chat_hub_sessions_owner_lastmsg_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_chat_hub_sessions_owner_lastmsg_id" ON public.chat_hub_sessions USING btree ("ownerId", "lastMessageAt" DESC, id);


--
-- Name: IDX_credential_dependency_credentialId_dependencyType_dependenc; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_credential_dependency_credentialId_dependencyType_dependenc" ON public.credential_dependency USING btree ("credentialId", "dependencyType", "dependencyId");


--
-- Name: IDX_credentials_entity_is_global; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_credentials_entity_is_global" ON public.credentials_entity USING btree (id) WHERE ("isGlobal" = true);


--
-- Name: IDX_d3055524099cd341a2af4b8eb9; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_d3055524099cd341a2af4b8eb9" ON public.trusted_source USING btree (name);


--
-- Name: IDX_d46c6f00730c2ef8bcb6ee24b6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_d46c6f00730c2ef8bcb6ee24b6" ON public.agent_background_job USING btree ("parentAgentId");


--
-- Name: IDX_d61a12235d268a49af6a3c09c1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_d61a12235d268a49af6a3c09c1" ON public.dynamic_credential_entry USING btree (resolver_id);


--
-- Name: IDX_d634a0c93fd7de68a87eab951b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_d634a0c93fd7de68a87eab951b" ON public.evaluation_collection USING btree ("evaluationConfigId");


--
-- Name: IDX_d6870d3b6e4c185d33926f423c; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_d6870d3b6e4c185d33926f423c" ON public.test_run USING btree ("workflowId");


--
-- Name: IDX_d7a4aba7440449865e2b924377; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_d7a4aba7440449865e2b924377" ON public.instance_ai_pending_confirmations USING btree ("expiresAt");


--
-- Name: IDX_daef2195a4a846eb70eed15e03; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_daef2195a4a846eb70eed15e03" ON public.instance_ai_observations USING btree ("parentId");


--
-- Name: IDX_deployment_key_data_encryption_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_data_encryption_active" ON public.deployment_key USING btree (type) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'data_encryption'::text));


--
-- Name: IDX_deployment_key_instance_id_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_instance_id_active" ON public.deployment_key USING btree (type) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'instance.id'::text));


--
-- Name: IDX_deployment_key_jwe_private_key_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_jwe_private_key_active" ON public.deployment_key USING btree (type, algorithm) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'jwe.private-key'::text));


--
-- Name: IDX_deployment_key_oauth_signing_key_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_oauth_signing_key_active" ON public.deployment_key USING btree (type, algorithm) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'oauth-server.signing-key'::text));


--
-- Name: IDX_deployment_key_signing_binary_data_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_signing_binary_data_active" ON public.deployment_key USING btree (type) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'signing.binary_data'::text));


--
-- Name: IDX_deployment_key_signing_hmac_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_signing_hmac_active" ON public.deployment_key USING btree (type) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'signing.hmac'::text));


--
-- Name: IDX_deployment_key_signing_jwt_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_deployment_key_signing_jwt_active" ON public.deployment_key USING btree (type) WHERE (((status)::text = 'active'::text) AND ((type)::text = 'signing.jwt'::text));


--
-- Name: IDX_df5fd25c8bbfd2b042602600d8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_df5fd25c8bbfd2b042602600d8" ON public.instance_ai_pending_confirmations USING btree ("userId");


--
-- Name: IDX_df63badfd7d3f2aa622ece471c; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_df63badfd7d3f2aa622ece471c" ON public.agent_version_skill_dependency USING btree ("skillVersionId");


--
-- Name: IDX_e1c99aaf677c86879562203218; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e1c99aaf677c86879562203218" ON public.app USING btree ("publishedVersionId");


--
-- Name: IDX_e3e49861a5452db63b036a2561; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_e3e49861a5452db63b036a2561" ON public.agents_memory_entry_candidates USING btree ("agentId", "runId", "toolCallId");


--
-- Name: IDX_e43e630272995a93dfeb94ab3e; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e43e630272995a93dfeb94ab3e" ON public.agent_background_job USING btree ("settledAt");


--
-- Name: IDX_e48a201071ab85d9d09119d640; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e48a201071ab85d9d09119d640" ON public.workflow_dependency USING btree ("dependencyKey");


--
-- Name: IDX_e7fe1cfda990c14a445937d0b9; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e7fe1cfda990c14a445937d0b9" ON public.workflow_dependency USING btree ("dependencyType");


--
-- Name: IDX_e87386774ef62c6aac38fd3e99; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e87386774ef62c6aac38fd3e99" ON public.self_healing_configuration_reviewer USING btree ("userId");


--
-- Name: IDX_e9059770c01bfda6062d78d9f8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e9059770c01bfda6062d78d9f8" ON public.ai_preference USING btree ("userId");


--
-- Name: IDX_e9aeab5b1db8dc77708231ae44; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_e9aeab5b1db8dc77708231ae44" ON public.app_version USING btree ("appId");


--
-- Name: IDX_eb5b7d44599bd9a34f02f071b2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_eb5b7d44599bd9a34f02f071b2" ON public.self_healing_investigation USING btree ("projectId");


--
-- Name: IDX_execution_entity_deduplicationKey; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_execution_entity_deduplicationKey" ON public.execution_entity USING btree ("deduplicationKey") WHERE ("deduplicationKey" IS NOT NULL);


--
-- Name: IDX_execution_entity_deletedAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_execution_entity_deletedAt" ON public.execution_entity USING btree ("deletedAt");


--
-- Name: IDX_execution_entity_workflowId_status_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_execution_entity_workflowId_status_id" ON public.execution_entity USING btree ("workflowId", status, id) WHERE ("deletedAt" IS NULL);


--
-- Name: IDX_f1857f6716aa258393dd6f3324; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f1857f6716aa258393dd6f3324" ON public.agents_memory_entry_candidates USING btree ("sourceMessageId");


--
-- Name: IDX_f36dea4d38fe92e0e8f44d5a56; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f36dea4d38fe92e0e8f44d5a56" ON public.instance_ai_threads USING btree ("resourceId");


--
-- Name: IDX_f45d0535a2ed59b6c2dd6da98a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f45d0535a2ed59b6c2dd6da98a" ON public.agent_task_definition USING btree ("agentId");


--
-- Name: IDX_f6289858234727cdff168626dc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f6289858234727cdff168626dc" ON public.workflow_suggestion USING btree ("workflowId");


--
-- Name: IDX_f84dd7eb539e46e0c233fa09b2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f84dd7eb539e46e0c233fa09b2" ON public.app USING btree ("projectId");


--
-- Name: IDX_f9573af4ed653f13b0ba1f7b12; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_f9573af4ed653f13b0ba1f7b12" ON public.agents_memory_entry_sources USING btree ("agentId", "threadId");


--
-- Name: IDX_fc7bf858660bfafd19181e8e35; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_fc7bf858660bfafd19181e8e35" ON public.agents_messages USING btree ("threadId", "createdAt");


--
-- Name: IDX_fd7542bb123074760285dc1bbf; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_fd7542bb123074760285dc1bbf" ON public.evaluation_config USING btree ("workflowId");


--
-- Name: IDX_fec7ee37062350d6a4a2979327; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_fec7ee37062350d6a4a2979327" ON public.agent_credential_dependency USING btree ("credentialId");


--
-- Name: IDX_fedd808ad4d5b9f813190e0ec7; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_fedd808ad4d5b9f813190e0ec7" ON public.promotion_run USING btree ("environmentId");


--
-- Name: IDX_insights_raw_timestamp_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_insights_raw_timestamp_id" ON public.insights_raw USING btree ("timestamp", id);


--
-- Name: IDX_instance_ai_threads_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_instance_ai_threads_projectId" ON public.instance_ai_threads USING btree ("projectId");


--
-- Name: IDX_instance_ai_threads_resourceId_updatedAt_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_instance_ai_threads_resourceId_updatedAt_id" ON public.instance_ai_threads USING btree ("resourceId", "updatedAt", id);


--
-- Name: IDX_instance_monitoring_report_reportDate; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_instance_monitoring_report_reportDate" ON public.instance_monitoring_report USING btree ("reportDate") WHERE ("reportDate" IS NOT NULL);


--
-- Name: IDX_promotion_environment_direction; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_promotion_environment_direction" ON public.promotion_environment USING btree (direction) WHERE ((scope)::text = 'instance'::text);


--
-- Name: IDX_promotion_review_environmentId_remoteReviewId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_promotion_review_environmentId_remoteReviewId" ON public.promotion_review USING btree ("environmentId", "remoteReviewId") WHERE ("remoteReviewId" IS NOT NULL);


--
-- Name: IDX_role_scope_scopeSlug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_role_scope_scopeSlug" ON public.role_scope USING btree ("scopeSlug");


--
-- Name: IDX_scheduled_job_concurrencyLimit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_job_concurrencyLimit" ON public.scheduled_job USING btree ("concurrencyLimit") WHERE ("concurrencyLimit" IS NOT NULL);


--
-- Name: IDX_scheduled_job_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_scheduled_job_name" ON public.scheduled_job USING btree (name);


--
-- Name: IDX_scheduled_job_nextRunAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_job_nextRunAt" ON public.scheduled_job USING btree ("nextRunAt") WHERE ((enabled = true) AND ("nextRunAt" IS NOT NULL));


--
-- Name: IDX_scheduled_job_ownerType_ownerId_ownerMemberId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_job_ownerType_ownerId_ownerMemberId" ON public.scheduled_job USING btree ("ownerType", "ownerId", "ownerMemberId");


--
-- Name: IDX_scheduled_task_finishedAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_task_finishedAt" ON public.scheduled_task USING btree ("finishedAt") WHERE ("finishedAt" IS NOT NULL);


--
-- Name: IDX_scheduled_task_jobId_scheduledFor; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_scheduled_task_jobId_scheduledFor" ON public.scheduled_task USING btree ("jobId", "scheduledFor");


--
-- Name: IDX_scheduled_task_leaseExpiresAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_task_leaseExpiresAt" ON public.scheduled_task USING btree ("leaseExpiresAt") WHERE ((status)::text = 'running'::text);


--
-- Name: IDX_scheduled_task_missedAfter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_task_missedAfter" ON public.scheduled_task USING btree ("missedAfter") WHERE (((status)::text = 'pending'::text) AND ("missedAfter" IS NOT NULL));


--
-- Name: IDX_scheduled_task_runAt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_scheduled_task_runAt" ON public.scheduled_task USING btree ("runAt") WHERE ((status)::text = 'pending'::text);


--
-- Name: IDX_secrets_provider_connection_providerKey; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_secrets_provider_connection_providerKey" ON public.secrets_provider_connection USING btree ("providerKey");


--
-- Name: IDX_self_healing_configuration_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_self_healing_configuration_projectId" ON public.self_healing_configuration USING btree ("projectId") WHERE ((scope)::text = 'all'::text);


--
-- Name: IDX_self_healing_investigation_configurationId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_self_healing_investigation_configurationId" ON public.self_healing_investigation USING btree ("configurationId");


--
-- Name: IDX_self_healing_investigation_resultId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_self_healing_investigation_resultId" ON public.self_healing_investigation USING btree ("resultId") WHERE ("resultId" IS NOT NULL);


--
-- Name: IDX_self_healing_investigation_workflowId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_self_healing_investigation_workflowId" ON public.self_healing_investigation USING btree ("workflowId") WHERE ("finishedAt" IS NULL);


--
-- Name: IDX_self_healing_result_configurationId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_self_healing_result_configurationId" ON public.self_healing_result USING btree ("configurationId");


--
-- Name: IDX_self_healing_result_suggestionId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_self_healing_result_suggestionId" ON public.self_healing_result USING btree ("suggestionId") WHERE ("suggestionId" IS NOT NULL);


--
-- Name: IDX_shared_workflow_projectId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_shared_workflow_projectId" ON public.shared_workflow USING btree ("projectId");


--
-- Name: IDX_test_run_collectionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_collectionId" ON public.test_run USING btree ("collectionId");


--
-- Name: IDX_test_run_evaluationConfigId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_test_run_evaluationConfigId" ON public.test_run USING btree ("evaluationConfigId");


--
-- Name: IDX_type_availability_policy_kind_createdAt_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_type_availability_policy_kind_createdAt_id" ON public.type_availability_policy USING btree (kind, "createdAt", id);


--
-- Name: IDX_workflow_dependency_publishedVersionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_dependency_publishedVersionId" ON public.workflow_dependency USING btree ("publishedVersionId");


--
-- Name: IDX_workflow_entity_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_entity_name" ON public.workflow_entity USING btree (name);


--
-- Name: IDX_workflow_entity_sourceWorkflowId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_entity_sourceWorkflowId" ON public.workflow_entity USING btree ("sourceWorkflowId") WHERE ("sourceWorkflowId" IS NOT NULL);


--
-- Name: IDX_workflow_publication_outbox_active_workflow_status; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_workflow_publication_outbox_active_workflow_status" ON public.workflow_publication_outbox USING btree ("workflowId", status) WHERE ((status)::text = ANY ((ARRAY['pending'::character varying, 'in_progress'::character varying])::text[]));


--
-- Name: IDX_workflow_review_activity_comment_activity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_review_activity_comment_activity" ON public.workflow_review_activity_comment USING btree ("activityId", id);


--
-- Name: IDX_workflow_review_activity_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_review_activity_request" ON public.workflow_review_activity USING btree ("workflowReviewRequestId", id);


--
-- Name: IDX_workflow_review_request_authors_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_review_request_authors_user" ON public.workflow_review_request_authors USING btree ("userId", "workflowReviewRequestId");


--
-- Name: IDX_workflow_review_request_project_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_review_request_project_state" ON public.workflow_review_request USING btree ("projectId", state);


--
-- Name: IDX_workflow_review_request_reviewers_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_review_request_reviewers_user" ON public.workflow_review_request_reviewers USING btree ("userId", "workflowReviewRequestId");


--
-- Name: IDX_workflow_review_request_workflow_workflow_request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_review_request_workflow_workflow_request" ON public.workflow_review_request_workflow USING btree ("workflowId", "workflowReviewRequestId");


--
-- Name: IDX_workflow_statistics_workflow_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_workflow_statistics_workflow_name" ON public.workflow_statistics USING btree ("workflowId", name);


--
-- Name: IDX_workflow_suggestion_activity_actorId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_workflow_suggestion_activity_actorId" ON public.workflow_suggestion_activity USING btree ("actorId");


--
-- Name: IDX_workflow_suggestion_workflowId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_workflow_suggestion_workflowId" ON public.workflow_suggestion USING btree ("workflowId") WHERE ((state)::text = 'pending'::text);


--
-- Name: UQ_workflow_review_request_workflow_request_workflow; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_workflow_review_request_workflow_request_workflow" ON public.workflow_review_request_workflow USING btree ("workflowReviewRequestId", "workflowId");


--
-- Name: idx_07fde106c0b471d8cc80a64fc8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_07fde106c0b471d8cc80a64fc8 ON public.credentials_entity USING btree (type);


--
-- Name: idx_16f4436789e804e3e1c9eeb240; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_16f4436789e804e3e1c9eeb240 ON public.webhook_entity USING btree ("webhookId", method, "pathLength");


--
-- Name: idx_812eb05f7451ca757fb98444ce; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_812eb05f7451ca757fb98444ce ON public.tag_entity USING btree (name);


--
-- Name: idx_execution_entity_stopped_at_status_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_execution_entity_stopped_at_status_deleted_at ON public.execution_entity USING btree ("stoppedAt", status, "deletedAt") WHERE (("stoppedAt" IS NOT NULL) AND ("deletedAt" IS NULL));


--
-- Name: idx_execution_entity_wait_till_status_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_execution_entity_wait_till_status_deleted_at ON public.execution_entity USING btree ("waitTill", status, "deletedAt") WHERE (("waitTill" IS NOT NULL) AND ("deletedAt" IS NULL));


--
-- Name: idx_execution_entity_workflow_id_started_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_execution_entity_workflow_id_started_at ON public.execution_entity USING btree ("workflowId", "startedAt") WHERE (("startedAt" IS NOT NULL) AND ("deletedAt" IS NULL));


--
-- Name: idx_workflows_tags_workflow_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_workflows_tags_workflow_id ON public.workflows_tags USING btree ("workflowId");


--
-- Name: pk_credentials_entity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pk_credentials_entity_id ON public.credentials_entity USING btree (id);


--
-- Name: pk_tag_entity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pk_tag_entity_id ON public.tag_entity USING btree (id);


--
-- Name: pk_workflow_entity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pk_workflow_entity_id ON public.workflow_entity USING btree (id);


--
-- Name: project_relation_role_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_relation_role_idx ON public.project_relation USING btree (role);


--
-- Name: project_relation_role_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_relation_role_project_idx ON public.project_relation USING btree ("projectId", role);


--
-- Name: uq_type_availability_attachment_slot; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_type_availability_attachment_slot ON public.type_availability_policy_attachment USING btree ("scopeId", "isFloor", priority);


--
-- Name: uq_type_availability_policy_scope_instance; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_type_availability_policy_scope_instance ON public.type_availability_policy_scope USING btree (kind) WHERE ("projectId" IS NULL);


--
-- Name: uq_type_availability_policy_scope_project; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_type_availability_policy_scope_project ON public.type_availability_policy_scope USING btree (kind, "projectId") WHERE ("projectId" IS NOT NULL);


--
-- Name: user_role_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_role_idx ON public."user" USING btree ("roleSlug");


--
-- Name: variables_global_key_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX variables_global_key_unique ON public.variables USING btree (key) WHERE ("projectId" IS NULL);


--
-- Name: variables_project_key_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX variables_project_key_unique ON public.variables USING btree ("projectId", key) WHERE ("projectId" IS NOT NULL);


--
-- Name: deployment_key prevent_deployment_key_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_deployment_key_delete BEFORE DELETE ON public.deployment_key FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_deployment_key_delete();


--
-- Name: deployment_key prevent_deployment_key_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER prevent_deployment_key_truncate BEFORE TRUNCATE ON public.deployment_key FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_deployment_key_delete();


--
-- Name: workflow_entity workflow_version_increment; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER workflow_version_increment BEFORE UPDATE ON public.workflow_entity FOR EACH ROW EXECUTE FUNCTION public.increment_workflow_version();


--
-- Name: workflow_builder_session FK_00290cdeee4d4d7db84709be936; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_builder_session
    ADD CONSTRAINT "FK_00290cdeee4d4d7db84709be936" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: agent_execution_threads FK_0468a9dc35597314e641d4722aa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_threads
    ADD CONSTRAINT "FK_0468a9dc35597314e641d4722aa" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: agent_skill_dependency FK_068f21aefba31ae621482f396dc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_skill_dependency
    ADD CONSTRAINT "FK_068f21aefba31ae621482f396dc" FOREIGN KEY ("skillId") REFERENCES public.skill(id) ON DELETE CASCADE;


--
-- Name: processed_data FK_06a69a7032c97a763c2c7599464; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.processed_data
    ADD CONSTRAINT "FK_06a69a7032c97a763c2c7599464" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: workflow_entity FK_08d6c67b7f722b0039d9d5ed620; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_entity
    ADD CONSTRAINT "FK_08d6c67b7f722b0039d9d5ed620" FOREIGN KEY ("activeVersionId") REFERENCES public.workflow_history("versionId") ON DELETE RESTRICT;


--
-- Name: agents_observation_locks FK_093e44ae20f2518e97d83a95433; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observation_locks
    ADD CONSTRAINT "FK_093e44ae20f2518e97d83a95433" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: agents_messages FK_0a8057a61afabd2999608ffd0d9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_messages
    ADD CONSTRAINT "FK_0a8057a61afabd2999608ffd0d9" FOREIGN KEY ("threadId") REFERENCES public.agents_threads(id) ON DELETE CASCADE;


--
-- Name: self_healing_configuration FK_0a8f9425ffdc01cce5876bc6247; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration
    ADD CONSTRAINT "FK_0a8f9425ffdc01cce5876bc6247" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: instance_ai_pending_confirmations FK_0babdf6e3b897a86fe4678355eb; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_pending_confirmations
    ADD CONSTRAINT "FK_0babdf6e3b897a86fe4678355eb" FOREIGN KEY ("checkpointKey") REFERENCES public.instance_ai_checkpoints(key) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_locks FK_0ccf6d9ea6f44fa1c264fc2f795; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_locks
    ADD CONSTRAINT "FK_0ccf6d9ea6f44fa1c264fc2f795" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: agent_execution_threads FK_0e2f8bf92a7a9c88b89670f701c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_threads
    ADD CONSTRAINT "FK_0e2f8bf92a7a9c88b89670f701c" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entries FK_0edf1226b77ddc525eae4938079; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entries
    ADD CONSTRAINT "FK_0edf1226b77ddc525eae4938079" FOREIGN KEY ("supersededBy") REFERENCES public.agents_memory_entries(id);


--
-- Name: workflow_suggestion FK_0f273c2cd9e1a097a8ba044fe9a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion
    ADD CONSTRAINT "FK_0f273c2cd9e1a097a8ba044fe9a" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_workflow FK_0f6f0f2c6d46b806fee02962ac2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_workflow
    ADD CONSTRAINT "FK_0f6f0f2c6d46b806fee02962ac2" FOREIGN KEY ("workflowVersionId") REFERENCES public.workflow_history("versionId") ON DELETE SET NULL;


--
-- Name: instance_ai_observation_locks FK_103e2e5f454860b28ea05a82c74; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observation_locks
    ADD CONSTRAINT "FK_103e2e5f454860b28ea05a82c74" FOREIGN KEY ("observationScopeId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: instance_ai_thread_tabs FK_1087a0774e95922e3b5c9af8dd0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_thread_tabs
    ADD CONSTRAINT "FK_1087a0774e95922e3b5c9af8dd0" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: agent_thread_grants FK_10aad4b5b51d34aae8da90fd5cb; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_thread_grants
    ADD CONSTRAINT "FK_10aad4b5b51d34aae8da90fd5cb" FOREIGN KEY ("threadId") REFERENCES public.agent_execution_threads(id) ON DELETE CASCADE;


--
-- Name: type_availability_policy_attachment FK_118709fc9fe21d3406f81665a53; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.type_availability_policy_attachment
    ADD CONSTRAINT "FK_118709fc9fe21d3406f81665a53" FOREIGN KEY ("scopeId") REFERENCES public.type_availability_policy_scope(id) ON DELETE CASCADE;


--
-- Name: agents_observations FK_127ee1078ffa952bb37b511efad; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observations
    ADD CONSTRAINT "FK_127ee1078ffa952bb37b511efad" FOREIGN KEY ("supersededBy") REFERENCES public.agents_observations(id);


--
-- Name: agents_memory_entries FK_1443a75e59adbfb796071d66393; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entries
    ADD CONSTRAINT "FK_1443a75e59adbfb796071d66393" FOREIGN KEY ("resourceId") REFERENCES public.agents_resources(id) ON DELETE CASCADE;


--
-- Name: self_healing_configuration_workflow FK_1892b567be91ed445357f104043; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_workflow
    ADD CONSTRAINT "FK_1892b567be91ed445357f104043" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: project_secrets_provider_access FK_18e5c27d2524b1638b292904e48; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_secrets_provider_access
    ADD CONSTRAINT "FK_18e5c27d2524b1638b292904e48" FOREIGN KEY ("secretsProviderConnectionId") REFERENCES public.secrets_provider_connection(id) ON DELETE CASCADE;


--
-- Name: agent_task_snapshot FK_1acedce6690392ef1611cca8b88; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_task_snapshot
    ADD CONSTRAINT "FK_1acedce6690392ef1611cca8b88" FOREIGN KEY ("versionId") REFERENCES public.agent_history("versionId") ON DELETE CASCADE;


--
-- Name: instance_ai_mcp_registry_connections FK_1d25707354d2012da256eb2ec0a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_mcp_registry_connections
    ADD CONSTRAINT "FK_1d25707354d2012da256eb2ec0a" FOREIGN KEY ("serverSlug") REFERENCES public.mcp_registry_server(slug) ON DELETE CASCADE;


--
-- Name: insights_metadata FK_1d8ab99d5861c9388d2dc1cf733; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_metadata
    ADD CONSTRAINT "FK_1d8ab99d5861c9388d2dc1cf733" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE SET NULL;


--
-- Name: user_favorites FK_1dd5c393ad0517be3c31a7af836; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_favorites
    ADD CONSTRAINT "FK_1dd5c393ad0517be3c31a7af836" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: workflow_history FK_1e31657f5fe46816c34be7c1b4b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_history
    ADD CONSTRAINT "FK_1e31657f5fe46816c34be7c1b4b" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_mcp_registry_connections FK_1e826120e7e53ebc4681f026de8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_mcp_registry_connections
    ADD CONSTRAINT "FK_1e826120e7e53ebc4681f026de8" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_messages FK_1eeb64cb9d66a927988de759e6e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_messages
    ADD CONSTRAINT "FK_1eeb64cb9d66a927988de759e6e" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: chat_hub_messages FK_1f4998c8a7dec9e00a9ab15550e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_1f4998c8a7dec9e00a9ab15550e" FOREIGN KEY ("revisionOfMessageId") REFERENCES public.chat_hub_messages(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request FK_21d5f5a831d2e38960030bb4f60; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request
    ADD CONSTRAINT "FK_21d5f5a831d2e38960030bb4f60" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: oauth_user_consents FK_21e6c3c2d78a097478fae6aaefa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_user_consents
    ADD CONSTRAINT "FK_21e6c3c2d78a097478fae6aaefa" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: agent_message_queue FK_2349d84b4f2a660fc264f38fef3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_message_queue
    ADD CONSTRAINT "FK_2349d84b4f2a660fc264f38fef3" FOREIGN KEY ("executionId") REFERENCES public.agent_execution(id);


--
-- Name: insights_metadata FK_2375a1eda085adb16b24615b69c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_metadata
    ADD CONSTRAINT "FK_2375a1eda085adb16b24615b69c" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE SET NULL;


--
-- Name: self_healing_investigation FK_24923f35caa34c1f264576a7914; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_investigation
    ADD CONSTRAINT "FK_24923f35caa34c1f264576a7914" FOREIGN KEY ("backgroundUserId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: chat_hub_messages FK_25c9736e7f769f3a005eef4b372; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_25c9736e7f769f3a005eef4b372" FOREIGN KEY ("retryOfMessageId") REFERENCES public.chat_hub_messages(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request FK_2817c3a0245197b498818c447cb; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request
    ADD CONSTRAINT "FK_2817c3a0245197b498818c447cb" FOREIGN KEY ("updatedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agents_memory_entries FK_28e981fb675e9b44ce02f0ec1dd; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entries
    ADD CONSTRAINT "FK_28e981fb675e9b44ce02f0ec1dd" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: activity_event FK_29654477f37189453b353d3f46a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event
    ADD CONSTRAINT "FK_29654477f37189453b353d3f46a" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: app_version FK_2ab536cbf97d71bad59517afee5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_version
    ADD CONSTRAINT "FK_2ab536cbf97d71bad59517afee5" FOREIGN KEY ("bundleArtifactId") REFERENCES public.app_artifact(id) ON DELETE SET NULL;


--
-- Name: self_healing_configuration FK_2b04620d7af4060ba89412123ea; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration
    ADD CONSTRAINT "FK_2b04620d7af4060ba89412123ea" FOREIGN KEY ("enabledById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: instance_ai_checkpoints FK_2b23f3f24a70bebb990203b011e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_checkpoints
    ADD CONSTRAINT "FK_2b23f3f24a70bebb990203b011e" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: chat_hub_agent_tools FK_2b53d796b3dbae91b1a9553c048; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_agent_tools
    ADD CONSTRAINT "FK_2b53d796b3dbae91b1a9553c048" FOREIGN KEY ("agentId") REFERENCES public.chat_hub_agents(id) ON DELETE CASCADE;


--
-- Name: execution_metadata FK_31d0b4c93fb85ced26f6005cda3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_metadata
    ADD CONSTRAINT "FK_31d0b4c93fb85ced26f6005cda3" FOREIGN KEY ("executionId") REFERENCES public.execution_entity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_observational_memory FK_34018c303885cd37093458e6409; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observational_memory
    ADD CONSTRAINT "FK_34018c303885cd37093458e6409" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE SET NULL;


--
-- Name: self_healing_configuration_workflow FK_355ef48520a7881610954fed7be; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_workflow
    ADD CONSTRAINT "FK_355ef48520a7881610954fed7be" FOREIGN KEY ("configurationId") REFERENCES public.self_healing_configuration(id) ON DELETE CASCADE;


--
-- Name: instance_ai_events FK_35909c5576a4a6c1d6a6fb71caa; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_events
    ADD CONSTRAINT "FK_35909c5576a4a6c1d6a6fb71caa" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: role_mapping_rule_project FK_35a78869286c65d9330d02b88f5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping_rule_project
    ADD CONSTRAINT "FK_35a78869286c65d9330d02b88f5" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: self_healing_investigation FK_39a928c9ea7b7afce4bdd1c6dae; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_investigation
    ADD CONSTRAINT "FK_39a928c9ea7b7afce4bdd1c6dae" FOREIGN KEY ("resultId") REFERENCES public.self_healing_result(id) ON DELETE CASCADE;


--
-- Name: ai_builder_temporary_workflow FK_39b07732e819fb561d74c38763f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_builder_temporary_workflow
    ADD CONSTRAINT "FK_39b07732e819fb561d74c38763f" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: agent_eval_run FK_39ca447735d378e365f4227abff; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_run
    ADD CONSTRAINT "FK_39ca447735d378e365f4227abff" FOREIGN KEY ("datasetId") REFERENCES public.agent_eval_dataset(id) ON DELETE CASCADE;


--
-- Name: self_healing_result FK_3cb48b62bf261b7a6da666fee2d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "FK_3cb48b62bf261b7a6da666fee2d" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_review_activity_comment FK_3cd755e8ce44ee49bdf7e9222ec; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_activity_comment
    ADD CONSTRAINT "FK_3cd755e8ce44ee49bdf7e9222ec" FOREIGN KEY ("activityId") REFERENCES public.workflow_review_activity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_thread_grants FK_401b94abf83d1ac7a841f31330e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_thread_grants
    ADD CONSTRAINT "FK_401b94abf83d1ac7a841f31330e" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: skill FK_402ed37bff0d3134f6e782455ed; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill
    ADD CONSTRAINT "FK_402ed37bff0d3134f6e782455ed" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agent_eval_result FK_40a2d1248a6d984f442de2fac1b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_result
    ADD CONSTRAINT "FK_40a2d1248a6d984f442de2fac1b" FOREIGN KEY ("runId") REFERENCES public.agent_eval_run(id) ON DELETE CASCADE;


--
-- Name: instance_ai_thread_tabs FK_4109834dc3cb1c77748ed11e13a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_thread_tabs
    ADD CONSTRAINT "FK_4109834dc3cb1c77748ed11e13a" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: shared_credentials FK_416f66fc846c7c442970c094ccf; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_credentials
    ADD CONSTRAINT "FK_416f66fc846c7c442970c094ccf" FOREIGN KEY ("credentialsId") REFERENCES public.credentials_entity(id) ON DELETE CASCADE;


--
-- Name: agent_chat_attachments FK_41c246c30af3d2108d93e15dd5e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_chat_attachments
    ADD CONSTRAINT "FK_41c246c30af3d2108d93e15dd5e" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: variables FK_42f6c766f9f9d2edcc15bdd6e9b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.variables
    ADD CONSTRAINT "FK_42f6c766f9f9d2edcc15bdd6e9b" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: chat_hub_agent_tools FK_43e70f04c53344f82483d0570f6; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_agent_tools
    ADD CONSTRAINT "FK_43e70f04c53344f82483d0570f6" FOREIGN KEY ("toolId") REFERENCES public.chat_hub_tools(id) ON DELETE CASCADE;


--
-- Name: chat_hub_agents FK_441ba2caba11e077ce3fbfa2cd8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_agents
    ADD CONSTRAINT "FK_441ba2caba11e077ce3fbfa2cd8" FOREIGN KEY ("ownerId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_sources FK_451d387a182fa8dd8002dfc3a77; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_sources
    ADD CONSTRAINT "FK_451d387a182fa8dd8002dfc3a77" FOREIGN KEY ("threadId") REFERENCES public.agents_threads(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_sources FK_4706f6223313959b7437a2b48df; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_sources
    ADD CONSTRAINT "FK_4706f6223313959b7437a2b48df" FOREIGN KEY ("memoryEntryId") REFERENCES public.agents_memory_entries(id) ON DELETE CASCADE;


--
-- Name: agents_observations FK_4cfd8a70ebb0a5b0cf047dca3cf; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observations
    ADD CONSTRAINT "FK_4cfd8a70ebb0a5b0cf047dca3cf" FOREIGN KEY ("observationScopeId") REFERENCES public.agents_threads(id) ON DELETE CASCADE;


--
-- Name: agent_background_job FK_4db3b7ebea4ed4f69649982018c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_background_job
    ADD CONSTRAINT "FK_4db3b7ebea4ed4f69649982018c" FOREIGN KEY ("sourceExecutionId") REFERENCES public.agent_execution(id) ON DELETE SET NULL;


--
-- Name: skill FK_4de4501583cd1fcd6f5ea85f547; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill
    ADD CONSTRAINT "FK_4de4501583cd1fcd6f5ea85f547" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: ai_preference FK_4ea340a1847ad0e40a0b0360fe4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_preference
    ADD CONSTRAINT "FK_4ea340a1847ad0e40a0b0360fe4" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agents_observations FK_501e2d1701a10e24fb69ab5fc5f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observations
    ADD CONSTRAINT "FK_501e2d1701a10e24fb69ab5fc5f" FOREIGN KEY ("parentId") REFERENCES public.agents_observations(id);


--
-- Name: agents_memory_entry_candidates FK_5123f71435736664d2676084a85; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_candidates
    ADD CONSTRAINT "FK_5123f71435736664d2676084a85" FOREIGN KEY ("resourceId") REFERENCES public.agents_resources(id) ON DELETE CASCADE;


--
-- Name: agent_eval_run FK_54ee897f442cc7393a6d6165334; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_run
    ADD CONSTRAINT "FK_54ee897f442cc7393a6d6165334" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: migration_workflow_owner FK_59cde25bbb0edbb82286e4806d2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_workflow_owner
    ADD CONSTRAINT "FK_59cde25bbb0edbb82286e4806d2" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_observation_cursors FK_5b6319b2e9a37c1064a72428f9a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observation_cursors
    ADD CONSTRAINT "FK_5b6319b2e9a37c1064a72428f9a" FOREIGN KEY ("observationScopeId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: agent_chat_attachments FK_5c048535b2132b40dfed2e640e5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_chat_attachments
    ADD CONSTRAINT "FK_5c048535b2132b40dfed2e640e5" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_published_version FK_5c76fb7ee939fe2530374d3f75a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_published_version
    ADD CONSTRAINT "FK_5c76fb7ee939fe2530374d3f75a" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE RESTRICT;


--
-- Name: agent_checkpoints FK_5e31c210f896d539964bf99fe32; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_checkpoints
    ADD CONSTRAINT "FK_5e31c210f896d539964bf99fe32" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: credential_dependency FK_5ec8e8c8d3539f3696cf73b43bf; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credential_dependency
    ADD CONSTRAINT "FK_5ec8e8c8d3539f3696cf73b43bf" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE CASCADE;


--
-- Name: project_relation FK_5f0643f6717905a05164090dde7; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_relation
    ADD CONSTRAINT "FK_5f0643f6717905a05164090dde7" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: workflow_review_activity FK_61048bf6220dd354c955a9d9379; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_activity
    ADD CONSTRAINT "FK_61048bf6220dd354c955a9d9379" FOREIGN KEY ("workflowReviewRequestId") REFERENCES public.workflow_review_request(id) ON DELETE CASCADE;


--
-- Name: project_relation FK_61448d56d61802b5dfde5cdb002; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_relation
    ADD CONSTRAINT "FK_61448d56d61802b5dfde5cdb002" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_workflow FK_619f5b0544bcec60c3387e82f2f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_workflow
    ADD CONSTRAINT "FK_619f5b0544bcec60c3387e82f2f" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: insights_by_period FK_6414cfed98daabbfdd61a1cfbc0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_by_period
    ADD CONSTRAINT "FK_6414cfed98daabbfdd61a1cfbc0" FOREIGN KEY ("metaId") REFERENCES public.insights_metadata("metaId") ON DELETE CASCADE;


--
-- Name: oauth_authorization_codes FK_64d965bd072ea24fb6da55468cd; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_authorization_codes
    ADD CONSTRAINT "FK_64d965bd072ea24fb6da55468cd" FOREIGN KEY ("clientId") REFERENCES public.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: agents_observation_cursors FK_64e92819f4b413661ed6e2c3c3d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observation_cursors
    ADD CONSTRAINT "FK_64e92819f4b413661ed6e2c3c3d" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: chat_hub_session_tools FK_6596a328affd8d4967ffb303eee; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_session_tools
    ADD CONSTRAINT "FK_6596a328affd8d4967ffb303eee" FOREIGN KEY ("toolId") REFERENCES public.chat_hub_tools(id) ON DELETE CASCADE;


--
-- Name: type_availability_policy_attachment FK_674705e4c8a3d3eb0736f8e8eee; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.type_availability_policy_attachment
    ADD CONSTRAINT "FK_674705e4c8a3d3eb0736f8e8eee" FOREIGN KEY ("policyId") REFERENCES public.type_availability_policy(id) ON DELETE RESTRICT;


--
-- Name: agent_credential_dependency FK_6a6948884969cb4204a1975578b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_credential_dependency
    ADD CONSTRAINT "FK_6a6948884969cb4204a1975578b" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: chat_hub_messages FK_6afb260449dd7a9b85355d4e0c9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_6afb260449dd7a9b85355d4e0c9" FOREIGN KEY ("executionId") REFERENCES public.execution_entity(id) ON DELETE SET NULL;


--
-- Name: agents_observation_locks FK_6b55089892e447c2f82e5ec60ed; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observation_locks
    ADD CONSTRAINT "FK_6b55089892e447c2f82e5ec60ed" FOREIGN KEY ("observationScopeId") REFERENCES public.agents_threads(id) ON DELETE CASCADE;


--
-- Name: activity_event FK_6bf94d5542661d2e1b9e0c41436; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_event
    ADD CONSTRAINT "FK_6bf94d5542661d2e1b9e0c41436" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: insights_raw FK_6e2e33741adef2a7c5d66befa4e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insights_raw
    ADD CONSTRAINT "FK_6e2e33741adef2a7c5d66befa4e" FOREIGN KEY ("metaId") REFERENCES public.insights_metadata("metaId") ON DELETE CASCADE;


--
-- Name: workflow_publish_history FK_6eab5bd9eedabe9c54bd879fc40; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publish_history
    ADD CONSTRAINT "FK_6eab5bd9eedabe9c54bd879fc40" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: dynamic_credential_user_entry FK_6edec973a6450990977bb854c38; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_user_entry
    ADD CONSTRAINT "FK_6edec973a6450990977bb854c38" FOREIGN KEY ("resolverId") REFERENCES public.dynamic_credential_resolver(id) ON DELETE CASCADE;


--
-- Name: project_pool_settings FK_6f5617b5fb0db43f92e39f5b626; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_pool_settings
    ADD CONSTRAINT "FK_6f5617b5fb0db43f92e39f5b626" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agent_skill_dependency FK_72325bb13511a51847c53fcb377; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_skill_dependency
    ADD CONSTRAINT "FK_72325bb13511a51847c53fcb377" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: oauth_access_tokens FK_7234a36d8e49a1fa85095328845; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_access_tokens
    ADD CONSTRAINT "FK_7234a36d8e49a1fa85095328845" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: self_healing_result FK_738c3c0198c5ad104645a14fdc1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "FK_738c3c0198c5ad104645a14fdc1" FOREIGN KEY ("suggestionId") REFERENCES public.workflow_suggestion(id) ON DELETE CASCADE;


--
-- Name: type_availability_policy_scope FK_73c152c542cea477208c3106193; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.type_availability_policy_scope
    ADD CONSTRAINT "FK_73c152c542cea477208c3106193" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: installed_nodes FK_73f857fc5dce682cef8a99c11dbddbc969618951; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installed_nodes
    ADD CONSTRAINT "FK_73f857fc5dce682cef8a99c11dbddbc969618951" FOREIGN KEY (package) REFERENCES public.installed_packages("packageName") ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: self_healing_configuration_reviewer FK_75fdd60d4d2a7d8129107853a51; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_reviewer
    ADD CONSTRAINT "FK_75fdd60d4d2a7d8129107853a51" FOREIGN KEY ("configurationId") REFERENCES public.self_healing_configuration(id) ON DELETE CASCADE;


--
-- Name: agent_skill_dependency FK_7676571bd6f41d9e32f0d066fe9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_skill_dependency
    ADD CONSTRAINT "FK_7676571bd6f41d9e32f0d066fe9" FOREIGN KEY ("skillVersionId") REFERENCES public.skill_version(id);


--
-- Name: oauth_access_tokens FK_78b26968132b7e5e45b75876481; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_access_tokens
    ADD CONSTRAINT "FK_78b26968132b7e5e45b75876481" FOREIGN KEY ("clientId") REFERENCES public.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: workflow_builder_session FK_7983c618db48f47bf5a4cc1e1e4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_builder_session
    ADD CONSTRAINT "FK_7983c618db48f47bf5a4cc1e1e4" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: agent_channel_status FK_7a723e6aad04d88057dea6a21f4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_channel_status
    ADD CONSTRAINT "FK_7a723e6aad04d88057dea6a21f4" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: workflow_publication_retry_state FK_7b73bc41b329a0d7ad736f79bb2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publication_retry_state
    ADD CONSTRAINT "FK_7b73bc41b329a0d7ad736f79bb2" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: chat_hub_sessions FK_7bc13b4c7e6afbfaf9be326c189; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_sessions
    ADD CONSTRAINT "FK_7bc13b4c7e6afbfaf9be326c189" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE SET NULL;


--
-- Name: skill FK_7d4fb6af107e507d9a86293cf9d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill
    ADD CONSTRAINT "FK_7d4fb6af107e507d9a86293cf9d" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: self_healing_investigation FK_7fa67c33c27bcc5d745c75a7eab; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_investigation
    ADD CONSTRAINT "FK_7fa67c33c27bcc5d745c75a7eab" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: folder FK_804ea52f6729e3940498bd54d78; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folder
    ADD CONSTRAINT "FK_804ea52f6729e3940498bd54d78" FOREIGN KEY ("parentFolderId") REFERENCES public.folder(id) ON DELETE CASCADE;


--
-- Name: shared_credentials FK_812c2852270da1247756e77f5a4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_credentials
    ADD CONSTRAINT "FK_812c2852270da1247756e77f5a4" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_reviewers FK_81d0a2584aa4e8e5e0d6aa68f32; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_reviewers
    ADD CONSTRAINT "FK_81d0a2584aa4e8e5e0d6aa68f32" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: self_healing_result FK_8366669b58b0f63a07cf2bbffcc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "FK_8366669b58b0f63a07cf2bbffcc" FOREIGN KEY ("backgroundUserId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: ai_builder_temporary_workflow FK_85a87a1ba0f61999fe11dc56325; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_builder_temporary_workflow
    ADD CONSTRAINT "FK_85a87a1ba0f61999fe11dc56325" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_sources FK_87640d646b020c3be8e16cd0fa6; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_sources
    ADD CONSTRAINT "FK_87640d646b020c3be8e16cd0fa6" FOREIGN KEY ("candidateId") REFERENCES public.agents_memory_entry_candidates(id) ON DELETE CASCADE;


--
-- Name: agent_history FK_8771675f44c58fb40e0feb9ee35; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_history
    ADD CONSTRAINT "FK_8771675f44c58fb40e0feb9ee35" FOREIGN KEY ("publishedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agents_observation_cursors FK_87aa187d27ea67eafd164905154; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observation_cursors
    ADD CONSTRAINT "FK_87aa187d27ea67eafd164905154" FOREIGN KEY ("observationScopeId") REFERENCES public.agents_threads(id) ON DELETE CASCADE;


--
-- Name: agent_history FK_87cd5a8da20304b089ea2f83fec; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_history
    ADD CONSTRAINT "FK_87cd5a8da20304b089ea2f83fec" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: migration_finding FK_88d7006b4ae5e8fd891189886be; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_finding
    ADD CONSTRAINT "FK_88d7006b4ae5e8fd891189886be" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_mcp_registry_connections FK_8b42c08a531d76410980c639a5b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_mcp_registry_connections
    ADD CONSTRAINT "FK_8b42c08a531d76410980c639a5b" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: instance_ai_iteration_logs FK_8bfcc6c51fd3d69b1eae8aebd49; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_iteration_logs
    ADD CONSTRAINT "FK_8bfcc6c51fd3d69b1eae8aebd49" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: trusted_key FK_8c2938d746943dd8f608d23c891; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_key
    ADD CONSTRAINT "FK_8c2938d746943dd8f608d23c891" FOREIGN KEY ("sourceId") REFERENCES public.trusted_key_source(id) ON DELETE CASCADE;


--
-- Name: test_case_execution FK_8e4b4774db42f1e6dda3452b2af; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT "FK_8e4b4774db42f1e6dda3452b2af" FOREIGN KEY ("testRunId") REFERENCES public.test_run(id) ON DELETE CASCADE;


--
-- Name: instance_ai_thread_grants FK_908202dbc0a9b52f669c11d730c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_thread_grants
    ADD CONSTRAINT "FK_908202dbc0a9b52f669c11d730c" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: data_table_column FK_930b6e8faaf88294cef23484160; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_table_column
    ADD CONSTRAINT "FK_930b6e8faaf88294cef23484160" FOREIGN KEY ("dataTableId") REFERENCES public.data_table(id) ON DELETE CASCADE;


--
-- Name: agents FK_940597dfe9753375309ce6aeea0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents
    ADD CONSTRAINT "FK_940597dfe9753375309ce6aeea0" FOREIGN KEY ("activeVersionId") REFERENCES public.agent_history("versionId") ON DELETE SET NULL;


--
-- Name: dynamic_credential_user_entry FK_945ba70b342a066d1306b12ccd2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_user_entry
    ADD CONSTRAINT "FK_945ba70b342a066d1306b12ccd2" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE CASCADE;


--
-- Name: folder_tag FK_94a60854e06f2897b2e0d39edba; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folder_tag
    ADD CONSTRAINT "FK_94a60854e06f2897b2e0d39edba" FOREIGN KEY ("folderId") REFERENCES public.folder(id) ON DELETE CASCADE;


--
-- Name: skill_version FK_9565d0fbf32cd463f9b47c7adab; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill_version
    ADD CONSTRAINT "FK_9565d0fbf32cd463f9b47c7adab" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agents_memory_entry_locks FK_9594c0983cfee1c8ff49b05848b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_locks
    ADD CONSTRAINT "FK_9594c0983cfee1c8ff49b05848b" FOREIGN KEY ("resourceId") REFERENCES public.agents_resources(id) ON DELETE CASCADE;


--
-- Name: agent_version_skill_dependency FK_97472baf9196d914d9cd9de6201; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_version_skill_dependency
    ADD CONSTRAINT "FK_97472baf9196d914d9cd9de6201" FOREIGN KEY ("agentVersionId") REFERENCES public.agent_history("versionId") ON DELETE CASCADE;


--
-- Name: execution_annotations FK_97f863fa83c4786f19565084960; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_annotations
    ADD CONSTRAINT "FK_97f863fa83c4786f19565084960" FOREIGN KEY ("executionId") REFERENCES public.execution_entity(id) ON DELETE CASCADE;


--
-- Name: self_healing_result FK_98095dea3ff814d4ee37a1380e6; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "FK_98095dea3ff814d4ee37a1380e6" FOREIGN KEY ("dismissedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: self_healing_result FK_9a3fe8a8f872917949d8de1bb4a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "FK_9a3fe8a8f872917949d8de1bb4a" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: chat_hub_agents FK_9c61ad497dcbae499c96a6a78ba; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_agents
    ADD CONSTRAINT "FK_9c61ad497dcbae499c96a6a78ba" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE SET NULL;


--
-- Name: agent_eval_rating FK_9cadae6591c64498f1b58a2cef3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_rating
    ADD CONSTRAINT "FK_9cadae6591c64498f1b58a2cef3" FOREIGN KEY ("resultId") REFERENCES public.agent_eval_result(id) ON DELETE CASCADE;


--
-- Name: workflow_review_activity_comment FK_9cfac4b106553d0930a1962bea0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_activity_comment
    ADD CONSTRAINT "FK_9cfac4b106553d0930a1962bea0" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agent_eval_dataset FK_9d3a6fd750f7746de453cf4d5ed; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_dataset
    ADD CONSTRAINT "FK_9d3a6fd750f7746de453cf4d5ed" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: app_version FK_9f1db6f02f5a0d1ae2f2b41a327; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_version
    ADD CONSTRAINT "FK_9f1db6f02f5a0d1ae2f2b41a327" FOREIGN KEY ("sourceArtifactId") REFERENCES public.app_artifact(id) ON DELETE RESTRICT;


--
-- Name: chat_hub_sessions FK_9f9293d9f552496c40e0d1a8f80; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_sessions
    ADD CONSTRAINT "FK_9f9293d9f552496c40e0d1a8f80" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE SET NULL;


--
-- Name: agent_workflow_dependency FK_a2694df196a66064edbdbe38b94; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_workflow_dependency
    ADD CONSTRAINT "FK_a2694df196a66064edbdbe38b94" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: agents FK_a30d560207c4071d98aa03c179c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents
    ADD CONSTRAINT "FK_a30d560207c4071d98aa03c179c" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: execution_annotation_tags FK_a3697779b366e131b2bbdae2976; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_annotation_tags
    ADD CONSTRAINT "FK_a3697779b366e131b2bbdae2976" FOREIGN KEY ("tagId") REFERENCES public.annotation_tag_entity(id) ON DELETE CASCADE;


--
-- Name: dynamic_credential_user_entry FK_a36dc616fabc3f736bb82410a22; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_user_entry
    ADD CONSTRAINT "FK_a36dc616fabc3f736bb82410a22" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: shared_workflow FK_a45ea5f27bcfdc21af9b4188560; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_workflow
    ADD CONSTRAINT "FK_a45ea5f27bcfdc21af9b4188560" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: evaluation_collection FK_a48ce930c3bc7604894b8f0eaad; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_collection
    ADD CONSTRAINT "FK_a48ce930c3bc7604894b8f0eaad" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: workflow_dependency FK_a4ff2d9b9628ea988fa9e7d0bf8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_dependency
    ADD CONSTRAINT "FK_a4ff2d9b9628ea988fa9e7d0bf8" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: oauth_user_consents FK_a651acea2f6c97f8c4514935486; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_user_consents
    ADD CONSTRAINT "FK_a651acea2f6c97f8c4514935486" FOREIGN KEY ("clientId") REFERENCES public.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: oauth_refresh_tokens FK_a699f3ed9fd0c1b19bc2608ac53; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_refresh_tokens
    ADD CONSTRAINT "FK_a699f3ed9fd0c1b19bc2608ac53" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: dynamic_credential_entry FK_a6d1dd080958304a47a02952aab; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_entry
    ADD CONSTRAINT "FK_a6d1dd080958304a47a02952aab" FOREIGN KEY (credential_id) REFERENCES public.credentials_entity(id) ON DELETE CASCADE;


--
-- Name: agent_plan FK_a72ec0a4fc0c1d6aa1d7a177e32; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_plan
    ADD CONSTRAINT "FK_a72ec0a4fc0c1d6aa1d7a177e32" FOREIGN KEY ("threadId") REFERENCES public.agent_execution_threads(id) ON DELETE CASCADE;


--
-- Name: agent_message_queue FK_a74f9154a59430986112d70cb16; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_message_queue
    ADD CONSTRAINT "FK_a74f9154a59430986112d70cb16" FOREIGN KEY ("threadId") REFERENCES public.agent_execution_threads(id) ON DELETE CASCADE;


--
-- Name: instance_ai_observations FK_a80e0ee839a2f10ba4b86e19998; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observations
    ADD CONSTRAINT "FK_a80e0ee839a2f10ba4b86e19998" FOREIGN KEY ("supersededBy") REFERENCES public.instance_ai_observations(id);


--
-- Name: folder FK_a8260b0b36939c6247f385b8221; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folder
    ADD CONSTRAINT "FK_a8260b0b36939c6247f385b8221" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_authors FK_a9c79ab0c352aa0496c39ea56a4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_authors
    ADD CONSTRAINT "FK_a9c79ab0c352aa0496c39ea56a4" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: oauth_authorization_codes FK_aa8d3560484944c19bdf79ffa16; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_authorization_codes
    ADD CONSTRAINT "FK_aa8d3560484944c19bdf79ffa16" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_candidates FK_ac7ada75df7cc8ced228921d5a9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_candidates
    ADD CONSTRAINT "FK_ac7ada75df7cc8ced228921d5a9" FOREIGN KEY ("threadId") REFERENCES public.agents_threads(id) ON DELETE CASCADE;


--
-- Name: agent_files FK_aca4514cb500494b64356c2e164; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_files
    ADD CONSTRAINT "FK_aca4514cb500494b64356c2e164" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: chat_hub_messages FK_acf8926098f063cdbbad8497fd1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_acf8926098f063cdbbad8497fd1" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE SET NULL;


--
-- Name: agent_execution FK_add2432fb6034cc18b6af299dce; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution
    ADD CONSTRAINT "FK_add2432fb6034cc18b6af299dce" FOREIGN KEY ("threadId") REFERENCES public.agent_execution_threads(id) ON DELETE CASCADE;


--
-- Name: ai_preference FK_aeb2ce3354b55bd61c8d7e17169; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_preference
    ADD CONSTRAINT "FK_aeb2ce3354b55bd61c8d7e17169" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agent_execution FK_agent_execution_parentExecutionId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution
    ADD CONSTRAINT "FK_agent_execution_parentExecutionId" FOREIGN KEY ("parentExecutionId") REFERENCES public.agent_execution(id) ON DELETE SET NULL;


--
-- Name: agent_execution_threads FK_agent_execution_threads_owner; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_threads
    ADD CONSTRAINT "FK_agent_execution_threads_owner" FOREIGN KEY ("ownerId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agent_message_queue FK_agent_message_queue_messageId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_message_queue
    ADD CONSTRAINT "FK_agent_message_queue_messageId" FOREIGN KEY ("messageId") REFERENCES public.agents_messages(id) ON DELETE CASCADE;


--
-- Name: oauth_refresh_tokens FK_b388696ce4d8be7ffbe8d3e4b69; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_refresh_tokens
    ADD CONSTRAINT "FK_b388696ce4d8be7ffbe8d3e4b69" FOREIGN KEY ("clientId") REFERENCES public.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_candidates FK_b3d0f5fe54565580bc1f5febb6e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_candidates
    ADD CONSTRAINT "FK_b3d0f5fe54565580bc1f5febb6e" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: workflow_suggestion FK_b415d749769e092f51575def2d2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion
    ADD CONSTRAINT "FK_b415d749769e092f51575def2d2" FOREIGN KEY ("backgroundUserId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: workflow_publish_history FK_b4cfbc7556d07f36ca177f5e473; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publish_history
    ADD CONSTRAINT "FK_b4cfbc7556d07f36ca177f5e473" FOREIGN KEY ("versionId") REFERENCES public.workflow_history("versionId") ON DELETE SET NULL;


--
-- Name: agent_task_run_lock FK_b57a2862ae869aab24e54cefd48; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_task_run_lock
    ADD CONSTRAINT "FK_b57a2862ae869aab24e54cefd48" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: workflow_publication_trigger_status FK_b7b496d8d1a21158c65f475cd88; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publication_trigger_status
    ADD CONSTRAINT "FK_b7b496d8d1a21158c65f475cd88" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: chat_hub_tools FK_b8030b47af9213f1fd15450fb7f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_tools
    ADD CONSTRAINT "FK_b8030b47af9213f1fd15450fb7f" FOREIGN KEY ("ownerId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_reviewers FK_ba29e1cc5cdba43ce7b810b3ddd; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_reviewers
    ADD CONSTRAINT "FK_ba29e1cc5cdba43ce7b810b3ddd" FOREIGN KEY ("workflowReviewRequestId") REFERENCES public.workflow_review_request(id) ON DELETE CASCADE;


--
-- Name: instance_ai_pending_confirmations FK_ba67ee8dc311830a2eea89b6e96; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_pending_confirmations
    ADD CONSTRAINT "FK_ba67ee8dc311830a2eea89b6e96" FOREIGN KEY ("threadId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: role_mapping_rule FK_bb66e404c35996b0d6946177501; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping_rule
    ADD CONSTRAINT "FK_bb66e404c35996b0d6946177501" FOREIGN KEY (role) REFERENCES public.role(slug) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: project_secrets_provider_access FK_bd264b81209355b543878deedb1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_secrets_provider_access
    ADD CONSTRAINT "FK_bd264b81209355b543878deedb1" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agent_execution_message_links FK_be7d0a2fd1360c9fa09baf84f60; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_message_links
    ADD CONSTRAINT "FK_be7d0a2fd1360c9fa09baf84f60" FOREIGN KEY ("messageId") REFERENCES public.agents_messages(id) ON DELETE CASCADE;


--
-- Name: self_healing_configuration_workflow FK_bfd82d710c4ea7de5c38a64dd76; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_workflow
    ADD CONSTRAINT "FK_bfd82d710c4ea7de5c38a64dd76" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: workflow_publish_history FK_c01316f8c2d7101ec4fa9809267; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publish_history
    ADD CONSTRAINT "FK_c01316f8c2d7101ec4fa9809267" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: execution_annotation_tags FK_c1519757391996eb06064f0e7c8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_annotation_tags
    ADD CONSTRAINT "FK_c1519757391996eb06064f0e7c8" FOREIGN KEY ("annotationId") REFERENCES public.execution_annotations(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request FK_c218d1df94adc3b169dee3cc06c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request
    ADD CONSTRAINT "FK_c218d1df94adc3b169dee3cc06c" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_authors FK_c255ae5087010c1ab73ac8684af; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_authors
    ADD CONSTRAINT "FK_c255ae5087010c1ab73ac8684af" FOREIGN KEY ("workflowReviewRequestId") REFERENCES public.workflow_review_request(id) ON DELETE CASCADE;


--
-- Name: data_table FK_c2a794257dee48af7c9abf681de; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_table
    ADD CONSTRAINT "FK_c2a794257dee48af7c9abf681de" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agents_memory_entry_sources FK_c38e8a57a36b880e39a52ada2e8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_sources
    ADD CONSTRAINT "FK_c38e8a57a36b880e39a52ada2e8" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: agent_version_skill_dependency FK_c494292243a7e510acd0331c3d1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_version_skill_dependency
    ADD CONSTRAINT "FK_c494292243a7e510acd0331c3d1" FOREIGN KEY ("skillId") REFERENCES public.skill(id) ON DELETE CASCADE;


--
-- Name: project_relation FK_c6b99592dc96b0d836d7a21db91; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_relation
    ADD CONSTRAINT "FK_c6b99592dc96b0d836d7a21db91" FOREIGN KEY (role) REFERENCES public.role(slug);


--
-- Name: workflow_suggestion_activity FK_c9a28e6f7349dc4950aeb858692; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion_activity
    ADD CONSTRAINT "FK_c9a28e6f7349dc4950aeb858692" FOREIGN KEY ("suggestionId") REFERENCES public.workflow_suggestion(id) ON DELETE CASCADE;


--
-- Name: migration_workflow_owner FK_ca859918be95d42fa6f698791c3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_workflow_owner
    ADD CONSTRAINT "FK_ca859918be95d42fa6f698791c3" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agents_memory_entry_sources FK_cb7c15d22fd068a0806aa57fc03; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_sources
    ADD CONSTRAINT "FK_cb7c15d22fd068a0806aa57fc03" FOREIGN KEY ("observationId") REFERENCES public.agents_observations(id) ON DELETE CASCADE;


--
-- Name: agent_background_job FK_ce131bff629d89015893e350e9c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_background_job
    ADD CONSTRAINT "FK_ce131bff629d89015893e350e9c" FOREIGN KEY ("planId") REFERENCES public.agent_plan(id) ON DELETE SET NULL;


--
-- Name: chat_hub_messages FK_chat_hub_messages_agentId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_chat_hub_messages_agentId" FOREIGN KEY ("agentId") REFERENCES public.chat_hub_agents(id) ON DELETE SET NULL;


--
-- Name: chat_hub_sessions FK_chat_hub_sessions_agentId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_sessions
    ADD CONSTRAINT "FK_chat_hub_sessions_agentId" FOREIGN KEY ("agentId") REFERENCES public.chat_hub_agents(id) ON DELETE SET NULL;


--
-- Name: agents_observations FK_d206432be97b7ed88d187479b1b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_observations
    ADD CONSTRAINT "FK_d206432be97b7ed88d187479b1b" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: agent_background_job FK_d46c6f00730c2ef8bcb6ee24b67; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_background_job
    ADD CONSTRAINT "FK_d46c6f00730c2ef8bcb6ee24b67" FOREIGN KEY ("parentAgentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request FK_d53ef208e6055f328dd7b897e51; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request
    ADD CONSTRAINT "FK_d53ef208e6055f328dd7b897e51" FOREIGN KEY ("closedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: instance_ai_observations FK_d54fc84a6c8ac91b5e0db0378a4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observations
    ADD CONSTRAINT "FK_d54fc84a6c8ac91b5e0db0378a4" FOREIGN KEY ("observationScopeId") REFERENCES public.instance_ai_threads(id) ON DELETE CASCADE;


--
-- Name: dynamic_credential_entry FK_d61a12235d268a49af6a3c09c13; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dynamic_credential_entry
    ADD CONSTRAINT "FK_d61a12235d268a49af6a3c09c13" FOREIGN KEY (resolver_id) REFERENCES public.dynamic_credential_resolver(id) ON DELETE CASCADE;


--
-- Name: evaluation_collection FK_d634a0c93fd7de68a87eab951b2; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_collection
    ADD CONSTRAINT "FK_d634a0c93fd7de68a87eab951b2" FOREIGN KEY ("evaluationConfigId") REFERENCES public.evaluation_config(id) ON DELETE CASCADE;


--
-- Name: test_run FK_d6870d3b6e4c185d33926f423c8; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run
    ADD CONSTRAINT "FK_d6870d3b6e4c185d33926f423c8" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: shared_workflow FK_daa206a04983d47d0a9c34649ce; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shared_workflow
    ADD CONSTRAINT "FK_daa206a04983d47d0a9c34649ce" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: instance_ai_observations FK_daef2195a4a846eb70eed15e039; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_observations
    ADD CONSTRAINT "FK_daef2195a4a846eb70eed15e039" FOREIGN KEY ("parentId") REFERENCES public.instance_ai_observations(id);


--
-- Name: folder_tag FK_dc88164176283de80af47621746; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.folder_tag
    ADD CONSTRAINT "FK_dc88164176283de80af47621746" FOREIGN KEY ("tagId") REFERENCES public.tag_entity(id) ON DELETE CASCADE;


--
-- Name: role_mapping_rule_project FK_dd7ce4dfa09e95b36a626bd9de3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_mapping_rule_project
    ADD CONSTRAINT "FK_dd7ce4dfa09e95b36a626bd9de3" FOREIGN KEY ("roleMappingRuleId") REFERENCES public.role_mapping_rule(id) ON DELETE CASCADE;


--
-- Name: workflow_published_version FK_df3428a541b802d6a63ac56e330; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_published_version
    ADD CONSTRAINT "FK_df3428a541b802d6a63ac56e330" FOREIGN KEY ("publishedVersionId") REFERENCES public.workflow_history("versionId") ON DELETE RESTRICT;


--
-- Name: instance_ai_pending_confirmations FK_df5fd25c8bbfd2b042602600d8e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_pending_confirmations
    ADD CONSTRAINT "FK_df5fd25c8bbfd2b042602600d8e" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: agent_version_skill_dependency FK_df63badfd7d3f2aa622ece471c4; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_version_skill_dependency
    ADD CONSTRAINT "FK_df63badfd7d3f2aa622ece471c4" FOREIGN KEY ("skillVersionId") REFERENCES public.skill_version(id);


--
-- Name: agent_eval_rating FK_e06a7408573a3e152e673977d2c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_rating
    ADD CONSTRAINT "FK_e06a7408573a3e152e673977d2c" FOREIGN KEY ("ratedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: user_api_keys FK_e131705cbbc8fb589889b02d457; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_api_keys
    ADD CONSTRAINT "FK_e131705cbbc8fb589889b02d457" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: chat_hub_messages FK_e22538eb50a71a17954cd7e076c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_e22538eb50a71a17954cd7e076c" FOREIGN KEY ("sessionId") REFERENCES public.chat_hub_sessions(id) ON DELETE CASCADE;


--
-- Name: workflow_review_request_workflow FK_e44b652e6dc99ef1364a2d85504; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_workflow
    ADD CONSTRAINT "FK_e44b652e6dc99ef1364a2d85504" FOREIGN KEY ("workflowReviewRequestId") REFERENCES public.workflow_review_request(id) ON DELETE CASCADE;


--
-- Name: test_case_execution FK_e48965fac35d0f5b9e7f51d8c44; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_case_execution
    ADD CONSTRAINT "FK_e48965fac35d0f5b9e7f51d8c44" FOREIGN KEY ("executionId") REFERENCES public.execution_entity(id) ON DELETE SET NULL;


--
-- Name: agent_workflow_dependency FK_e5511a5e9eab71b7e516bdc04e9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_workflow_dependency
    ADD CONSTRAINT "FK_e5511a5e9eab71b7e516bdc04e9" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: chat_hub_messages FK_e5d1fa722c5a8d38ac204746662; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_messages
    ADD CONSTRAINT "FK_e5d1fa722c5a8d38ac204746662" FOREIGN KEY ("previousMessageId") REFERENCES public.chat_hub_messages(id) ON DELETE CASCADE;


--
-- Name: chat_hub_session_tools FK_e649bf1295f4ed8d4299ed290f9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_session_tools
    ADD CONSTRAINT "FK_e649bf1295f4ed8d4299ed290f9" FOREIGN KEY ("sessionId") REFERENCES public.chat_hub_sessions(id) ON DELETE CASCADE;


--
-- Name: migration_workflow_owner FK_e6e5e4cab49ec23a544ffc9337a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migration_workflow_owner
    ADD CONSTRAINT "FK_e6e5e4cab49ec23a544ffc9337a" FOREIGN KEY ("assignedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agent_execution_message_links FK_e78f470a036d01f9e395d53bb59; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_message_links
    ADD CONSTRAINT "FK_e78f470a036d01f9e395d53bb59" FOREIGN KEY ("executionId") REFERENCES public.agent_execution(id) ON DELETE CASCADE;


--
-- Name: agent_chat_subscriptions FK_e79153bd179c011e779d5016796; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_chat_subscriptions
    ADD CONSTRAINT "FK_e79153bd179c011e779d5016796" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: self_healing_configuration_reviewer FK_e87386774ef62c6aac38fd3e99b; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_configuration_reviewer
    ADD CONSTRAINT "FK_e87386774ef62c6aac38fd3e99b" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: ai_preference FK_e9059770c01bfda6062d78d9f8e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_preference
    ADD CONSTRAINT "FK_e9059770c01bfda6062d78d9f8e" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: skill_file FK_e9ab50b795ec8858702b7333d13; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill_file
    ADD CONSTRAINT "FK_e9ab50b795ec8858702b7333d13" FOREIGN KEY ("skillVersionId") REFERENCES public.skill_version(id) ON DELETE CASCADE;


--
-- Name: app_version FK_e9aeab5b1db8dc77708231ae44e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_version
    ADD CONSTRAINT "FK_e9aeab5b1db8dc77708231ae44e" FOREIGN KEY ("appId") REFERENCES public.app(id) ON DELETE CASCADE;


--
-- Name: chat_hub_sessions FK_e9ecf8ede7d989fcd18790fe36a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_hub_sessions
    ADD CONSTRAINT "FK_e9ecf8ede7d989fcd18790fe36a" FOREIGN KEY ("ownerId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: user FK_eaea92ee7bfb9c1b6cd01505d56; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "FK_eaea92ee7bfb9c1b6cd01505d56" FOREIGN KEY ("roleSlug") REFERENCES public.role(slug);


--
-- Name: self_healing_investigation FK_eb5b7d44599bd9a34f02f071b23; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_investigation
    ADD CONSTRAINT "FK_eb5b7d44599bd9a34f02f071b23" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: agent_eval_dataset FK_eda9e5fa5558d3f16bc2f6c21b6; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_eval_dataset
    ADD CONSTRAINT "FK_eda9e5fa5558d3f16bc2f6c21b6" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: workflow_publication_trigger_status FK_ef1994db9d0ac1b6a5c89b5f729; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_publication_trigger_status
    ADD CONSTRAINT "FK_ef1994db9d0ac1b6a5c89b5f729" FOREIGN KEY ("versionId") REFERENCES public.workflow_history("versionId") ON DELETE CASCADE;


--
-- Name: agent_message_queue FK_eff54787927c2968dc24495c911; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_message_queue
    ADD CONSTRAINT "FK_eff54787927c2968dc24495c911" FOREIGN KEY ("steeringExecutionId") REFERENCES public.agent_execution(id);


--
-- Name: agent_execution_threads FK_f00b52d74fe11838e1fe086deea; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_execution_threads
    ADD CONSTRAINT "FK_f00b52d74fe11838e1fe086deea" FOREIGN KEY ("taskVersionId") REFERENCES public.agent_history("versionId") ON DELETE SET NULL;


--
-- Name: agents_memory_entry_candidates FK_f1857f6716aa258393dd6f33243; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agents_memory_entry_candidates
    ADD CONSTRAINT "FK_f1857f6716aa258393dd6f33243" FOREIGN KEY ("sourceMessageId") REFERENCES public.agents_messages(id) ON DELETE SET NULL;


--
-- Name: evaluation_collection FK_f4561f38b5a22a4f090d5cd3eae; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_collection
    ADD CONSTRAINT "FK_f4561f38b5a22a4f090d5cd3eae" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: agent_task_definition FK_f45d0535a2ed59b6c2dd6da98a0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_task_definition
    ADD CONSTRAINT "FK_f45d0535a2ed59b6c2dd6da98a0" FOREIGN KEY ("agentId") REFERENCES public.agents(id) ON DELETE CASCADE;


--
-- Name: workflow_suggestion FK_f6289858234727cdff168626dc9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion
    ADD CONSTRAINT "FK_f6289858234727cdff168626dc9" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: app FK_f84dd7eb539e46e0c233fa09b20; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app
    ADD CONSTRAINT "FK_f84dd7eb539e46e0c233fa09b20" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: skill_version FK_f87064c0a29efd2d5195328d91a; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.skill_version
    ADD CONSTRAINT "FK_f87064c0a29efd2d5195328d91a" FOREIGN KEY ("skillId") REFERENCES public.skill(id) ON DELETE CASCADE;


--
-- Name: workflow_review_activity FK_fcf78b037a72fc7aa01ab237e08; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_activity
    ADD CONSTRAINT "FK_fcf78b037a72fc7aa01ab237e08" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: evaluation_config FK_fd7542bb123074760285dc1bbf3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_config
    ADD CONSTRAINT "FK_fd7542bb123074760285dc1bbf3" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: agent_credential_dependency FK_fec7ee37062350d6a4a2979327d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_credential_dependency
    ADD CONSTRAINT "FK_fec7ee37062350d6a4a2979327d" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE CASCADE;


--
-- Name: agent_plan_history FK_ff6ebe6c2b329aba472095b4a5d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_plan_history
    ADD CONSTRAINT "FK_ff6ebe6c2b329aba472095b4a5d" FOREIGN KEY ("planId") REFERENCES public.agent_plan(id) ON DELETE CASCADE;


--
-- Name: idempotency_key FK_idempotency_key_userId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_key
    ADD CONSTRAINT "FK_idempotency_key_userId" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: instance_ai_threads FK_instance_ai_threads_projectId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_ai_threads
    ADD CONSTRAINT "FK_instance_ai_threads_projectId" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: instance_credential_assignment FK_instance_credential_assignment_credential; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.instance_credential_assignment
    ADD CONSTRAINT "FK_instance_credential_assignment_credential" FOREIGN KEY ("credentialId") REFERENCES public.credentials_entity(id) ON DELETE RESTRICT;


--
-- Name: poller_state FK_poller_state_workflowId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.poller_state
    ADD CONSTRAINT "FK_poller_state_workflowId" FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: promotion_environment_project FK_promotion_environment_project_environmentId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_environment_project
    ADD CONSTRAINT "FK_promotion_environment_project_environmentId" FOREIGN KEY ("environmentId") REFERENCES public.promotion_environment(id) ON DELETE CASCADE;


--
-- Name: promotion_environment_project FK_promotion_environment_project_projectId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_environment_project
    ADD CONSTRAINT "FK_promotion_environment_project_projectId" FOREIGN KEY ("projectId") REFERENCES public.project(id) ON DELETE CASCADE;


--
-- Name: promotion_environment FK_promotion_environment_providerId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_environment
    ADD CONSTRAINT "FK_promotion_environment_providerId" FOREIGN KEY ("providerId") REFERENCES public.promotion_provider(id) ON DELETE RESTRICT;


--
-- Name: promotion_review FK_promotion_review_approvedById; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_review
    ADD CONSTRAINT "FK_promotion_review_approvedById" FOREIGN KEY ("approvedById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: promotion_review FK_promotion_review_createdById; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_review
    ADD CONSTRAINT "FK_promotion_review_createdById" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: promotion_review FK_promotion_review_environmentId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_review
    ADD CONSTRAINT "FK_promotion_review_environmentId" FOREIGN KEY ("environmentId") REFERENCES public.promotion_environment(id) ON DELETE SET NULL;


--
-- Name: promotion_run FK_promotion_run_createdById; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_run
    ADD CONSTRAINT "FK_promotion_run_createdById" FOREIGN KEY ("createdById") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: promotion_run FK_promotion_run_environmentId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_run
    ADD CONSTRAINT "FK_promotion_run_environmentId" FOREIGN KEY ("environmentId") REFERENCES public.promotion_environment(id) ON DELETE SET NULL;


--
-- Name: promotion_run FK_promotion_run_reviewId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_run
    ADD CONSTRAINT "FK_promotion_run_reviewId" FOREIGN KEY ("reviewId") REFERENCES public.promotion_review(id) ON DELETE SET NULL;


--
-- Name: role_scope FK_role; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_scope
    ADD CONSTRAINT "FK_role" FOREIGN KEY ("roleSlug") REFERENCES public.role(slug) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: scheduled_task FK_scheduled_task_jobId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.scheduled_task
    ADD CONSTRAINT "FK_scheduled_task_jobId" FOREIGN KEY ("jobId") REFERENCES public.scheduled_job(id) ON DELETE CASCADE;


--
-- Name: role_scope FK_scope; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_scope
    ADD CONSTRAINT "FK_scope" FOREIGN KEY ("scopeSlug") REFERENCES public.scope(slug) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: self_healing_investigation FK_self_healing_investigation_configuration; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_investigation
    ADD CONSTRAINT "FK_self_healing_investigation_configuration" FOREIGN KEY ("configurationId") REFERENCES public.self_healing_configuration(id) ON DELETE CASCADE;


--
-- Name: self_healing_result FK_self_healing_result_configuration; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.self_healing_result
    ADD CONSTRAINT "FK_self_healing_result_configuration" FOREIGN KEY ("configurationId") REFERENCES public.self_healing_configuration(id) ON DELETE CASCADE;


--
-- Name: test_run FK_test_run_collection_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run
    ADD CONSTRAINT "FK_test_run_collection_id" FOREIGN KEY ("collectionId") REFERENCES public.evaluation_collection(id) ON DELETE SET NULL;


--
-- Name: test_run FK_test_run_evaluation_config_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_run
    ADD CONSTRAINT "FK_test_run_evaluation_config_id" FOREIGN KEY ("evaluationConfigId") REFERENCES public.evaluation_config(id) ON DELETE SET NULL;


--
-- Name: workflow_review_request_workflow FK_workflow_review_request_workflow_baselineVersionId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_review_request_workflow
    ADD CONSTRAINT "FK_workflow_review_request_workflow_baselineVersionId" FOREIGN KEY ("baselineVersionId") REFERENCES public.workflow_history("versionId") ON DELETE SET NULL;


--
-- Name: workflow_suggestion_activity FK_workflow_suggestion_activity_actor; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_suggestion_activity
    ADD CONSTRAINT "FK_workflow_suggestion_activity_actor" FOREIGN KEY ("actorId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: app app_draftVersionId_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app
    ADD CONSTRAINT "app_draftVersionId_foreign" FOREIGN KEY ("draftVersionId") REFERENCES public.app_version(id) ON DELETE SET NULL;


--
-- Name: app app_publishedVersionId_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app
    ADD CONSTRAINT "app_publishedVersionId_foreign" FOREIGN KEY ("publishedVersionId") REFERENCES public.app_version(id) ON DELETE SET NULL;


--
-- Name: auth_identity auth_identity_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_identity
    ADD CONSTRAINT "auth_identity_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."user"(id);


--
-- Name: credentials_entity credentials_entity_resolverId_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credentials_entity
    ADD CONSTRAINT "credentials_entity_resolverId_foreign" FOREIGN KEY ("resolverId") REFERENCES public.dynamic_credential_resolver(id) ON DELETE SET NULL;


--
-- Name: execution_data execution_data_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_data
    ADD CONSTRAINT execution_data_fk FOREIGN KEY ("executionId") REFERENCES public.execution_entity(id) ON DELETE CASCADE;


--
-- Name: execution_entity fk_execution_entity_workflow_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.execution_entity
    ADD CONSTRAINT fk_execution_entity_workflow_id FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: webhook_entity fk_webhook_entity_workflow_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_entity
    ADD CONSTRAINT fk_webhook_entity_workflow_id FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: workflow_entity fk_workflow_parent_folder; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflow_entity
    ADD CONSTRAINT fk_workflow_parent_folder FOREIGN KEY ("parentFolderId") REFERENCES public.folder(id) ON DELETE CASCADE;


--
-- Name: workflows_tags fk_workflows_tags_tag_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflows_tags
    ADD CONSTRAINT fk_workflows_tags_tag_id FOREIGN KEY ("tagId") REFERENCES public.tag_entity(id) ON DELETE CASCADE;


--
-- Name: workflows_tags fk_workflows_tags_workflow_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workflows_tags
    ADD CONSTRAINT fk_workflows_tags_workflow_id FOREIGN KEY ("workflowId") REFERENCES public.workflow_entity(id) ON DELETE CASCADE;


--
-- Name: project projects_creatorId_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project
    ADD CONSTRAINT "projects_creatorId_foreign" FOREIGN KEY ("creatorId") REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: trusted_source_identity trusted_source_identity_sourceId_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_source_identity
    ADD CONSTRAINT "trusted_source_identity_sourceId_foreign" FOREIGN KEY ("sourceId") REFERENCES public.trusted_source(id) ON DELETE CASCADE;


--
-- Name: trusted_source_identity trusted_source_identity_userId_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trusted_source_identity
    ADD CONSTRAINT "trusted_source_identity_userId_foreign" FOREIGN KEY ("userId") REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



-- =====================================================================
-- End of SpaceX Agent Hub SQL Database Export
-- =====================================================================
