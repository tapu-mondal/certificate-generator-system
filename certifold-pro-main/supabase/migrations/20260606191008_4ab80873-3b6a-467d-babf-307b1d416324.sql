
CREATE TABLE public.certificates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  candidate_name TEXT NOT NULL,
  certificate_type TEXT NOT NULL CHECK (certificate_type IN ('Interview Completion', 'Internship', 'Appreciation')),
  certificate_number TEXT NOT NULL UNIQUE,
  verification_id TEXT NOT NULL UNIQUE,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'Valid' CHECK (status IN ('Valid', 'Revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificates TO anon, authenticated;
GRANT ALL ON public.certificates TO service_role;

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read certificates for verification"
  ON public.certificates FOR SELECT
  USING (true);

CREATE POLICY "Public can insert certificates"
  ON public.certificates FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Public can update certificate status"
  ON public.certificates FOR UPDATE
  USING (true) WITH CHECK (true);
