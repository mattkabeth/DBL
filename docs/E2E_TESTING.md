# DBBLE authenticated end-to-end tests

This workflow tests private submission attachments against the real Supabase Auth, Postgres, and Storage services. The browser app is built from the checked-out commit and served locally inside GitHub Actions, so the test does not depend on GitHub Pages deployment status.

## Safety

- Use dedicated test accounts and a disposable test collaboration/deliverable. The first run creates a real submission and changes that deliverable to submitted.
- The test uses the Supabase URL and publishable/anon key plus normal user email/password credentials. It does not use a service-role key.
- Store credentials only as GitHub Actions secrets. Do not paste passwords, API keys, recovery codes, or session tokens into chat or commit them.
- A successful first run reuses its own automated test submission on later runs. Do not use this deliverable for real work.

## Test fixture required

Prepare three Supabase Auth users with confirmed emails and completed DBBLE profile onboarding:

1. Talent test user: an active collaboration_members entry in the test collaboration.
2. Business reviewer test user: an active business membership with role owner, admin, project_manager, or reviewer for the collaboration's business. The business owner account is suitable.
3. Outsider test user: signed in and onboarded, but with no membership in the test collaboration and no reviewer membership in its business.

Create a dedicated, active collaboration with a fresh deliverable whose status is pending or in_progress and which has no existing submission. Use the normal project/application/acceptance flow in DBBLE so normal membership and deliverable-seeding logic runs. Do not use a live customer collaboration.

In Supabase SQL Editor, find candidate fixture IDs with this read-only query:

    select
      c.id as collaboration_id,
      d.id as deliverable_id,
      d.title as deliverable_title,
      d.status as deliverable_status
    from public.collaborations as c
    join public.deliverables as d
      on d.collaboration_id = c.id
    where c.status = 'active'
      and d.status in ('pending', 'in_progress', 'revision_requested')
      and not exists (
        select 1
        from public.submissions as s
        where s.deliverable_id = d.id
      )
    order by c.started_at desc
    limit 20;

Copy the collaboration UUID and matching deliverable UUID. These IDs are configuration, not passwords.

## GitHub configuration

In the repository, open Settings → Secrets and variables → Actions.

Create these repository variables:

| Variable | Value |
|---|---|
| E2E_COLLABORATION_ID | UUID of the dedicated active test collaboration |
| E2E_DELIVERABLE_ID | UUID of the unused deliverable in that collaboration |

Create these repository secrets:

| Secret | Value |
|---|---|
| E2E_TALENT_EMAIL | Email of the active collaborator test account |
| E2E_TALENT_PASSWORD | Password of the talent test account |
| E2E_REVIEWER_EMAIL | Email of the business reviewer test account |
| E2E_REVIEWER_PASSWORD | Password of the reviewer test account |
| E2E_OUTSIDER_EMAIL | Email of the unrelated test account |
| E2E_OUTSIDER_PASSWORD | Password of the unrelated test account |

The deployment workflow already expects SUPABASE_URL and SUPABASE_ANON_KEY repository secrets. The E2E workflow reuses those same existing secrets. If absent, add them as repository secrets using the project's URL and publishable/anon key from Supabase. Never use the service_role key.

## Run it

1. Open the repository's Actions tab.
2. Select DBBLE private attachment E2E.
3. Choose Run workflow on main.
4. Open the run and check the private-attachment-e2e job.

The test signs in through the actual DBBLE form as talent, uploads a small TXT file, and submits it. It then signs in as the business reviewer, creates a five-minute signed download link through the UI, and fetches the file. Finally, it confirms the outsider cannot create a signed download link or upload to the collaboration path.

A successful first run leaves one test submission and its private attachment attached to the test deliverable. Later runs reuse that test submission for the read and authorization checks. For a new upload-path run, provision a fresh test deliverable and update E2E_DELIVERABLE_ID.

## What to send back

Send the GitHub Actions run URL and the pass/fail summary. The run should not display passwords or Supabase keys. If it fails, share the failing step and error text; redact any email addresses or user details if they appear. Do not send account passwords, API keys, access tokens, or screenshots containing secrets.
