-- Expose only the business identity needed by the public project marketplace.
-- Public visitors can see a business row only when it has a published project.
-- Column-level grants limit anonymous reads to the business id and name.

GRANT SELECT (id, name)
ON TABLE public.businesses
TO anon, authenticated;

DROP POLICY IF EXISTS "Public can view businesses with published projects"
ON public.businesses;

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
