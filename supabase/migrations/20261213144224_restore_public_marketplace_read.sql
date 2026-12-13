-- Public visitors may read only published project rows.
GRANT SELECT ON TABLE public.projects TO anon;
DROP POLICY IF EXISTS "Anyone can view published projects" ON public.projects;
CREATE POLICY "Anyone can view published projects"
ON public.projects
FOR SELECT
TO anon, authenticated
USING (status = 'published');

-- Expose only business identity fields required by published marketplace cards.
GRANT SELECT (id, name) ON TABLE public.businesses TO anon, authenticated;
DROP POLICY IF EXISTS "Public can view businesses with published projects" ON public.businesses;
CREATE POLICY "Public can view businesses with published projects"
ON public.businesses
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.projects AS p
    WHERE p.business_id = businesses.id
      AND p.status = 'published'
  )
);
