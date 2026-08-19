-- TelemetryLab Initial Schema Migration
-- Creates profiles table, diagnosis_category enum, diagnoses table,
-- indexes, RLS policies, and auto-profile creation trigger.

-- =============================================================================
-- 1. Profiles Table
-- =============================================================================
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  is_pro BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  credits_remaining INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 2. Diagnosis Category Enum
-- =============================================================================
CREATE TYPE diagnosis_category AS ENUM (
  'otel_pipeline',
  'cost_cardinality',
  'latency_trace',
  'slo_burn'
);

-- =============================================================================
-- 3. Diagnoses Table
-- =============================================================================
CREATE TABLE diagnoses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category diagnosis_category NOT NULL,
  input_payload TEXT NOT NULL,
  public_preview JSONB NOT NULL,
  pro_solution JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 4. Indexes
-- =============================================================================
CREATE INDEX idx_diagnoses_user_id ON diagnoses(user_id);
CREATE INDEX idx_diagnoses_created_at ON diagnoses(created_at DESC);
CREATE INDEX idx_profiles_stripe_sub ON profiles(stripe_subscription_id);

-- =============================================================================
-- 5. Row Level Security Policies
-- =============================================================================

-- Profiles: users can only read/update their own profile
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

-- Diagnoses: users can only read/insert their own diagnoses
ALTER TABLE diagnoses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own diagnoses"
  ON diagnoses FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own diagnoses"
  ON diagnoses FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- =============================================================================
-- 6. Auto-Profile Creation Trigger
-- =============================================================================

-- Automatically create a profile row when a new user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, is_pro, credits_remaining)
  VALUES (NEW.id, NEW.email, FALSE, 3);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
