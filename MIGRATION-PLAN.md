# DBL Migration Plan

This plan evolves the current vanilla frontend without replacing its framework
or assuming a production backend. The Vite app includes a Supabase client and a
startup query against a `connection_test` table, but project, workspace, and
account data remains local sample content. There is no product API,
authentication/session service, or file storage. Confirm whether Supabase is
the intended production backend before building feature persistence on it.

## Recommended execution order

### P0 - Correctness and honest prototype behavior

**Status: implemented in the current stabilization pass.**

- Render a not-found state for unknown routes and project IDs.
- Keep each valid project detail page tied to its own sample project,
  including category, opportunity type, skills, participation, and position
  count.
- Sort newest projects by their `createdAt` values.
- Identify unavailable account, application, publishing, and deliverable
  actions without claiming a server-side operation succeeded.
- Keep business and talent registration choices distinct.

**Acceptance:** valid and invalid routes render the appropriate state; no
unavailable action claims to save, publish, submit, or authenticate.

### P1 - Frontend stabilization

**Status: implemented in the current stabilization pass; continue regression
testing as features change.**

- Make search, category, opportunity type, difficulty, position, and sort
  controls compose correctly and retain their in-memory state when navigating
  to and from project details.
- Give talent and business tabs independent content and accurate active-tab
  state.
- Validate required project-preview fields; show a local preview only.
- Make the project modal keyboard accessible, focus-managed, and inert outside
  while open.
- Remove the known narrow business-workspace overflow and test the specified
  routes at mobile, tablet, and desktop sizes.

**Acceptance:** controls and tabs remain functional after repeated navigation;
invalid forms are blocked; modal close, focus, and backdrop behavior work; no
horizontal page overflow occurs at 320, 390, 768, 1024, or desktop widths.

### P2 - Product and backend decisions, then authentication

**Dependencies:** approve the backend, database, hosting, and identity
approach; agree on user, business, team-member, and authorization requirements.

1. Define account lifecycle, password recovery, business verification, session
   expiration, and talent/business roles.
2. Define backend authorization rules and secure session/token handling.
3. Implement account and business persistence and replace the sample account
   view only after real endpoints exist.
4. Add protected routes as a user-experience layer; enforce the same access
   rules server-side.

**Acceptance:** registration and sign-in create or authenticate real accounts;
role permissions are enforced server-side; unauthenticated and unauthorized
requests fail explicitly; recovery and session expiry are verified.

**Risks:** identity flows and role boundaries affect every later feature.
Selecting providers before approving the deployment/security model can create
costly lock-in.

### P3 - Marketplace data integration and project publishing

**Dependencies:** P2 identity and business ownership; approved Project schema
and validation rules.

1. Add project persistence for scope, compensation, workload, milestones,
   deadlines, positions, individual/team participation, and acceptance
   criteria.
2. Implement business-owned project creation, editing, and review states.
3. Replace the six local sample records with API-backed discovery, filters,
   sorting, and server pagination.
4. Preserve explicit loading, empty, validation, and error states.

**Acceptance:** published project data is persisted and visible only according
to its publication state; talent sees the complete scope and compensation
before applying; filters and pagination reflect server data; failed writes are
shown as failures.

**Risks:** unclear project scope and compensation create disputes. Establish
publication validation and approved edit rules before accepting applications.

### P4 - Applications and collaboration management

**Dependencies:** P2 identity; P3 persisted projects and project ownership;
approved Application and CollaborationMember lifecycle.

1. Persist applications and support withdraw, review, accept, and decline
   transitions with notifications.
2. On acceptance, create or join the project's Collaboration and create a
   separate CollaborationMember record for each accepted person.
3. Support multiple contributors on team projects, member-specific
   responsibilities, shared milestones, and project-level progress.
4. Require mutual approval and an audit record for accepted scope changes.

**Acceptance:** business users can review real applications; every accepted
person is represented individually; assignments and statuses are permission
checked; scope changes retain who proposed and approved them.

**Risks:** accepting several people must not collapse them into one team
identity or accidentally grant shared edit/credit privileges.

### P5 - Deliverables, verified contributions, portfolios, and reputation

**Dependencies:** P4 collaboration membership, responsibilities, milestones,
and project change history; approved evidence-retention and dispute policy.

1. Add individual deliverable submission, review, revision requests, and
   approval.
2. Record individual Contributions separately from team progress and
   Deliverables.
3. Add business ContributionVerification and contributor acknowledgement or
   challenge workflows with an auditable resolution history.
4. Build portfolios from each user's own verified contributions; show team
   project recognition separately from individual credit.
5. Add feedback and reputation only after the parties and verification rules
   are defined.

**Acceptance:** records identify the contributor and reviewer; no user
automatically receives another member's credit; challenges remain visible and
resolved records retain their audit history; portfolio entries require that
individual's verified contribution.

**Risks:** evidence retention, moderation, corrections, and appeals need policy
and privacy review before launch.

### P6 - Messaging, notifications, billing, and integrations

**Dependencies:** P2 identity; P3-P5 persisted workflows; approved vendor,
security, compliance, and support decisions.

- Add project-scoped messaging and actionable notifications.
- Add payments only after fee, payout, refund, tax, dispute, and any escrow
  requirements are approved.
- Add external integrations after permission scopes, data retention, and
  failure recovery are specified.

**Acceptance:** all messages and notifications are scoped to authorized
participants; payment status is derived from the payment provider and
reconciled; failures and disputes are traceable; integrations can be revoked
without corrupting project records.

## Cross-cutting work and risks

- Add migrations, API contract tests, authorization tests, and audit-log tests
  with each backend phase.
- Define privacy, retention, deletion, and export behavior before collecting
  portfolio evidence or messaging content.
- Treat all current project, profile, business, milestone, and workspace
  content as demonstration data; do not import it as real user content.
- Keep request failures explicit. Do not fall back to a success-shaped local
  mutation when an API is unavailable.
- Build team support into the first persisted collaboration model. Adding
  CollaborationMember, Responsibility, individual Deliverable, Contribution,
  and ContributionVerification later as an afterthought risks incorrect
  attribution and expensive data migrations.
- No framework migration is proposed. Backend and provider selection require
  approval; do not add dependencies until those decisions are made.
