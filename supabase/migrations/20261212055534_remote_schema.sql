SET local check_function_bodies = off;

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "service_role";

CREATE EXTENSION "pg_cron";

CREATE TABLE "public"."applications" (
  "id"                uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "project_id"        uuid                     NOT NULL,
  "applicant_id"      uuid                     NOT NULL,
  "cover_message"     text,
  "proposed_approach" text,
  "status"            text                     NOT NULL DEFAULT 'pending'::text,
  "reviewed_by"       uuid,
  "reviewed_at"       timestamp with time zone,
  "created_at"        timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"        timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "applications_pkey" PRIMARY KEY (id),
  CONSTRAINT "applications_project_id_applicant_id_key" UNIQUE (project_id, applicant_id),
  CONSTRAINT "applications_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'reviewing'::text, 'accepted'::text, 'rejected'::text, 'withdrawn'::text])))
);

ALTER TABLE "public"."applications"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."business_members" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "business_id" uuid                     NOT NULL,
  "user_id"     uuid                     NOT NULL,
  "role"        text                     NOT NULL DEFAULT 'member'::text,
  "joined_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "business_members_business_id_user_id_key" UNIQUE (business_id, user_id),
  CONSTRAINT "business_members_pkey" PRIMARY KEY (id),
  CONSTRAINT "business_members_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'reviewer'::text, 'member'::text])))
);

ALTER TABLE "public"."business_members"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."businesses" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "name"        text                     NOT NULL,
  "slug"        text                     NOT NULL,
  "description" text,
  "website_url" text,
  "logo_url"    text,
  "created_by"  uuid                     NOT NULL,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "businesses_pkey" PRIMARY KEY (id),
  CONSTRAINT "businesses_slug_key" UNIQUE (slug)
);

ALTER TABLE "public"."businesses"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."collaboration_feedback" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id" uuid                     NOT NULL,
  "reviewer_id"      uuid                     NOT NULL,
  "recipient_id"     uuid                     NOT NULL,
  "rating"           integer                  NOT NULL,
  "feedback_text"    text,
  "status"           text                     NOT NULL DEFAULT 'pending'::text,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "published_at"     timestamp with time zone,
  "assignment_id"    uuid,
  CONSTRAINT "collaboration_feedback_check" CHECK ((reviewer_id <> recipient_id)),
  CONSTRAINT "collaboration_feedback_collaboration_id_reviewer_id_recipie_key" UNIQUE (collaboration_id, reviewer_id, recipient_id),
  CONSTRAINT "collaboration_feedback_pkey" PRIMARY KEY (id),
  CONSTRAINT "collaboration_feedback_rating_check" CHECK (((rating >= 1) AND (rating <= 5))),
  CONSTRAINT "collaboration_feedback_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'published'::text, 'hidden'::text, 'under_review'::text])))
);

ALTER TABLE "public"."collaboration_feedback"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."collaboration_members" (
  "id"                    uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id"      uuid                     NOT NULL,
  "user_id"               uuid                     NOT NULL,
  "source_application_id" uuid,
  "role"                  text                     NOT NULL DEFAULT 'contributor'::text,
  "status"                text                     NOT NULL DEFAULT 'active'::text,
  "joined_at"             timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "collaboration_members_collaboration_id_user_id_key" UNIQUE (collaboration_id, user_id),
  CONSTRAINT "collaboration_members_id_collaboration_unique" UNIQUE (id, collaboration_id),
  CONSTRAINT "collaboration_members_pkey" PRIMARY KEY (id),
  CONSTRAINT "collaboration_members_role_check" CHECK ((role = ANY (ARRAY['lead'::text, 'contributor'::text]))),
  CONSTRAINT "collaboration_members_status_check" CHECK ((status = ANY (ARRAY['invited'::text, 'active'::text, 'completed'::text, 'removed'::text])))
);

ALTER TABLE "public"."collaboration_members"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."collaboration_review_assignments" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id" uuid                     NOT NULL,
  "reviewer_id"      uuid                     NOT NULL,
  "recipient_id"     uuid                     NOT NULL,
  "is_required"      boolean                  NOT NULL DEFAULT true,
  "status"           text                     NOT NULL DEFAULT 'active'::text,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "collaboration_review_assignments_pkey" PRIMARY KEY (id),
  CONSTRAINT "collaboration_review_assignments_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'withdrawn'::text]))),
  CONSTRAINT "review_assignment_id_collaboration_unique" UNIQUE (id, collaboration_id),
  CONSTRAINT "review_assignment_not_self" CHECK ((reviewer_id <> recipient_id)),
  CONSTRAINT "review_assignment_unique" UNIQUE (collaboration_id, reviewer_id, recipient_id)
);

ALTER TABLE "public"."collaboration_review_assignments"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."collaboration_review_assignments" FROM "anon", "authenticated";

CREATE TABLE "public"."collaborations" (
  "id"                         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "project_id"                 uuid                     NOT NULL,
  "business_id"                uuid                     NOT NULL,
  "status"                     text                     NOT NULL DEFAULT 'active'::text,
  "started_at"                 timestamp with time zone NOT NULL DEFAULT now(),
  "completed_at"               timestamp with time zone,
  "created_at"                 timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"                 timestamp with time zone NOT NULL DEFAULT now(),
  "closure_reason"             text,
  "review_policy"              text                     NOT NULL DEFAULT 'pair'::text,
  "review_window_days"         integer                  NOT NULL DEFAULT 14,
  "review_deadline"            timestamp with time zone,
  "early_release_requested_at" timestamp with time zone,
  "early_release_requested_by" uuid,
  "early_release_approved_at"  timestamp with time zone,
  "publication_paused_at"      timestamp with time zone,
  "publication_pause_reason"   text,
  "closed_at"                  timestamp with time zone,
  CONSTRAINT "collaborations_closure_reason_check"
    CHECK
    (((closure_reason IS NULL) OR (closure_reason = ANY (ARRAY['completed'::text, 'mutual_termination'::text, 'unilateral_termination'::text, 'safety_termination'::text,
    'administrative_termination'::text])))),
  CONSTRAINT "collaborations_early_release_consistency_check"
    CHECK ((((early_release_requested_at IS NULL) AND (early_release_requested_by IS NULL)) OR ((early_release_requested_at IS NOT NULL) AND (early_release_requested_by IS
    NOT NULL)))),
  CONSTRAINT "collaborations_id_project_id_key" UNIQUE (id, project_id),
  CONSTRAINT "collaborations_pkey" PRIMARY KEY (id),
  CONSTRAINT "collaborations_review_policy_check" CHECK ((review_policy = ANY (ARRAY['pair'::text, 'group'::text]))),
  CONSTRAINT "collaborations_review_window_check" CHECK (((review_window_days >= 1) AND (review_window_days <= 30))),
  CONSTRAINT "collaborations_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text, 'disputed'::text])))
);

ALTER TABLE "public"."collaborations"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."connection_test" (
  "id"      bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "message" text   NOT NULL,
  CONSTRAINT "connection_test_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."connection_test"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."contribution_challenges" (
  "id"                   uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "contribution_id"      uuid                     NOT NULL,
  "challenged_by"        uuid                     NOT NULL,
  "reason"               text                     NOT NULL,
  "requested_correction" text,
  "status"               text                     NOT NULL DEFAULT 'open'::text,
  "resolution_notes"     text,
  "resolved_by"          uuid,
  "created_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "resolved_at"          timestamp with time zone,
  CONSTRAINT "contribution_challenges_pkey" PRIMARY KEY (id),
  CONSTRAINT "contribution_challenges_status_check" CHECK ((status = ANY (ARRAY['open'::text, 'under_review'::text, 'resolved'::text, 'dismissed'::text])))
);

ALTER TABLE "public"."contribution_challenges"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."contribution_records" (
  "id"                      uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id"        uuid                     NOT NULL,
  "collaboration_member_id" uuid                     NOT NULL,
  "responsibility_id"       uuid,
  "deliverable_id"          uuid,
  "submission_id"           uuid,
  "title"                   text                     NOT NULL,
  "description"             text                     NOT NULL,
  "contribution_type"       text                     NOT NULL,
  "evidence"                jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "status"                  text                     NOT NULL DEFAULT 'submitted'::text,
  "submitted_at"            timestamp with time zone NOT NULL DEFAULT now(),
  "verified_at"             timestamp with time zone,
  "created_at"              timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"              timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "contribution_records_contribution_type_check"
    CHECK ((contribution_type = ANY (ARRAY['design'::text, 'development'::text, 'research'::text, 'writing'::text, 'marketing'::text, 'management'::text, 'other'::text]))),
  CONSTRAINT "contribution_records_evidence_check" CHECK ((jsonb_typeof(evidence) = 'array'::text)),
  CONSTRAINT "contribution_records_pkey" PRIMARY KEY (id),
  CONSTRAINT "contribution_records_status_check" CHECK ((status = ANY (ARRAY['submitted'::text, 'under_review'::text, 'verified'::text, 'challenged'::text])))
);

ALTER TABLE "public"."contribution_records"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."contribution_verifications" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "contribution_id" uuid                     NOT NULL,
  "verified_by"     uuid                     NOT NULL,
  "decision"        text                     NOT NULL,
  "notes"           text,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "contribution_verifications_decision_check" CHECK ((decision = ANY (ARRAY['verified'::text, 'needs_clarification'::text, 'disputed'::text]))),
  CONSTRAINT "contribution_verifications_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."contribution_verifications"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."deliverables" (
  "id"                  uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id"    uuid                     NOT NULL,
  "milestone_id"        uuid,
  "responsibility_id"   uuid,
  "title"               text                     NOT NULL,
  "description"         text,
  "acceptance_criteria" jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "due_date"            timestamp with time zone,
  "status"              text                     NOT NULL DEFAULT 'pending'::text,
  "created_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"          timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "deliverables_acceptance_criteria_check" CHECK ((jsonb_typeof(acceptance_criteria) = 'array'::text)),
  CONSTRAINT "deliverables_id_collaboration_unique" UNIQUE (id, collaboration_id),
  CONSTRAINT "deliverables_pkey" PRIMARY KEY (id),
  CONSTRAINT "deliverables_status_check"
    CHECK ((status = ANY (ARRAY['pending'::text, 'in_progress'::text, 'submitted'::text, 'revision_requested'::text, 'approved'::text, 'rejected'::text])))
);

ALTER TABLE "public"."deliverables"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."milestones" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id" uuid                     NOT NULL,
  "title"            text                     NOT NULL,
  "description"      text,
  "status"           text                     NOT NULL DEFAULT 'upcoming'::text,
  "due_date"         timestamp with time zone,
  "completed_at"     timestamp with time zone,
  "sort_order"       integer                  NOT NULL DEFAULT 0,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "milestones_id_collaboration_unique" UNIQUE (id, collaboration_id),
  CONSTRAINT "milestones_pkey" PRIMARY KEY (id),
  CONSTRAINT "milestones_status_check" CHECK ((status = ANY (ARRAY['upcoming'::text, 'in_progress'::text, 'completed'::text, 'delayed'::text, 'cancelled'::text])))
);

ALTER TABLE "public"."milestones"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."profiles" (
  "id"           uuid                     NOT NULL,
  "display_name" text,
  "username"     text,
  "avatar_url"   text,
  "bio"          text,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id),
  CONSTRAINT "profiles_username_key" UNIQUE (username)
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."projects" (
  "id"                   uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "business_id"          uuid                     NOT NULL,
  "created_by"           uuid                     NOT NULL,
  "title"                text                     NOT NULL,
  "slug"                 text                     NOT NULL,
  "description"          text                     NOT NULL,
  "objectives"           text,
  "category"             text,
  "opportunity_type"     text                     NOT NULL,
  "compensation_type"    text                     NOT NULL,
  "compensation_details" text,
  "skills"               text[]                   NOT NULL DEFAULT '{}'::text[],
  "difficulty"           text,
  "estimated_hours"      numeric(7,2),
  "max_contributors"     integer                  NOT NULL DEFAULT 1,
  "deliverables"         jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "acceptance_criteria"  jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "application_deadline" timestamp with time zone,
  "start_date"           timestamp with time zone,
  "due_date"             timestamp with time zone,
  "status"               text                     NOT NULL DEFAULT 'draft'::text,
  "featured"             boolean                  NOT NULL DEFAULT false,
  "created_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"           timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "projects_acceptance_criteria_check" CHECK ((jsonb_typeof(acceptance_criteria) = 'array'::text)),
  CONSTRAINT "projects_business_id_slug_key" UNIQUE (business_id, slug),
  CONSTRAINT "projects_check1" CHECK (((due_date IS NULL) OR (start_date IS NULL) OR (due_date >= start_date))),
  CONSTRAINT "projects_check2" CHECK (((application_deadline IS NULL) OR (start_date IS NULL) OR (application_deadline <= start_date))),
  CONSTRAINT "projects_check" CHECK (((opportunity_type <> 'individual'::text) OR (max_contributors = 1))),
  CONSTRAINT "projects_compensation_type_check" CHECK ((compensation_type = ANY (ARRAY['experience'::text, 'paid'::text, 'hybrid'::text]))),
  CONSTRAINT "projects_deliverables_check" CHECK ((jsonb_typeof(deliverables) = 'array'::text)),
  CONSTRAINT "projects_difficulty_check" CHECK ((difficulty = ANY (ARRAY['beginner'::text, 'intermediate'::text, 'advanced'::text]))),
  CONSTRAINT "projects_estimated_hours_check" CHECK (((estimated_hours IS NULL) OR (estimated_hours > (0)::numeric))),
  CONSTRAINT "projects_id_business_id_unique" UNIQUE (id, business_id),
  CONSTRAINT "projects_max_contributors_check" CHECK ((max_contributors > 0)),
  CONSTRAINT "projects_opportunity_type_check" CHECK ((opportunity_type = ANY (ARRAY['individual'::text, 'team'::text]))),
  CONSTRAINT "projects_pkey" PRIMARY KEY (id),
  CONSTRAINT "projects_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'paused'::text, 'closed'::text, 'archived'::text])))
);

ALTER TABLE "public"."projects"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."responsibilities" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "collaboration_id" uuid                     NOT NULL,
  "assignee_id"      uuid                     NOT NULL,
  "title"            text                     NOT NULL,
  "description"      text,
  "status"           text                     NOT NULL DEFAULT 'assigned'::text,
  "estimated_hours"  numeric(7,2),
  "due_date"         timestamp with time zone,
  "assigned_by"      uuid                     NOT NULL,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "responsibilities_estimated_hours_check" CHECK (((estimated_hours IS NULL) OR (estimated_hours > (0)::numeric))),
  CONSTRAINT "responsibilities_id_collaboration_unique" UNIQUE (id, collaboration_id),
  CONSTRAINT "responsibilities_pkey" PRIMARY KEY (id),
  CONSTRAINT "responsibilities_status_check" CHECK ((status = ANY (ARRAY['assigned'::text, 'in_progress'::text, 'submitted'::text, 'approved'::text, 'cancelled'::text])))
);

ALTER TABLE "public"."responsibilities"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."revision_requests" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "submission_id" uuid                     NOT NULL,
  "review_id"     uuid                     NOT NULL,
  "requested_by"  uuid                     NOT NULL,
  "instructions"  text                     NOT NULL,
  "status"        text                     NOT NULL DEFAULT 'open'::text,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "addressed_at"  timestamp with time zone,
  CONSTRAINT "revision_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "revision_requests_status_check" CHECK ((status = ANY (ARRAY['open'::text, 'addressed'::text, 'cancelled'::text])))
);

ALTER TABLE "public"."revision_requests"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."submission_reviews" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "submission_id" uuid                     NOT NULL,
  "reviewer_id"   uuid                     NOT NULL,
  "decision"      text                     NOT NULL,
  "feedback"      text,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "submission_reviews_decision_check" CHECK ((decision = ANY (ARRAY['approved'::text, 'revision_requested'::text, 'rejected'::text]))),
  CONSTRAINT "submission_reviews_id_submission_unique" UNIQUE (id, submission_id),
  CONSTRAINT "submission_reviews_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."submission_reviews"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."submissions" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "deliverable_id"   uuid                     NOT NULL,
  "submitted_by"     uuid                     NOT NULL,
  "version"          integer                  NOT NULL DEFAULT 1,
  "submission_text"  text,
  "file_urls"        text[]                   NOT NULL DEFAULT '{}'::text[],
  "external_url"     text,
  "status"           text                     NOT NULL DEFAULT 'submitted'::text,
  "submitted_at"     timestamp with time zone NOT NULL DEFAULT now(),
  "collaboration_id" uuid                     NOT NULL,
  CONSTRAINT "submissions_deliverable_id_version_key" UNIQUE (deliverable_id, VERSION),
  CONSTRAINT "submissions_id_collaboration_submitter_unique" UNIQUE (id, collaboration_id, submitted_by),
  CONSTRAINT "submissions_pkey" PRIMARY KEY (id),
  CONSTRAINT "submissions_status_check" CHECK ((status = ANY (ARRAY['submitted'::text, 'under_review'::text, 'revision_requested'::text, 'approved'::text, 'rejected'::text]))),
  CONSTRAINT "submissions_version_check" CHECK ((version > 0))
);

ALTER TABLE "public"."submissions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SEQUENCE "public"."connection_test_id_seq" FROM "anon";

REVOKE ALL ON SEQUENCE "public"."connection_test_id_seq" FROM "authenticated";

REVOKE ALL ON SEQUENCE "public"."connection_test_id_seq" FROM "service_role";

CREATE OR REPLACE FUNCTION public.publish_collaboration_feedback (
  p_collaboration_id uuid
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
declare
  v_policy text;
  v_status text;
  v_deadline timestamptz;
  v_paused_at timestamptz;
  v_deadline_reached boolean;
  v_required_count integer;
  v_published_count integer := 0;
begin

  -- Serialize publication decisions for this collaboration.
  perform pg_advisory_xact_lock(
    hashtextextended(p_collaboration_id::text, 0)
  );

  select
    c.review_policy,
    c.status,
    c.review_deadline,
    c.publication_paused_at
  into
    v_policy,
    v_status,
    v_deadline,
    v_paused_at
  from public.collaborations c
  where c.id = p_collaboration_id;

  if not found then
    return 0;
  end if;

  -- Only closed collaborations can publish feedback.
  if v_status not in ('completed', 'cancelled') then
    return 0;
  end if;

  -- A moderation hold always takes precedence.
  if v_paused_at is not null then
    return 0;
  end if;

  v_deadline_reached :=
    v_deadline is not null and now() >= v_deadline;

  if v_policy = 'pair' then

    update public.collaboration_feedback f
    set
      status = 'published',
      published_at = now()
    where f.collaboration_id = p_collaboration_id
      and f.status = 'pending'
      and f.published_at is null

      -- Every pair must have both assignment directions.
      and exists (
        select 1
        from public.collaboration_review_assignments a
        join public.collaboration_review_assignments reverse_a
          on reverse_a.collaboration_id = a.collaboration_id
          and reverse_a.reviewer_id = a.recipient_id
          and reverse_a.recipient_id = a.reviewer_id
          and reverse_a.status = 'active'
        where a.id = f.assignment_id
          and a.collaboration_id = p_collaboration_id
          and a.status = 'active'
      )

      -- Publish immediately when reciprocal feedback exists,
      -- or publish eligible feedback after the deadline.
      and (
        v_deadline_reached
        or exists (
          select 1
          from public.collaboration_feedback opposite
          join public.collaboration_review_assignments a
            on a.id = f.assignment_id
          join public.collaboration_review_assignments reverse_a
            on reverse_a.collaboration_id = a.collaboration_id
            and reverse_a.reviewer_id = a.recipient_id
            and reverse_a.recipient_id = a.reviewer_id
            and reverse_a.status = 'active'
          where opposite.assignment_id = reverse_a.id
            and opposite.collaboration_id = p_collaboration_id
            and opposite.status = 'pending'
        )
      )

      -- Do not release a pair if its counterpart is under moderation.
      and not exists (
        select 1
        from public.collaboration_review_assignments a
        join public.collaboration_review_assignments reverse_a
          on reverse_a.collaboration_id = a.collaboration_id
          and reverse_a.reviewer_id = a.recipient_id
          and reverse_a.recipient_id = a.reviewer_id
          and reverse_a.status = 'active'
        join public.collaboration_feedback opposite
          on opposite.assignment_id = reverse_a.id
        where a.id = f.assignment_id
          and opposite.status in ('hidden', 'under_review')
      );

    get diagnostics v_published_count = row_count;

  elsif v_policy = 'group' then

    select count(*)
    into v_required_count
    from public.collaboration_review_assignments a
    where a.collaboration_id = p_collaboration_id
      and a.status = 'active'
      and a.is_required = true;

    -- An empty group must never publish vacuously.
    if v_required_count = 0 then
      return 0;
    end if;

    -- Group publication requires every required assignment
    -- to have a feedback submission, unless the deadline passed.
    if v_deadline_reached
       or not exists (
         select 1
         from public.collaboration_review_assignments a
         where a.collaboration_id = p_collaboration_id
           and a.status = 'active'
           and a.is_required = true
           and not exists (
             select 1
             from public.collaboration_feedback f
             where f.assignment_id = a.id
           )
       )
    then

      -- Hold the whole group if any review is under moderation.
      if exists (
        select 1
        from public.collaboration_feedback f
        where f.collaboration_id = p_collaboration_id
          and f.status in ('hidden', 'under_review')
      ) then
        return 0;
      end if;

      update public.collaboration_feedback f
      set
        status = 'published',
        published_at = now()
      where f.collaboration_id = p_collaboration_id
        and f.status = 'pending'
        and f.published_at is null
        and exists (
          select 1
          from public.collaboration_review_assignments a
          where a.id = f.assignment_id
            and a.collaboration_id = p_collaboration_id
            and a.status = 'active'
        );

      get diagnostics v_published_count = row_count;
    end if;

  end if;

  return v_published_count;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."publish_collaboration_feedback"(uuid) FROM PUBLIC, "anon", "authenticated", "service_role";

CREATE OR REPLACE FUNCTION public.publish_expired_collaboration_feedback()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
declare
  v_collaboration record;
  v_total_published integer := 0;
begin

  for v_collaboration in
    select c.id
    from public.collaborations c
    where c.status in ('completed', 'cancelled')
      and c.review_deadline is not null
      and c.review_deadline <= now()
      and c.publication_paused_at is null
  loop

    v_total_published :=
      v_total_published
      + public.publish_collaboration_feedback(
          v_collaboration.id
        );

  end loop;

  return v_total_published;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."publish_expired_collaboration_feedback"() FROM PUBLIC, "anon", "authenticated", "service_role";

CREATE OR REPLACE FUNCTION public.publish_mutual_collaboration_feedback()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
begin
  perform public.publish_collaboration_feedback(
    new.collaboration_id
  );

  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."publish_mutual_collaboration_feedback"() FROM PUBLIC, "anon", "authenticated", "service_role";

CREATE OR REPLACE FUNCTION public.set_collaboration_completed_at()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
begin
  if new.status = 'completed'
     and old.status is distinct from 'completed' then
    new.completed_at := now();
  end if;

  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."set_collaboration_completed_at"() FROM "anon", "authenticated", "service_role";

CREATE OR REPLACE FUNCTION public.set_collaboration_review_deadline()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
begin
  if new.status = 'completed' then

    if new.closure_reason is null then
      new.closure_reason := 'completed';
    elsif new.closure_reason <> 'completed' then
      raise exception
        'Completed collaborations must use the completed closure reason.';
    end if;

  elsif new.status = 'cancelled' then

    if new.closure_reason not in (
      'mutual_termination',
      'unilateral_termination',
      'safety_termination',
      'administrative_termination'
    ) then
      raise exception
        'Cancelled collaborations require a valid termination reason.';
    end if;

  else
    return new;
  end if;

  if tg_op = 'INSERT'
     or old.status not in ('completed', 'cancelled')
     or new.closed_at is null then

    new.closed_at := now();

  end if;

  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, new.closed_at);
  end if;

  new.review_deadline :=
    new.closed_at + make_interval(days => new.review_window_days);

  if new.closure_reason = 'safety_termination' then
    new.publication_paused_at :=
      coalesce(new.publication_paused_at, now());

    new.publication_pause_reason :=
      coalesce(
        new.publication_pause_reason,
        'Safety-related termination requires moderation review.'
      );
  end if;

  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."set_collaboration_review_deadline"() FROM "anon", "authenticated", "service_role";

CREATE OR REPLACE FUNCTION public.validate_collaboration_feedback_participants()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
declare
  v_status text;
  v_closed_at timestamptz;
  v_review_deadline timestamptz;
begin
  if new.reviewer_id = new.recipient_id then
    raise exception 'Users cannot review themselves.';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is null or new.reviewer_id <> auth.uid() then
      raise exception 'You can only submit feedback as yourself.';
    end if;

    if new.status <> 'pending' or new.published_at is not null then
      raise exception 'New feedback must begin as pending.';
    end if;

    new.created_at := now();
  end if;

  select
    c.status,
    c.closed_at,
    c.review_deadline
  into
    v_status,
    v_closed_at,
    v_review_deadline
  from public.collaborations c
  where c.id = new.collaboration_id;

  if not found then
    raise exception 'Collaboration does not exist.';
  end if;

  if v_status not in ('completed', 'cancelled')
     or v_closed_at is null
     or v_review_deadline is null then
    raise exception 'Feedback is only available after collaboration closure.';
  end if;

  if tg_op = 'INSERT' and now() > v_review_deadline then
    raise exception 'The feedback submission window has closed.';
  end if;

  if new.assignment_id is null or not exists (
    select 1
    from public.collaboration_review_assignments a
    where a.id = new.assignment_id
      and a.collaboration_id = new.collaboration_id
      and a.reviewer_id = new.reviewer_id
      and a.recipient_id = new.recipient_id
      and a.status = 'active'
  ) then
    raise exception 'Feedback must match an active review assignment.';
  end if;

  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."validate_collaboration_feedback_participants"() FROM PUBLIC, "anon", "authenticated", "service_role";

CREATE OR REPLACE FUNCTION public.validate_review_assignment()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog', 'public'
  AS $function$
declare
  v_business_id uuid;
  v_business_creator uuid;
  v_reviewer_is_business boolean;
  v_recipient_is_business boolean;
  v_reviewer_is_talent boolean;
  v_recipient_is_talent boolean;
begin
  select c.business_id, b.created_by
  into v_business_id, v_business_creator
  from public.collaborations c
  join public.businesses b
    on b.id = c.business_id
  where c.id = new.collaboration_id;

  if not found then
    raise exception 'Collaboration does not exist.';
  end if;

  select
    (
      new.reviewer_id = v_business_creator
      or exists (
        select 1
        from public.business_members bm
        where bm.business_id = v_business_id
          and bm.user_id = new.reviewer_id
          and bm.role in (
            'owner', 'admin', 'project_manager', 'reviewer'
          )
      )
    ),
    (
      new.recipient_id = v_business_creator
      or exists (
        select 1
        from public.business_members bm
        where bm.business_id = v_business_id
          and bm.user_id = new.recipient_id
          and bm.role in (
            'owner', 'admin', 'project_manager', 'reviewer'
          )
      )
    ),
    exists (
      select 1
      from public.collaboration_members cm
      where cm.collaboration_id = new.collaboration_id
        and cm.user_id = new.reviewer_id
        and cm.status in ('active', 'completed')
    ),
    exists (
      select 1
      from public.collaboration_members cm
      where cm.collaboration_id = new.collaboration_id
        and cm.user_id = new.recipient_id
        and cm.status in ('active', 'completed')
    )
  into
    v_reviewer_is_business,
    v_recipient_is_business,
    v_reviewer_is_talent,
    v_recipient_is_talent;

  if not (
    (v_reviewer_is_business and v_recipient_is_talent)
    or
    (v_reviewer_is_talent and v_recipient_is_business)
  ) then
    raise exception
      'Review assignments must connect an authorized business representative and a collaboration participant.';
  end if;

  return new;
end;
$function$;

REVOKE ALL ON FUNCTION "public"."validate_review_assignment"() FROM PUBLIC, "anon", "authenticated", "service_role";

ALTER TABLE "public"."business_members"
  ADD CONSTRAINT "business_members_business_id_fkey" FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE CASCADE;

ALTER TABLE "public"."collaboration_members"
  ADD CONSTRAINT "collaboration_members_source_application_id_fkey" FOREIGN KEY (source_application_id) REFERENCES public.applications(id) ON DELETE SET NULL;

ALTER TABLE "public"."collaboration_feedback"
  ADD CONSTRAINT "collaboration_feedback_assignment_fkey" FOREIGN KEY (assignment_id) REFERENCES public.collaboration_review_assignments(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaborations"
  ADD CONSTRAINT "collaborations_business_id_fkey" FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_feedback"
  ADD CONSTRAINT "collaboration_feedback_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_members"
  ADD CONSTRAINT "collaboration_members_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE CASCADE;

ALTER TABLE "public"."collaboration_review_assignments"
  ADD CONSTRAINT "collaboration_review_assignments_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_collaboration_member_id_fkey" FOREIGN KEY (collaboration_member_id) REFERENCES public.collaboration_members(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_member_collaboration_fkey" FOREIGN KEY (collaboration_member_id, collaboration_id)
    REFERENCES public.collaboration_members(id, collaboration_id);

ALTER TABLE "public"."contribution_challenges"
  ADD CONSTRAINT "contribution_challenges_contribution_id_fkey" FOREIGN KEY (contribution_id) REFERENCES public.contribution_records(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_verifications"
  ADD CONSTRAINT "contribution_verifications_contribution_id_fkey" FOREIGN KEY (contribution_id) REFERENCES public.contribution_records(id) ON DELETE RESTRICT;

ALTER TABLE "public"."deliverables"
  ADD CONSTRAINT "deliverables_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE CASCADE;

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_deliverable_collaboration_fkey" FOREIGN KEY (deliverable_id, collaboration_id) REFERENCES public.deliverables(id, collaboration_id);

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_deliverable_id_fkey" FOREIGN KEY (deliverable_id) REFERENCES public.deliverables(id) ON DELETE SET NULL;

ALTER TABLE "public"."milestones"
  ADD CONSTRAINT "milestones_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE CASCADE;

ALTER TABLE "public"."deliverables"
  ADD CONSTRAINT "deliverables_milestone_collaboration_fkey" FOREIGN KEY (milestone_id, collaboration_id) REFERENCES public.milestones(id, collaboration_id);

ALTER TABLE "public"."deliverables"
  ADD CONSTRAINT "deliverables_milestone_id_fkey" FOREIGN KEY (milestone_id) REFERENCES public.milestones(id) ON DELETE SET NULL;

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."applications"
  ADD CONSTRAINT "applications_applicant_id_fkey" FOREIGN KEY (applicant_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."applications"
  ADD CONSTRAINT "applications_reviewed_by_fkey" FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."business_members"
  ADD CONSTRAINT "business_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."businesses"
  ADD CONSTRAINT "businesses_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_feedback"
  ADD CONSTRAINT "collaboration_feedback_recipient_id_fkey" FOREIGN KEY (recipient_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_feedback"
  ADD CONSTRAINT "collaboration_feedback_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_members"
  ADD CONSTRAINT "collaboration_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_review_assignments"
  ADD CONSTRAINT "collaboration_review_assignments_recipient_id_fkey" FOREIGN KEY (recipient_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaboration_review_assignments"
  ADD CONSTRAINT "collaboration_review_assignments_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaborations"
  ADD CONSTRAINT "collaborations_early_release_requested_by_fkey" FOREIGN KEY (early_release_requested_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_challenges"
  ADD CONSTRAINT "contribution_challenges_challenged_by_fkey" FOREIGN KEY (challenged_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_challenges"
  ADD CONSTRAINT "contribution_challenges_resolved_by_fkey" FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."contribution_verifications"
  ADD CONSTRAINT "contribution_verifications_verified_by_fkey" FOREIGN KEY (verified_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."projects"
  ADD CONSTRAINT "projects_business_id_fkey" FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE RESTRICT;

ALTER TABLE "public"."projects"
  ADD CONSTRAINT "projects_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."collaborations"
  ADD CONSTRAINT "collaborations_project_business_fkey" FOREIGN KEY (project_id, business_id) REFERENCES public.projects(id, business_id);

ALTER TABLE "public"."applications"
  ADD CONSTRAINT "applications_project_id_fkey" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE "public"."collaborations"
  ADD CONSTRAINT "collaborations_project_id_fkey" FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE RESTRICT;

ALTER TABLE "public"."responsibilities"
  ADD CONSTRAINT "responsibilities_assigned_by_fkey" FOREIGN KEY (assigned_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."responsibilities"
  ADD CONSTRAINT "responsibilities_assignee_collaboration_fkey" FOREIGN KEY (assignee_id, collaboration_id) REFERENCES public.collaboration_members(id, collaboration_id);

ALTER TABLE "public"."responsibilities"
  ADD CONSTRAINT "responsibilities_assignee_id_fkey" FOREIGN KEY (assignee_id) REFERENCES public.collaboration_members(id) ON DELETE RESTRICT;

ALTER TABLE "public"."responsibilities"
  ADD CONSTRAINT "responsibilities_collaboration_id_fkey" FOREIGN KEY (collaboration_id) REFERENCES public.collaborations(id) ON DELETE CASCADE;

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_responsibility_collaboration_fkey" FOREIGN KEY (responsibility_id, collaboration_id) REFERENCES public.responsibilities(id, collaboration_id);

ALTER TABLE "public"."deliverables"
  ADD CONSTRAINT "deliverables_responsibility_collaboration_fkey" FOREIGN KEY (responsibility_id, collaboration_id) REFERENCES public.responsibilities(id, collaboration_id);

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_responsibility_id_fkey" FOREIGN KEY (responsibility_id) REFERENCES public.responsibilities(id) ON DELETE SET NULL;

ALTER TABLE "public"."deliverables"
  ADD CONSTRAINT "deliverables_responsibility_id_fkey" FOREIGN KEY (responsibility_id) REFERENCES public.responsibilities(id) ON DELETE SET NULL;

ALTER TABLE "public"."revision_requests"
  ADD CONSTRAINT "revision_requests_requested_by_fkey" FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."revision_requests"
  ADD CONSTRAINT "revision_requests_review_submission_fkey" FOREIGN KEY (review_id, submission_id) REFERENCES public.submission_reviews(id, submission_id);

ALTER TABLE "public"."revision_requests"
  ADD CONSTRAINT "revision_requests_review_id_fkey" FOREIGN KEY (review_id) REFERENCES public.submission_reviews(id) ON DELETE RESTRICT;

ALTER TABLE "public"."submission_reviews"
  ADD CONSTRAINT "submission_reviews_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES public.profiles(id) ON DELETE RESTRICT;

ALTER TABLE "public"."submissions"
  ADD CONSTRAINT "submissions_deliverable_collaboration_fkey" FOREIGN KEY (deliverable_id, collaboration_id) REFERENCES public.deliverables(id, collaboration_id);

ALTER TABLE "public"."submissions"
  ADD CONSTRAINT "submissions_deliverable_id_fkey" FOREIGN KEY (deliverable_id) REFERENCES public.deliverables(id) ON DELETE RESTRICT;

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_submission_attribution_fkey" FOREIGN KEY (submission_id, collaboration_id, collaboration_member_id)
    REFERENCES public.submissions(id, collaboration_id, submitted_by);

ALTER TABLE "public"."submissions"
  ADD CONSTRAINT "submissions_member_collaboration_fkey" FOREIGN KEY (submitted_by, collaboration_id) REFERENCES public.collaboration_members(id, collaboration_id);

ALTER TABLE "public"."contribution_records"
  ADD CONSTRAINT "contribution_records_submission_id_fkey" FOREIGN KEY (submission_id) REFERENCES public.submissions(id) ON DELETE SET NULL;

ALTER TABLE "public"."revision_requests"
  ADD CONSTRAINT "revision_requests_submission_id_fkey" FOREIGN KEY (submission_id) REFERENCES public.submissions(id) ON DELETE RESTRICT;

ALTER TABLE "public"."submission_reviews"
  ADD CONSTRAINT "submission_reviews_submission_id_fkey" FOREIGN KEY (submission_id) REFERENCES public.submissions(id) ON DELETE RESTRICT;

ALTER TABLE "public"."submissions"
  ADD CONSTRAINT "submissions_submitted_by_fkey" FOREIGN KEY (submitted_by) REFERENCES public.collaboration_members(id) ON DELETE RESTRICT;

CREATE INDEX applications_applicant_id_idx ON public.applications USING btree (applicant_id);

CREATE INDEX applications_project_id_idx ON public.applications USING btree (project_id);

CREATE INDEX applications_status_idx ON public.applications USING btree (status);

CREATE INDEX business_members_business_id_idx ON public.business_members USING btree (business_id);

CREATE INDEX business_members_user_id_idx ON public.business_members USING btree (user_id);

CREATE INDEX collaboration_feedback_collaboration_idx ON public.collaboration_feedback USING btree (collaboration_id);

CREATE INDEX collaboration_feedback_recipient_idx ON public.collaboration_feedback USING btree (recipient_id);

CREATE INDEX collaboration_members_collaboration_id_idx ON public.collaboration_members USING btree (collaboration_id);

CREATE INDEX collaboration_members_user_id_idx ON public.collaboration_members USING btree (user_id);

CREATE INDEX collaborations_business_id_idx ON public.collaborations USING btree (business_id);

CREATE INDEX collaborations_project_id_idx ON public.collaborations USING btree (project_id);

CREATE INDEX collaborations_status_idx ON public.collaborations USING btree (status);

CREATE INDEX contribution_challenges_contribution_idx ON public.contribution_challenges USING btree (contribution_id);

CREATE INDEX contribution_challenges_status_idx ON public.contribution_challenges USING btree (status);

CREATE INDEX contribution_records_collaboration_idx ON public.contribution_records USING btree (collaboration_id);

CREATE INDEX contribution_records_member_idx ON public.contribution_records USING btree (collaboration_member_id);

CREATE INDEX contribution_records_status_idx ON public.contribution_records USING btree (status);

CREATE INDEX contribution_verifications_contribution_idx ON public.contribution_verifications USING btree (contribution_id);

CREATE INDEX contribution_verifications_reviewer_idx ON public.contribution_verifications USING btree (verified_by);

CREATE INDEX deliverables_collaboration_id_idx ON public.deliverables USING btree (collaboration_id);

CREATE INDEX deliverables_milestone_id_idx ON public.deliverables USING btree (milestone_id);

CREATE INDEX idx_collaboration_feedback_assignment ON public.collaboration_feedback USING btree (assignment_id);

CREATE INDEX idx_review_assignments_recipient ON public.collaboration_review_assignments USING btree (collaboration_id, recipient_id);

CREATE INDEX idx_review_assignments_reviewer ON public.collaboration_review_assignments USING btree (collaboration_id, reviewer_id);

CREATE INDEX milestones_collaboration_id_idx ON public.milestones USING btree (collaboration_id);

CREATE INDEX projects_business_id_idx ON public.projects USING btree (business_id);

CREATE INDEX projects_created_at_idx ON public.projects USING btree (created_at DESC);

CREATE INDEX projects_skills_idx ON public.projects USING gin (skills);

CREATE INDEX projects_status_idx ON public.projects USING btree (status);

CREATE INDEX responsibilities_assignee_id_idx ON public.responsibilities USING btree (assignee_id);

CREATE INDEX responsibilities_collaboration_id_idx ON public.responsibilities USING btree (collaboration_id);

CREATE INDEX revision_requests_status_idx ON public.revision_requests USING btree (status);

CREATE INDEX revision_requests_submission_id_idx ON public.revision_requests USING btree (submission_id);

CREATE INDEX submission_reviews_reviewer_id_idx ON public.submission_reviews USING btree (reviewer_id);

CREATE INDEX submission_reviews_submission_id_idx ON public.submission_reviews USING btree (submission_id);

CREATE INDEX submissions_deliverable_id_idx ON public.submissions USING btree (deliverable_id);

CREATE INDEX submissions_submitted_by_idx ON public.submissions USING btree (submitted_by);

CREATE TRIGGER publish_mutual_feedback_after_insert
  AFTER INSERT ON public.collaboration_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.publish_mutual_collaboration_feedback();

CREATE TRIGGER validate_feedback_participants
  BEFORE INSERT OR UPDATE OF collaboration_id, reviewer_id, recipient_id, assignment_id ON public.collaboration_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_collaboration_feedback_participants();

CREATE TRIGGER validate_review_assignment_before_write
  BEFORE INSERT OR UPDATE OF collaboration_id, reviewer_id, recipient_id ON public.collaboration_review_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_review_assignment();

CREATE TRIGGER set_collaboration_completed_at
  BEFORE UPDATE OF status ON public.collaborations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_collaboration_completed_at();

CREATE TRIGGER set_collaboration_review_deadline
  BEFORE INSERT OR UPDATE OF status, closure_reason, review_window_days ON public.collaborations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_collaboration_review_deadline();

CREATE POLICY "Applicants can view their applications" ON "public"."applications"
  FOR SELECT
  TO "authenticated"
  USING ((applicant_id = auth.uid()));

CREATE POLICY "Applicants can withdraw applications" ON "public"."applications"
  FOR UPDATE
  TO "authenticated"
  USING (((applicant_id = auth.uid()) AND (status = ANY (ARRAY['pending'::text, 'reviewing'::text]))))
  WITH CHECK (((applicant_id = auth.uid()) AND (status = 'withdrawn'::text)));

CREATE POLICY "Business admins can review applications" ON "public"."applications"
  FOR UPDATE
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.projects p
     JOIN public.business_members bm ON ((bm.business_id = p.business_id)))
  WHERE ((p.id = applications.project_id) AND (bm.user_id = auth.uid()) AND (bm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'reviewer'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (public.projects p
     JOIN public.business_members bm ON ((bm.business_id = p.business_id)))
  WHERE ((p.id = applications.project_id) AND (bm.user_id = auth.uid()) AND (bm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text, 'reviewer'::text]))))));

CREATE POLICY "Business members can view project applications" ON "public"."applications"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.projects p
     JOIN public.business_members bm ON ((bm.business_id = p.business_id)))
  WHERE ((p.id = applications.project_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Users can submit their own applications" ON "public"."applications"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((applicant_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.projects p
  WHERE ((p.id = applications.project_id) AND (p.status = 'published'::text))))));

CREATE POLICY "Members can view their business memberships" ON "public"."business_members"
  FOR SELECT
  TO "authenticated"
  USING ((user_id = auth.uid()));

CREATE POLICY "Creators can update their businesses" ON "public"."businesses"
  FOR UPDATE
  TO "authenticated"
  USING ((created_by = auth.uid()))
  WITH CHECK ((created_by = auth.uid()));

CREATE POLICY "Creators can view their businesses" ON "public"."businesses"
  FOR SELECT
  TO "authenticated"
  USING ((created_by = auth.uid()));

CREATE POLICY "Users can create businesses" ON "public"."businesses"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((created_by = auth.uid()));

CREATE POLICY "Collaboration participants can view feedback" ON "public"."collaboration_feedback"
  FOR SELECT
  TO "authenticated"
  USING (((reviewer_id = auth.uid()) OR ((status = 'published'::text) AND (recipient_id = auth.uid())) OR ((status = 'published'::text) AND (EXISTS ( SELECT 1
   FROM (public.business_members bm
     JOIN public.collaborations c ON ((c.business_id = bm.business_id)))
  WHERE ((c.id = collaboration_feedback.collaboration_id) AND (bm.user_id = auth.uid())))))));

CREATE POLICY "Participants can submit their own feedback" ON "public"."collaboration_feedback"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((reviewer_id = auth.uid()) AND (status = 'pending'::text) AND (published_at IS NULL)));

CREATE POLICY "Business members can view collaboration members" ON "public"."collaboration_members"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.collaborations c
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((c.id = collaboration_members.collaboration_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Users can view their collaboration memberships" ON "public"."collaboration_members"
  FOR SELECT
  TO "authenticated"
  USING ((user_id = auth.uid()));

CREATE POLICY "Business members can view collaborations" ON "public"."collaborations"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.business_members bm
  WHERE ((bm.business_id = collaborations.business_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Allow public connection test reads" ON "public"."connection_test"
  FOR SELECT
  TO "anon"
  USING (true);

CREATE POLICY "Business members can view contribution challenges" ON "public"."contribution_challenges"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM ((public.contribution_records cr
     JOIN public.collaborations c ON ((c.id = cr.collaboration_id)))
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((cr.id = contribution_challenges.contribution_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Contributors can view their challenges" ON "public"."contribution_challenges"
  FOR SELECT
  TO "authenticated"
  USING ((challenged_by = auth.uid()));

CREATE POLICY "Business members can view contributions" ON "public"."contribution_records"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.collaborations c
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((c.id = contribution_records.collaboration_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Contributors can view their contributions" ON "public"."contribution_records"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.collaboration_members cm
  WHERE ((cm.id = contribution_records.collaboration_member_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Business members can view verification history" ON "public"."contribution_verifications"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM ((public.contribution_records cr
     JOIN public.collaborations c ON ((c.id = cr.collaboration_id)))
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((cr.id = contribution_verifications.contribution_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Contributors can view their verification history" ON "public"."contribution_verifications"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.contribution_records cr
     JOIN public.collaboration_members cm ON ((cm.id = cr.collaboration_member_id)))
  WHERE ((cr.id = contribution_verifications.contribution_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Business members can view deliverables" ON "public"."deliverables"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.collaborations c
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((c.id = deliverables.collaboration_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Collaboration members can view deliverables" ON "public"."deliverables"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.collaboration_members cm
  WHERE ((cm.collaboration_id = deliverables.collaboration_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Business members can view milestones" ON "public"."milestones"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.collaborations c
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((c.id = milestones.collaboration_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Collaboration members can view milestones" ON "public"."milestones"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.collaboration_members cm
  WHERE ((cm.collaboration_id = milestones.collaboration_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Users can create their own profile" ON "public"."profiles"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((auth.uid() = id));

CREATE POLICY "Users can update their own profile" ON "public"."profiles"
  FOR UPDATE
  TO "authenticated"
  USING ((auth.uid() = id))
  WITH CHECK ((auth.uid() = id));

CREATE POLICY "Users can view their own profile" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING ((auth.uid() = id));

CREATE POLICY "Business admins can create projects" ON "public"."projects"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((created_by = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.business_members bm
  WHERE ((bm.business_id = projects.business_id) AND (bm.user_id = auth.uid()) AND (bm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text])))))));

CREATE POLICY "Business admins can update projects" ON "public"."projects"
  FOR UPDATE
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.business_members bm
  WHERE ((bm.business_id = projects.business_id) AND (bm.user_id = auth.uid()) AND (bm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM public.business_members bm
  WHERE ((bm.business_id = projects.business_id) AND (bm.user_id = auth.uid()) AND (bm.role = ANY (ARRAY['owner'::text, 'admin'::text, 'project_manager'::text]))))));

CREATE POLICY "Business members can view their projects" ON "public"."projects"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.business_members bm
  WHERE ((bm.business_id = projects.business_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Business members can view responsibilities" ON "public"."responsibilities"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.collaborations c
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((c.id = responsibilities.collaboration_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Members can view their responsibilities" ON "public"."responsibilities"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.collaboration_members cm
  WHERE ((cm.id = responsibilities.assignee_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Business members can view revision requests" ON "public"."revision_requests"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (((public.submissions s
     JOIN public.deliverables d ON ((d.id = s.deliverable_id)))
     JOIN public.collaborations c ON ((c.id = d.collaboration_id)))
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((s.id = revision_requests.submission_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Contributors can view revision requests" ON "public"."revision_requests"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.submissions s
     JOIN public.collaboration_members cm ON ((cm.id = s.submitted_by)))
  WHERE ((s.id = revision_requests.submission_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Business members can view submission reviews" ON "public"."submission_reviews"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (((public.submissions s
     JOIN public.deliverables d ON ((d.id = s.deliverable_id)))
     JOIN public.collaborations c ON ((c.id = d.collaboration_id)))
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((s.id = submission_reviews.submission_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Contributors can view submission reviews" ON "public"."submission_reviews"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (public.submissions s
     JOIN public.collaboration_members cm ON ((cm.id = s.submitted_by)))
  WHERE ((s.id = submission_reviews.submission_id) AND (cm.user_id = auth.uid())))));

CREATE POLICY "Business members can view submissions" ON "public"."submissions"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM ((public.deliverables d
     JOIN public.collaborations c ON ((c.id = d.collaboration_id)))
     JOIN public.business_members bm ON ((bm.business_id = c.business_id)))
  WHERE ((d.id = submissions.deliverable_id) AND (bm.user_id = auth.uid())))));

CREATE POLICY "Contributors can view their submissions" ON "public"."submissions"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM public.collaboration_members cm
  WHERE ((cm.id = submissions.submitted_by) AND (cm.user_id = auth.uid())))));

COMMENT ON EXTENSION "pg_cron" IS 'Job scheduler for PostgreSQL';

REVOKE ALL ON FUNCTION "public"."publish_collaboration_feedback"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."publish_collaboration_feedback"(uuid) TO "postgres";

REVOKE ALL ON FUNCTION "public"."publish_expired_collaboration_feedback"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."publish_expired_collaboration_feedback"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."publish_mutual_collaboration_feedback"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."publish_mutual_collaboration_feedback"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_collaboration_completed_at"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."set_collaboration_completed_at"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_collaboration_completed_at"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_collaboration_review_deadline"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."set_collaboration_review_deadline"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."set_collaboration_review_deadline"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."validate_collaboration_feedback_participants"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."validate_collaboration_feedback_participants"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."validate_review_assignment"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."validate_review_assignment"() TO "postgres";

REVOKE ALL ON TABLE "public"."applications" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."applications" TO "anon";

REVOKE ALL ON TABLE "public"."applications" FROM "authenticated";

GRANT INSERT, MAINTAIN, SELECT, UPDATE ON TABLE "public"."applications" TO "authenticated";

REVOKE ALL ON TABLE "public"."applications" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."applications" TO "postgres";

REVOKE ALL ON TABLE "public"."applications" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."applications" TO "service_role";

REVOKE ALL ON TABLE "public"."business_members" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."business_members" TO "anon";

REVOKE ALL ON TABLE "public"."business_members" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."business_members" TO "authenticated";

REVOKE ALL ON TABLE "public"."business_members" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."business_members" TO "postgres";

REVOKE ALL ON TABLE "public"."business_members" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."business_members" TO "service_role";

REVOKE ALL ON TABLE "public"."businesses" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."businesses" TO "anon";

REVOKE ALL ON TABLE "public"."businesses" FROM "authenticated";

GRANT INSERT, MAINTAIN, SELECT, UPDATE ON TABLE "public"."businesses" TO "authenticated";

REVOKE ALL ON TABLE "public"."businesses" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."businesses" TO "postgres";

REVOKE ALL ON TABLE "public"."businesses" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."businesses" TO "service_role";

REVOKE ALL ON TABLE "public"."collaboration_feedback" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."collaboration_feedback" TO "anon";

REVOKE ALL ON TABLE "public"."collaboration_feedback" FROM "authenticated";

GRANT INSERT, MAINTAIN, SELECT ON TABLE "public"."collaboration_feedback" TO "authenticated";

REVOKE ALL ON TABLE "public"."collaboration_feedback" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."collaboration_feedback" TO "postgres";

REVOKE ALL ON TABLE "public"."collaboration_feedback" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."collaboration_feedback" TO "service_role";

REVOKE ALL ON TABLE "public"."collaboration_members" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."collaboration_members" TO "anon";

REVOKE ALL ON TABLE "public"."collaboration_members" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."collaboration_members" TO "authenticated";

REVOKE ALL ON TABLE "public"."collaboration_members" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."collaboration_members" TO "postgres";

REVOKE ALL ON TABLE "public"."collaboration_members" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."collaboration_members" TO "service_role";

REVOKE ALL ON TABLE "public"."collaboration_review_assignments" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."collaboration_review_assignments" TO "postgres";

REVOKE ALL ON TABLE "public"."collaboration_review_assignments" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."collaboration_review_assignments" TO "service_role";

REVOKE ALL ON TABLE "public"."collaborations" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."collaborations" TO "anon";

REVOKE ALL ON TABLE "public"."collaborations" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."collaborations" TO "authenticated";

REVOKE ALL ON TABLE "public"."collaborations" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."collaborations" TO "postgres";

REVOKE ALL ON TABLE "public"."collaborations" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."collaborations" TO "service_role";

REVOKE ALL ON TABLE "public"."connection_test" FROM "anon";

GRANT MAINTAIN, SELECT ON TABLE "public"."connection_test" TO "anon";

REVOKE ALL ON TABLE "public"."connection_test" FROM "authenticated";

GRANT MAINTAIN ON TABLE "public"."connection_test" TO "authenticated";

REVOKE ALL ON TABLE "public"."connection_test" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."connection_test" TO "postgres";

REVOKE ALL ON TABLE "public"."connection_test" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."connection_test" TO "service_role";

REVOKE ALL ON TABLE "public"."contribution_challenges" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."contribution_challenges" TO "anon";

REVOKE ALL ON TABLE "public"."contribution_challenges" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."contribution_challenges" TO "authenticated";

REVOKE ALL ON TABLE "public"."contribution_challenges" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."contribution_challenges" TO "postgres";

REVOKE ALL ON TABLE "public"."contribution_challenges" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."contribution_challenges" TO "service_role";

REVOKE ALL ON TABLE "public"."contribution_records" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."contribution_records" TO "anon";

REVOKE ALL ON TABLE "public"."contribution_records" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."contribution_records" TO "authenticated";

REVOKE ALL ON TABLE "public"."contribution_records" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."contribution_records" TO "postgres";

REVOKE ALL ON TABLE "public"."contribution_records" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."contribution_records" TO "service_role";

REVOKE ALL ON TABLE "public"."contribution_verifications" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."contribution_verifications" TO "anon";

REVOKE ALL ON TABLE "public"."contribution_verifications" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."contribution_verifications" TO "authenticated";

REVOKE ALL ON TABLE "public"."contribution_verifications" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."contribution_verifications" TO "postgres";

REVOKE ALL ON TABLE "public"."contribution_verifications" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."contribution_verifications" TO "service_role";

REVOKE ALL ON TABLE "public"."deliverables" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."deliverables" TO "anon";

REVOKE ALL ON TABLE "public"."deliverables" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."deliverables" TO "authenticated";

REVOKE ALL ON TABLE "public"."deliverables" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."deliverables" TO "postgres";

REVOKE ALL ON TABLE "public"."deliverables" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."deliverables" TO "service_role";

REVOKE ALL ON TABLE "public"."milestones" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."milestones" TO "anon";

REVOKE ALL ON TABLE "public"."milestones" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."milestones" TO "authenticated";

REVOKE ALL ON TABLE "public"."milestones" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."milestones" TO "postgres";

REVOKE ALL ON TABLE "public"."milestones" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."milestones" TO "service_role";

REVOKE ALL ON TABLE "public"."profiles" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."profiles" TO "anon";

REVOKE ALL ON TABLE "public"."profiles" FROM "authenticated";

GRANT INSERT, MAINTAIN, SELECT, UPDATE ON TABLE "public"."profiles" TO "authenticated";

REVOKE ALL ON TABLE "public"."profiles" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "postgres";

REVOKE ALL ON TABLE "public"."profiles" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."profiles" TO "service_role";

REVOKE ALL ON TABLE "public"."projects" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."projects" TO "anon";

REVOKE ALL ON TABLE "public"."projects" FROM "authenticated";

GRANT INSERT, MAINTAIN, SELECT, UPDATE ON TABLE "public"."projects" TO "authenticated";

REVOKE ALL ON TABLE "public"."projects" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."projects" TO "postgres";

REVOKE ALL ON TABLE "public"."projects" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."projects" TO "service_role";

REVOKE ALL ON TABLE "public"."responsibilities" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."responsibilities" TO "anon";

REVOKE ALL ON TABLE "public"."responsibilities" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."responsibilities" TO "authenticated";

REVOKE ALL ON TABLE "public"."responsibilities" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."responsibilities" TO "postgres";

REVOKE ALL ON TABLE "public"."responsibilities" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."responsibilities" TO "service_role";

REVOKE ALL ON TABLE "public"."revision_requests" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."revision_requests" TO "anon";

REVOKE ALL ON TABLE "public"."revision_requests" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."revision_requests" TO "authenticated";

REVOKE ALL ON TABLE "public"."revision_requests" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."revision_requests" TO "postgres";

REVOKE ALL ON TABLE "public"."revision_requests" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."revision_requests" TO "service_role";

REVOKE ALL ON TABLE "public"."submission_reviews" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."submission_reviews" TO "anon";

REVOKE ALL ON TABLE "public"."submission_reviews" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."submission_reviews" TO "authenticated";

REVOKE ALL ON TABLE "public"."submission_reviews" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."submission_reviews" TO "postgres";

REVOKE ALL ON TABLE "public"."submission_reviews" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."submission_reviews" TO "service_role";

REVOKE ALL ON TABLE "public"."submissions" FROM "anon";

GRANT MAINTAIN ON TABLE "public"."submissions" TO "anon";

REVOKE ALL ON TABLE "public"."submissions" FROM "authenticated";

GRANT MAINTAIN, SELECT ON TABLE "public"."submissions" TO "authenticated";

REVOKE ALL ON TABLE "public"."submissions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."submissions" TO "postgres";

REVOKE ALL ON TABLE "public"."submissions" FROM "service_role";

GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLE "public"."submissions" TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT MAINTAIN ON TABLES TO "anon";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT MAINTAIN ON TABLES TO "authenticated";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLES TO "service_role";

SELECT cron.schedule_in_database('dbl-feedback-expiration', '*/15 * * * *', '
    select public.publish_expired_collaboration_feedback();
  ', 'postgres', NULL, true);

