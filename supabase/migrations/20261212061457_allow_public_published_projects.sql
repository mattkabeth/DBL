-- Allow public visitors to read published marketplace projects.
GRANT SELECT ON TABLE public.projects TO anon;

CREATE POLICY "Anyone can view published projects"
ON public.projects
FOR SELECT
TO anon, authenticated
USING (status = 'published');