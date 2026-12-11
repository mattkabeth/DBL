# DBL Architecture

## Current application

DBL is a static, client-rendered prototype built with vanilla HTML, CSS, and
JavaScript. It has no package manifest, build step, backend service, database,
or automated test suite.

- `index.html` holds the application shell and `<template>` markup for each
  route and reusable view.
- `index.js` owns the sample project data, in-memory marketplace filters,
  hash routing, view rendering, and route-specific interactions.
- `index.css` contains the design tokens, component styles, and responsive
  layouts.
- `assets/` contains the locally referenced visual assets. The hero image and
  wave divider use paths relative to the application root.
- The Stitch exports and design-system reference are design references, not
  runtime dependencies. No separate PRD file is present in the repository;
  the product requirements supplied with the implementation request are the
  current product source.

The application is suitable as a lightweight prototype. It is not a
production marketplace or an authenticated SPA.

## Routing, initialization, and rendering

`index.js` is loaded with `defer`. Initialization waits for
`DOMContentLoaded` when necessary and is guarded against repeat execution.
Shared document listeners are attached once. Route initialization runs after
the route template has been cloned into `#app`.

The hash router currently supports:

- `#home` and `#home-how`
- `#marketplace`
- `#project/{projectId}` for known sample projects
- `#talent`
- `#business`
- `#auth`

Unknown routes and unknown project IDs render the not-found template. Rendering
replaces the current application shell; route-specific handlers are attached
to the new elements rather than accumulated on persistent elements. Browser
history changes are handled by the shared routing listeners.

## State and data flow

The six sample projects in `index.js` are the source for homepage cards,
marketplace results, and project detail metadata. Search, category, opportunity
type, difficulty, position, and sort state remain in JavaScript memory and are
reapplied when returning from a detail page.

Workspace and account-access views use local HTML templates. These contain
sample or explicitly unavailable states; they are not populated from user or
business records. The only browser-persisted preference is the selected theme
in `localStorage`. No project, account, application, or deliverable action is
persisted.

There are no API requests, credentials, sessions, database connections, file
uploads, or server-side permission checks. The prototype banner and action
messages identify this limit rather than reporting simulated success.

## Current limitations

- Accounts, onboarding, password recovery, sessions, and role-based access are
  unavailable.
- Business verification, team membership, project publishing, project
  applications, collaboration management, deliverables, and contribution
  verification are unavailable.
- Project and workspace content is sample data. Project details intentionally
  omit objectives, deliverables, and acceptance criteria not present in the
  sample data.
- Search and filters operate only on the six in-memory records. There is no
  server pagination, persistence, or live update.
- The frontend is not a security boundary. Do not expose protected data or
  permit privileged operations based on client-side checks.

## Future domain model

Individual and team projects must use the same domain model. A team is not a
single contributor and must not receive or distribute individual credit on
behalf of its members.

### Core records and relationships

- **Project**: A business-created opportunity with its category, goals, scope,
  compensation terms, expected effort, deadlines, participation mode, number
  of positions, and acceptance criteria. An individual or team project is
  still one project.
- **Application**: A talent user's application to a project, including its
  message and status. An accepted application creates or joins a
  collaboration; acceptance does not erase the application record.
- **Collaboration**: The accepted working relationship for a project. It
  references the project and has shared status and progress. For a team
  project, it contains multiple members.
- **CollaborationMember**: One individual user participating in a
  collaboration, with their own membership status, role, and dates. A team
  collaboration has one record per person.
- **Responsibility**: A specific unit of work assigned to an individual
  collaboration member. It may be associated with a shared milestone and
  must not be assigned only to an undifferentiated team.
- **Milestone**: A shared project/collaboration checkpoint with a title,
  description, due date, effort estimate, tasks, and acceptance criteria.
  Milestones describe team progress but do not replace member-level
  responsibilities.
- **Deliverable**: A submission for review, linked to the responsible member
  and, where applicable, a responsibility and milestone. Each submission has
  its own status, evidence, revision requests, and review history.
- **Contribution**: An attributable record of work actually completed by one
  individual member. It references the member and relevant responsibility,
  deliverable, milestone, and evidence. It is distinct from project
  participation or team progress.
- **ContributionVerification**: A separate, auditable record of a business
  representative's confirmation or requested correction of a contribution.
  The contributor can acknowledge the record or challenge its accuracy.
  Resolution must preserve the original decision and subsequent audit events.

The expected relationship is:

```text
Project
  ├── Applications
  └── Collaboration
        ├── CollaborationMembers (one per person)
        ├── Milestones (shared)
        ├── Responsibilities (assigned to individual members)
        ├── Deliverables (submitted by individual members)
        └── Contributions (attributed to individual members)
              └── ContributionVerifications (business decision + member response)
```

### Attribution and scope safeguards

- Project recognition may identify the collaboration/team, while portfolio
  credit is built only from that individual's verified contributions.
- A member must never automatically receive credit for another member's
  deliverable or contribution.
- Business verification must identify the authorized reviewer and retain
  evidence, timestamps, responses, challenges, and resolution history.
- Contributors must be able to acknowledge or challenge inaccurate records.
- Changes to accepted scope, compensation, or acceptance criteria require
  mutual approval from the affected parties and an auditable change record.
- Authorization must be enforced by the backend for every project,
  collaboration, deliverable, and verification operation.

## Recommended backend integration boundaries

Keep the current rendering layer while replacing sample data incrementally:

1. Add a typed-by-contract API client module for transport, errors, and
   serialization. Do not put fetch logic in DOM event handlers.
2. Add feature services for identity, businesses, marketplace/projects,
   applications/collaborations, deliverables, and contribution verification.
3. Keep route rendering responsible for loading states, empty states, and
   surfaced errors; do not make a failed request look like a successful
   mutation.
4. Enforce authentication, role checks, ownership, and team-member attribution
   on the server. Client-side route guards are only a navigation aid.
5. Add explicit API contracts and migrations for the domain records above
   before implementing team collaboration or portfolio verification.
6. Store uploaded files through an authorized storage service and associate
   them with scoped project or contribution records; do not store file content
   in browser state.

Backend framework, database, hosting, identity provider, and payment provider
remain undecided and require product/engineering approval before selection.
