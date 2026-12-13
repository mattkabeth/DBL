revoke insert on table public.applications from authenticated;

grant insert (
  project_id,
  applicant_id,
  cover_message,
  portfolio_url,
  proposed_approach
) on table public.applications to authenticated;
