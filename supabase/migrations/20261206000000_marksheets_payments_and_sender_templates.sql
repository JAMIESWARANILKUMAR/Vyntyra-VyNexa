-- =========================================================================
-- MARKSHEETS, RECOMMENDATION LETTERS, PAYMENT EMAILS & SENDER MANAGEMENT
-- Idempotent migration (safe to run multiple times)
-- =========================================================================

-- 1. Add Marksheet & Recommendation Letter columns to profiles and applications
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS marksheet_id TEXT,
  ADD COLUMN IF NOT EXISTS marksheet_url TEXT,
  ADD COLUMN IF NOT EXISTS recommendation_letter_id TEXT,
  ADD COLUMN IF NOT EXISTS recommendation_letter_url TEXT;

ALTER TABLE IF EXISTS public.applications
  ADD COLUMN IF NOT EXISTS marksheet_id TEXT,
  ADD COLUMN IF NOT EXISTS marksheet_url TEXT,
  ADD COLUMN IF NOT EXISTS recommendation_letter_id TEXT,
  ADD COLUMN IF NOT EXISTS recommendation_letter_url TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_marksheet_id ON public.profiles(marksheet_id);
CREATE INDEX IF NOT EXISTS idx_profiles_rec_letter_id ON public.profiles(recommendation_letter_id);
CREATE INDEX IF NOT EXISTS idx_applications_marksheet_id ON public.applications(marksheet_id);

-- 2. Create intern_marksheets table for structured task marks & verification
CREATE TABLE IF NOT EXISTS public.intern_marksheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  marksheet_id TEXT UNIQUE NOT NULL,
  intern_id TEXT,
  full_name TEXT NOT NULL,
  email TEXT,
  college TEXT,
  department TEXT,
  position TEXT,
  start_date TEXT,
  end_date TEXT,
  task_scores JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_max_marks NUMERIC NOT NULL DEFAULT 100,
  total_obtained_marks NUMERIC NOT NULL DEFAULT 0,
  percentage NUMERIC NOT NULL DEFAULT 0,
  overall_grade TEXT NOT NULL DEFAULT 'A',
  director_remarks TEXT,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_intern_marksheets_user_id ON public.intern_marksheets(user_id);
CREATE INDEX IF NOT EXISTS idx_intern_marksheets_marksheet_id ON public.intern_marksheets(marksheet_id);

ALTER TABLE public.intern_marksheets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view published marksheets for verification" ON public.intern_marksheets;
CREATE POLICY "Public can view published marksheets for verification"
  ON public.intern_marksheets FOR SELECT
  USING (is_published = true);

DROP POLICY IF EXISTS "Admins can manage all marksheets" ON public.intern_marksheets;
CREATE POLICY "Admins can manage all marksheets"
  ON public.intern_marksheets FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

GRANT SELECT ON public.intern_marksheets TO anon;
GRANT ALL ON public.intern_marksheets TO authenticated;
GRANT ALL ON public.intern_marksheets TO service_role;

-- 3. Add customizable sender_email & sender_name to status_email_templates
ALTER TABLE IF EXISTS public.status_email_templates
  ADD COLUMN IF NOT EXISTS sender_email TEXT DEFAULT 'noreply@vyntyraconsultancyservices.in',
  ADD COLUMN IF NOT EXISTS sender_name TEXT DEFAULT 'Vyntyra Careers';

-- Seed application_received template if missing
INSERT INTO public.status_email_templates (id, status, subject, html_body, enabled, sender_email, sender_name)
VALUES (
  'application_received',
  'application_received',
  'Application Received: {{role_applied}} — Vyntyra Consultancy Services',
  '<p>Dear <strong>{{full_name}}</strong>,</p><p>Thank you for applying for <strong>{{role_applied}}</strong> ({{domain}}) at Vyntyra Consultancy Services.</p><p>Your application Reference ID is <strong>{{application_id}}</strong>. Track live updates here: <a href="{{portal_link}}">{{portal_link}}</a></p>',
  true,
  'noreply@vyntyraconsultancyservices.in',
  'Vyntyra Careers'
)
ON CONFLICT DO NOTHING;

-- 4. Create payment_email_templates table for transactional / invoice / gateway emails
CREATE TABLE IF NOT EXISTS public.payment_email_templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  transaction_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  sender_email TEXT NOT NULL DEFAULT 'payments@vyntyraconsultancyservices.in',
  sender_name TEXT NOT NULL DEFAULT 'Vyntyra Finance & Billing',
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_email_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage payment email templates" ON public.payment_email_templates;
CREATE POLICY "Admins can manage payment email templates"
  ON public.payment_email_templates FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON public.payment_email_templates TO authenticated;
GRANT ALL ON public.payment_email_templates TO service_role;
