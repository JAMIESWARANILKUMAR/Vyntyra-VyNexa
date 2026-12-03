-- =========================================================================
-- CERTIFICATE NUMBER & PUBLIC VERIFICATION SCHEMA
-- Adds certificate_number and certificate_url to profiles & applications
-- =========================================================================

ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS certificate_number TEXT,
  ADD COLUMN IF NOT EXISTS certificate_url TEXT;

ALTER TABLE IF EXISTS public.applications
  ADD COLUMN IF NOT EXISTS certificate_number TEXT,
  ADD COLUMN IF NOT EXISTS certificate_url TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_certificate_number
  ON public.profiles(certificate_number);

CREATE INDEX IF NOT EXISTS idx_applications_certificate_number
  ON public.applications(certificate_number);
