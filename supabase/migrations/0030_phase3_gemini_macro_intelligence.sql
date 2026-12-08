-- Supabase PostgreSQL Migration 0030: Phase 3 — Gemini AI Governance & External Macro Intelligence
-- Rollback guidance: DROP TABLE IF EXISTS public.macro_data_sync_logs, public.macro_analysis_history, public.macro_alerts,
--   public.macro_impact_assessments, public.macro_scoring_configs, public.macro_company_exposure, public.macro_industry_mapping,
--   public.macro_news, public.macro_news_categories, public.macro_observations, public.macro_indicators, public.macro_sources, public.ai_action_items CASCADE;

ALTER TABLE IF EXISTS public.ai_analysis_logs
  ADD COLUMN IF NOT EXISTS prompt_version TEXT NOT NULL DEFAULT '3.0.0',
  ADD COLUMN IF NOT EXISTS model_identifier TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  ADD COLUMN IF NOT EXISTS entity_scope TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS period_label TEXT NOT NULL DEFAULT '2026-11',
  ADD COLUMN IF NOT EXISTS context_reference JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS structured_output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS usage_metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'GENERATED' CHECK (review_status IN ('GENERATED','REVIEWED','FLAGGED')),
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS user_feedback TEXT CHECK (user_feedback IN ('HELPFUL','NEEDS_REVISION')),
  ADD COLUMN IF NOT EXISTS feedback_note TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.ai_action_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  analysis_id UUID NOT NULL REFERENCES public.ai_analysis_logs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','DISMISSED')),
  assigned_to UUID REFERENCES public.users(id),
  due_date DATE,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  jurisdiction TEXT NOT NULL CHECK (jurisdiction IN ('ID','GLOBAL')),
  source_type TEXT NOT NULL CHECK (source_type IN ('OFFICIAL_API','RSS','MANUAL_VERIFIED')),
  base_url TEXT NOT NULL,
  reliability TEXT NOT NULL CHECK (reliability IN ('OFFICIAL','VERIFIED_MEDIA','ANALYST')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_indicators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES public.macro_sources(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  topic TEXT NOT NULL CHECK (topic IN ('INFLATION','INTEREST_RATE','FX','COMMODITY','REGULATION','MACRO_OUTLOOK','INDUSTRY_NEWS')),
  unit TEXT NOT NULL,
  currency_code TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY','QUARTERLY','ANNUAL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indicator_id UUID NOT NULL REFERENCES public.macro_indicators(id) ON DELETE CASCADE,
  observation_date DATE NOT NULL,
  publication_date DATE NOT NULL,
  retrieval_date TIMESTAMPTZ NOT NULL,
  value_decimal NUMERIC(20,4) NOT NULL,
  historical_value_decimal NUMERIC(20,4),
  validation_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK (validation_status IN ('VERIFIED','PENDING_VERIFICATION','STALE','INVALID','FAILED')),
  original_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(indicator_id, observation_date)
);

CREATE TABLE IF NOT EXISTS public.macro_news_categories (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.macro_news (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.macro_sources(id),
  category_code TEXT REFERENCES public.macro_news_categories(code),
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  original_url TEXT NOT NULL,
  publication_date DATE NOT NULL,
  retrieval_date TIMESTAMPTZ NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK (verification_status IN ('VERIFIED','PENDING_VERIFICATION','STALE','INVALID','FAILED')),
  fingerprint TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_industry_mapping (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic TEXT NOT NULL,
  industry_code TEXT NOT NULL,
  affected_driver TEXT NOT NULL,
  default_relevance_score INTEGER NOT NULL CHECK (default_relevance_score BETWEEN 0 AND 100),
  UNIQUE(topic, industry_code)
);

CREATE TABLE IF NOT EXISTS public.macro_company_exposure (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  gross_exposure_decimal NUMERIC(20,2) NOT NULL DEFAULT 0,
  hedged_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  sensitivity_pct NUMERIC(6,2) NOT NULL DEFAULT 5,
  payment_timing_days INTEGER NOT NULL DEFAULT 30,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(company_id, topic, currency_code)
);

CREATE TABLE IF NOT EXISTS public.macro_scoring_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  weight_exposure INTEGER NOT NULL DEFAULT 25,
  weight_probability INTEGER NOT NULL DEFAULT 20,
  weight_severity INTEGER NOT NULL DEFAULT 20,
  weight_urgency INTEGER NOT NULL DEFAULT 10,
  weight_duration INTEGER NOT NULL DEFAULT 10,
  weight_industry_relevance INTEGER NOT NULL DEFAULT 15,
  threshold_very_low INTEGER NOT NULL DEFAULT 20,
  threshold_low INTEGER NOT NULL DEFAULT 40,
  threshold_moderate INTEGER NOT NULL DEFAULT 60,
  threshold_high INTEGER NOT NULL DEFAULT 80,
  updated_by UUID REFERENCES public.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_impact_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  macro_item_id UUID REFERENCES public.macro_intelligence_items(id) ON DELETE SET NULL,
  impact_score NUMERIC(6,2) NOT NULL,
  impact_level TEXT NOT NULL CHECK (impact_level IN ('VERY_LOW','LOW','MODERATE','HIGH','CRITICAL')),
  impact_direction TEXT NOT NULL CHECK (impact_direction IN ('POSITIVE','NEGATIVE','NEUTRAL','UNCERTAIN')),
  affected_driver TEXT NOT NULL,
  gross_exposure_decimal NUMERIC(20,2) NOT NULL,
  net_exposure_decimal NUMERIC(20,2) NOT NULL,
  estimated_financial_impact_decimal NUMERIC(20,2) NOT NULL,
  currency_code TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (review_status IN ('PENDING_REVIEW','REVIEWED','MITIGATED')),
  reviewed_by UUID REFERENCES public.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  assessment_id UUID REFERENCES public.macro_impact_assessments(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('HIGH','CRITICAL')),
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_analysis_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  parameters_json JSONB NOT NULL,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.macro_data_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  source_code TEXT NOT NULL,
  sync_mode TEXT NOT NULL CHECK (sync_mode IN ('MANUAL','SCHEDULED')),
  status TEXT NOT NULL CHECK (status IN ('SUCCESS','PARTIAL','FAILED')),
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_inserted INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_macro_obs_ind ON public.macro_observations(indicator_id, observation_date DESC);
CREATE INDEX IF NOT EXISTS idx_macro_assess_comp ON public.macro_impact_assessments(tenant_id, company_id, created_at DESC);
