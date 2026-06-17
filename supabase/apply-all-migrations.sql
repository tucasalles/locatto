-- Execute no Supabase Dashboard > SQL Editor (na ordem abaixo)
-- Projeto: txvduvvsfynhtrooutyz

-- ===== 20260523144921_f5388c39-08f6-4dfc-8878-41ae2eb0d7d3.sql =====

-- ENUMS
CREATE TYPE app_role AS ENUM ('admin','owner','barbeiro','recepcao','financeiro');
CREATE TYPE plano_type AS ENUM ('starter','pro','premium');
CREATE TYPE company_status AS ENUM ('active','inactive','blocked');
CREATE TYPE barbearia_user_role AS ENUM ('owner','admin','barbeiro','recepcao');
CREATE TYPE team_role AS ENUM ('admin','recepcao','barbeiro','financeiro');
CREATE TYPE commission_type AS ENUM ('percent','fixed');
CREATE TYPE customer_status AS ENUM ('active','inactive','vip');
CREATE TYPE appointment_status AS ENUM ('agendado','confirmado','em_atendimento','concluido','cancelado');
CREATE TYPE appointment_source AS ENUM ('online','interno');
CREATE TYPE financial_type AS ENUM ('entrada','saida');
CREATE TYPE financial_status AS ENUM ('pendente','confirmado');

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- USER ROLES
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  company_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role, company_id)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin');
$$;

CREATE POLICY "users view own roles" ON public.user_roles FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "users insert own roles" ON public.user_roles FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "admins manage roles" ON public.user_roles FOR ALL USING (public.is_admin());

-- APP CONFIG
CREATE TABLE public.app_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  super_admin_emails TEXT[] DEFAULT '{}',
  app_name TEXT DEFAULT 'BarbeiroPro AI',
  system_settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone reads app_config" ON public.app_config FOR SELECT USING (true);
CREATE POLICY "admins manage app_config" ON public.app_config FOR ALL USING (public.is_admin());
CREATE TRIGGER app_config_updated BEFORE UPDATE ON public.app_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- COMPANY
CREATE TABLE public.company (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  nome_fantasia TEXT, razao_social TEXT, cnpj TEXT,
  email_contato TEXT, telefone_comercial TEXT, whatsapp TEXT,
  logo_url TEXT, slug TEXT UNIQUE,
  endereco JSONB DEFAULT '{}',
  owner_nome TEXT, owner_email TEXT, owner_telefone TEXT,
  plano plano_type NOT NULL DEFAULT 'starter',
  status company_status NOT NULL DEFAULT 'active',
  primary_color TEXT DEFAULT '#1B3A4B',
  business_hours JSONB DEFAULT '{}',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.company ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER company_updated BEFORE UPDATE ON public.company FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- TEAM MEMBER
CREATE TABLE public.team_member (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role team_role NOT NULL DEFAULT 'recepcao',
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.team_member ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER team_member_updated BEFORE UPDATE ON public.team_member FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- user_companies helper (after team_member)
CREATE OR REPLACE FUNCTION public.user_companies(_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.user_roles WHERE user_id = _user_id AND company_id IS NOT NULL
  UNION
  SELECT company_id FROM public.team_member WHERE email = (SELECT email FROM auth.users WHERE id = _user_id) AND active = true
  UNION
  SELECT id FROM public.company WHERE created_by = _user_id;
$$;

CREATE POLICY "members view their company" ON public.company FOR SELECT
  USING (id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());
CREATE POLICY "authenticated create company" ON public.company FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());
CREATE POLICY "owners update company" ON public.company FOR UPDATE
  USING (created_by = auth.uid() OR id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());
CREATE POLICY "owners delete company" ON public.company FOR DELETE
  USING (created_by = auth.uid() OR public.is_admin());

CREATE POLICY "members view team" ON public.team_member FOR SELECT
  USING (company_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());
CREATE POLICY "members manage team" ON public.team_member FOR ALL
  USING (company_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin())
  WITH CHECK (company_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());

-- BARBEARIA USER
CREATE TABLE public.barbearia_user (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barbearia_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  senha_hash TEXT,
  role barbearia_user_role NOT NULL DEFAULT 'recepcao',
  ativo BOOLEAN NOT NULL DEFAULT true,
  ultimo_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.barbearia_user ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members view barbearia_user" ON public.barbearia_user FOR SELECT
  USING (barbearia_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());
CREATE POLICY "members manage barbearia_user" ON public.barbearia_user FOR ALL
  USING (barbearia_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin())
  WITH CHECK (barbearia_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());
CREATE TRIGGER barbearia_user_updated BEFORE UPDATE ON public.barbearia_user FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- PROFESSIONAL
CREATE TABLE public.professional (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name TEXT NOT NULL, photo_url TEXT, specialty TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  work_schedule JSONB DEFAULT '{}',
  service_ids TEXT[] DEFAULT '{}',
  commission_type commission_type, commission_value NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.professional ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER professional_updated BEFORE UPDATE ON public.professional FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service_category (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.service_category ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER service_category_updated BEFORE UPDATE ON public.service_category FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.service_category(id) ON DELETE SET NULL,
  name TEXT NOT NULL, description TEXT,
  duration_minutes INT NOT NULL DEFAULT 30,
  price NUMERIC NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  featured BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.service ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER service_updated BEFORE UPDATE ON public.service FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.customer (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT,
  notes TEXT, tags TEXT[] DEFAULT '{}',
  total_appointments INT NOT NULL DEFAULT 0,
  last_appointment_at TIMESTAMPTZ,
  status customer_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER customer_updated BEFORE UPDATE ON public.customer FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.appointment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customer(id) ON DELETE SET NULL,
  professional_id UUID NOT NULL REFERENCES public.professional(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.service(id) ON DELETE CASCADE,
  service_name TEXT, professional_name TEXT, customer_name TEXT, customer_phone TEXT,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status appointment_status NOT NULL DEFAULT 'agendado',
  notes TEXT,
  source appointment_source NOT NULL DEFAULT 'interno',
  completed_at TIMESTAMPTZ, price NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.appointment ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER appointment_updated BEFORE UPDATE ON public.appointment FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.financial_entry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  type financial_type NOT NULL DEFAULT 'entrada',
  category TEXT, description TEXT,
  amount NUMERIC NOT NULL,
  date DATE NOT NULL,
  status financial_status NOT NULL DEFAULT 'confirmado',
  reference_appointment_id UUID REFERENCES public.appointment(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.financial_entry ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER financial_entry_updated BEFORE UPDATE ON public.financial_entry FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY['professional','service_category','service','customer','appointment','financial_entry']) LOOP
    EXECUTE format('CREATE POLICY "members view %I" ON public.%I FOR SELECT USING (company_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());', t, t);
    EXECUTE format('CREATE POLICY "members manage %I" ON public.%I FOR ALL USING (company_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin()) WITH CHECK (company_id IN (SELECT public.user_companies(auth.uid())) OR public.is_admin());', t, t);
  END LOOP;
END $$;

-- ===== 20260523144939_6db5cf5c-77f8-4c3e-b4a2-a937ede60eef.sql =====

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_companies(uuid) FROM PUBLIC, anon;

-- ===== 20260523151746_a5bb7034-4086-4c48-9eee-3616b6c646f9.sql =====

-- ============ DROP EXISTING ============
DROP TABLE IF EXISTS public.financial_entry CASCADE;
DROP TABLE IF EXISTS public.appointment CASCADE;
DROP TABLE IF EXISTS public.customer CASCADE;
DROP TABLE IF EXISTS public.professional CASCADE;
DROP TABLE IF EXISTS public.service CASCADE;
DROP TABLE IF EXISTS public.service_category CASCADE;
DROP TABLE IF EXISTS public.team_member CASCADE;
DROP TABLE IF EXISTS public.barbearia_user CASCADE;
DROP TABLE IF EXISTS public.user_roles CASCADE;
DROP TABLE IF EXISTS public.company CASCADE;
DROP TABLE IF EXISTS public.app_config CASCADE;

DROP FUNCTION IF EXISTS public.is_admin() CASCADE;
DROP FUNCTION IF EXISTS public.has_role(uuid, app_role) CASCADE;
DROP FUNCTION IF EXISTS public.user_companies(uuid) CASCADE;

DROP TYPE IF EXISTS public.app_role CASCADE;
DROP TYPE IF EXISTS public.plano_type CASCADE;
DROP TYPE IF EXISTS public.company_status CASCADE;
DROP TYPE IF EXISTS public.team_role CASCADE;
DROP TYPE IF EXISTS public.barbearia_user_role CASCADE;
DROP TYPE IF EXISTS public.customer_status CASCADE;
DROP TYPE IF EXISTS public.appointment_status CASCADE;
DROP TYPE IF EXISTS public.appointment_source CASCADE;
DROP TYPE IF EXISTS public.financial_type CASCADE;
DROP TYPE IF EXISTS public.financial_status CASCADE;

-- ============ ENUMS ============
CREATE TYPE public.app_role AS ENUM ('super_admin');
CREATE TYPE public.tenant_role AS ENUM ('owner','admin','recepcao','barbeiro','financeiro');
CREATE TYPE public.plano_type AS ENUM ('starter','pro','premium');
CREATE TYPE public.status_cobranca AS ENUM ('trial','ativo','inadimplente','suspenso','cancelado');
CREATE TYPE public.ciclo_type AS ENUM ('mensal','anual');
CREATE TYPE public.customer_status AS ENUM ('active','inactive','vip');
CREATE TYPE public.appointment_status AS ENUM ('agendado','confirmado','em_andamento','concluido','cancelado','nao_compareceu');
CREATE TYPE public.appointment_source AS ENUM ('interno','online','demo');
CREATE TYPE public.financial_type AS ENUM ('entrada','saida');
CREATE TYPE public.financial_status AS ENUM ('confirmado','pendente','cancelado');
CREATE TYPE public.invoice_status AS ENUM ('pago','pendente','vencido','cancelado');

-- ============ APP CONFIG (singleton) ============
CREATE TABLE public.app_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name text NOT NULL DEFAULT 'BarbeiroPro AI',
  super_admin_emails text[] NOT NULL DEFAULT ARRAY['luis.bedinot@gmail.com']::text[],
  system_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============ COMPANY (TENANT) ============
CREATE TABLE public.company (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  nome_fantasia text,
  razao_social text,
  cnpj text,
  email_contato text,
  telefone_comercial text,
  whatsapp text,
  logo_url text,
  slug text UNIQUE,
  endereco jsonb DEFAULT '{}'::jsonb,
  business_hours jsonb DEFAULT '{}'::jsonb,
  primary_color text DEFAULT '#1B3A4B',
  -- billing
  plano plano_type NOT NULL DEFAULT 'starter',
  status_cobranca status_cobranca NOT NULL DEFAULT 'trial',
  ciclo ciclo_type NOT NULL DEFAULT 'mensal',
  valor_mensal numeric(10,2) NOT NULL DEFAULT 39,
  trial_ate date DEFAULT (CURRENT_DATE + INTERVAL '14 days')::date,
  proximo_vencimento date,
  ultimo_acesso_at timestamptz,
  -- onboarding
  onboarding_concluido boolean NOT NULL DEFAULT false,
  onboarding_step smallint NOT NULL DEFAULT 0,
  -- meta
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_company_slug ON public.company(slug);
CREATE INDEX idx_company_status ON public.company(status_cobranca);

-- ============ USER ROLES (global super_admin) ============
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);

-- ============ COMPANY_USER ============
CREATE TABLE public.company_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  email text NOT NULL,
  nome text,
  role tenant_role NOT NULL DEFAULT 'recepcao',
  ativo boolean NOT NULL DEFAULT true,
  forcar_troca_senha boolean NOT NULL DEFAULT false,
  ultimo_login timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id, user_id)
);
CREATE INDEX idx_company_user_user ON public.company_user(user_id);
CREATE INDEX idx_company_user_company ON public.company_user(company_id);

-- ============ SERVICE CATEGORY ============
CREATE TABLE public.service_category (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============ SERVICE ============
CREATE TABLE public.service (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.service_category(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  duration_minutes int NOT NULL DEFAULT 30,
  price numeric(10,2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  featured boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============ PROFESSIONAL ============
CREATE TABLE public.professional (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name text NOT NULL,
  specialty text,
  photo_url text,
  commission_type text, -- 'percent' | 'fixed'
  commission_value numeric(10,2),
  work_schedule jsonb DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.professional_service (
  professional_id uuid NOT NULL REFERENCES public.professional(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.service(id) ON DELETE CASCADE,
  PRIMARY KEY (professional_id, service_id)
);

-- ============ CUSTOMER ============
CREATE TABLE public.customer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL,
  email text,
  notes text,
  tags text[] DEFAULT '{}'::text[],
  status customer_status NOT NULL DEFAULT 'active',
  total_appointments int NOT NULL DEFAULT 0,
  last_appointment_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============ APPOINTMENT ============
CREATE TABLE public.appointment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customer(id) ON DELETE SET NULL,
  professional_id uuid NOT NULL REFERENCES public.professional(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.service(id) ON DELETE RESTRICT,
  customer_name text,
  customer_phone text,
  service_name text,
  professional_name text,
  scheduled_at timestamptz NOT NULL,
  status appointment_status NOT NULL DEFAULT 'agendado',
  source appointment_source NOT NULL DEFAULT 'interno',
  price numeric(10,2),
  notes text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_appointment_scheduled ON public.appointment(company_id, scheduled_at);

-- ============ FINANCIAL ENTRY ============
CREATE TABLE public.financial_entry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  type financial_type NOT NULL,
  category text,
  description text,
  amount numeric(10,2) NOT NULL,
  date date NOT NULL,
  status financial_status NOT NULL DEFAULT 'confirmado',
  reference_appointment_id uuid REFERENCES public.appointment(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============ INVOICE SIMULATED ============
CREATE TABLE public.invoice_simulated (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  reference_month date NOT NULL, -- primeiro dia do mês
  amount numeric(10,2) NOT NULL,
  status invoice_status NOT NULL DEFAULT 'pendente',
  due_date date NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_invoice_company ON public.invoice_simulated(company_id, reference_month);

-- ============ FUNCTIONS ============
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'super_admin'
  ) OR EXISTS (
    SELECT 1
    FROM public.app_config c, auth.users u
    WHERE u.id = auth.uid()
      AND lower(u.email) = ANY (SELECT lower(unnest(c.super_admin_emails)))
    LIMIT 1
  );
$$;

CREATE OR REPLACE FUNCTION public.has_company_access(_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.company_user
    WHERE company_id = _company_id AND user_id = auth.uid() AND ativo = true
  ) OR EXISTS (
    SELECT 1 FROM public.company WHERE id = _company_id AND created_by = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.current_company_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT company_id FROM public.company_user
  WHERE user_id = auth.uid() AND ativo = true
  ORDER BY created_at ASC LIMIT 1
$$;

-- triggers updated_at
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY['app_config','company','company_user','service_category','service','professional','customer','appointment','financial_entry'])
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%I_updated BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();', t, t);
  END LOOP;
END $$;

-- ============ RLS ============
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_category ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_service ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_simulated ENABLE ROW LEVEL SECURITY;

-- app_config
CREATE POLICY "anyone reads app_config" ON public.app_config FOR SELECT USING (true);
CREATE POLICY "super admin manages app_config" ON public.app_config FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- user_roles
CREATE POLICY "users view own roles" ON public.user_roles FOR SELECT USING (user_id = auth.uid() OR public.is_super_admin());
CREATE POLICY "super admin manages roles" ON public.user_roles FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- company
CREATE POLICY "members view their company" ON public.company FOR SELECT USING (public.has_company_access(id));
CREATE POLICY "public reads company by slug" ON public.company FOR SELECT USING (slug IS NOT NULL AND status_cobranca <> 'cancelado');
CREATE POLICY "authenticated create company" ON public.company FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());
CREATE POLICY "owners update company" ON public.company FOR UPDATE USING (public.has_company_access(id)) WITH CHECK (public.has_company_access(id));
CREATE POLICY "super admin delete company" ON public.company FOR DELETE USING (public.is_super_admin());

-- company_user
CREATE POLICY "members view company_user" ON public.company_user FOR SELECT USING (user_id = auth.uid() OR public.has_company_access(company_id));
CREATE POLICY "members manage company_user" ON public.company_user FOR ALL USING (public.has_company_access(company_id)) WITH CHECK (public.has_company_access(company_id));

-- helper generic policy for per-company tables
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY['service_category','service','professional','customer','appointment','financial_entry','invoice_simulated'])
  LOOP
    EXECUTE format('CREATE POLICY "members manage %I" ON public.%I FOR ALL USING (public.has_company_access(company_id)) WITH CHECK (public.has_company_access(company_id));', t, t);
  END LOOP;
END $$;

-- professional_service via join
CREATE POLICY "members manage prof_service" ON public.professional_service FOR ALL
USING (EXISTS (SELECT 1 FROM public.professional p WHERE p.id = professional_id AND public.has_company_access(p.company_id)))
WITH CHECK (EXISTS (SELECT 1 FROM public.professional p WHERE p.id = professional_id AND public.has_company_access(p.company_id)));

-- Public booking: anyone can read active services/professionals of any company with slug
CREATE POLICY "public reads active services" ON public.service FOR SELECT USING (
  active = true AND EXISTS (SELECT 1 FROM public.company c WHERE c.id = company_id AND c.slug IS NOT NULL AND c.status_cobranca <> 'cancelado')
);
CREATE POLICY "public reads active professionals" ON public.professional FOR SELECT USING (
  active = true AND EXISTS (SELECT 1 FROM public.company c WHERE c.id = company_id AND c.slug IS NOT NULL AND c.status_cobranca <> 'cancelado')
);
CREATE POLICY "public reads service_category" ON public.service_category FOR SELECT USING (
  active = true AND EXISTS (SELECT 1 FROM public.company c WHERE c.id = company_id AND c.slug IS NOT NULL AND c.status_cobranca <> 'cancelado')
);
CREATE POLICY "public reads prof_service" ON public.professional_service FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.professional p JOIN public.company c ON c.id = p.company_id WHERE p.id = professional_id AND c.slug IS NOT NULL)
);
-- Public booking can insert customer + appointment
CREATE POLICY "public creates customer for booking" ON public.customer FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.company c WHERE c.id = company_id AND c.slug IS NOT NULL AND c.status_cobranca <> 'cancelado')
);
CREATE POLICY "public creates appointment for booking" ON public.appointment FOR INSERT WITH CHECK (
  source = 'online' AND EXISTS (SELECT 1 FROM public.company c WHERE c.id = company_id AND c.slug IS NOT NULL AND c.status_cobranca <> 'cancelado')
);

-- ============ SEED ============
INSERT INTO public.app_config (app_name, super_admin_emails)
VALUES ('BarbeiroPro AI', ARRAY['luis.bedinot@gmail.com']);

-- ===== 20260523153119_cdbd0fed-f314-43b2-8ff8-cc66ef2ce8bc.sql =====
-- 1. Reset super_admin_emails default to empty
ALTER TABLE public.app_config ALTER COLUMN super_admin_emails SET DEFAULT ARRAY[]::text[];
UPDATE public.app_config SET super_admin_emails = ARRAY[]::text[];

-- 2. Ensure exactly one app_config row exists
INSERT INTO public.app_config (app_name, super_admin_emails)
SELECT 'BarbeiroPro AI', ARRAY[]::text[]
WHERE NOT EXISTS (SELECT 1 FROM public.app_config);

-- 3. RPC: claim super admin if list is empty
CREATE OR REPLACE FUNCTION public.claim_super_admin_if_empty()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _email text;
  _current text[];
BEGIN
  SELECT lower(email) INTO _email FROM auth.users WHERE id = auth.uid();
  IF _email IS NULL THEN
    RETURN false;
  END IF;

  -- Ensure row exists
  INSERT INTO public.app_config (app_name, super_admin_emails)
  SELECT 'BarbeiroPro AI', ARRAY[]::text[]
  WHERE NOT EXISTS (SELECT 1 FROM public.app_config);

  SELECT super_admin_emails INTO _current FROM public.app_config LIMIT 1;

  IF _current IS NULL OR array_length(_current, 1) IS NULL OR array_length(_current, 1) = 0 THEN
    UPDATE public.app_config SET super_admin_emails = ARRAY[_email], updated_at = now();
    -- Also insert into user_roles for consistency
    INSERT INTO public.user_roles (user_id, role)
    VALUES (auth.uid(), 'super_admin')
    ON CONFLICT DO NOTHING;
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_super_admin_if_empty() TO authenticated;
-- ===== 20260523154114_f4b4d87c-e14e-41d2-aae5-ed1f6bdf6e1d.sql =====
ALTER TABLE public.company_user
  ADD COLUMN IF NOT EXISTS convite_token text UNIQUE,
  ADD COLUMN IF NOT EXISTS convite_aceito boolean NOT NULL DEFAULT false,
  ALTER COLUMN user_id DROP NOT NULL;
-- ===== 20260523154330_ecaa6e29-09c0-48da-803e-38a836770f3a.sql =====
ALTER TABLE public.professional_service
  ADD COLUMN IF NOT EXISTS commission_type text,
  ADD COLUMN IF NOT EXISTS commission_value numeric;
-- ===== 20260528153908_048c32f5-3639-4a7a-9dd6-b3b682dfba35.sql =====

-- 1) FIX: app_config public read (expõe super_admin_emails)
DROP POLICY IF EXISTS "anyone reads app_config" ON public.app_config;
-- (a política "super admin manages app_config" continua existindo)

-- 2) FIX: company billing public read
DROP POLICY IF EXISTS "public reads company by slug" ON public.company;

DROP VIEW IF EXISTS public.company_public;
CREATE VIEW public.company_public
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  c.id,
  c.name,
  c.nome_fantasia,
  c.slug,
  c.logo_url,
  c.primary_color,
  c.whatsapp,
  c.endereco,
  c.business_hours
FROM public.company c
WHERE c.slug IS NOT NULL
  AND c.status_cobranca <> 'cancelado';

GRANT SELECT ON public.company_public TO anon, authenticated;

-- 3) FIX: professional commission public read
DROP POLICY IF EXISTS "public reads active professionals" ON public.professional;

DROP VIEW IF EXISTS public.professional_public;
CREATE VIEW public.professional_public
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  p.id,
  p.company_id,
  p.name,
  p.specialty,
  p.photo_url,
  p.active
FROM public.professional p
JOIN public.company c ON c.id = p.company_id
WHERE p.active = true
  AND c.slug IS NOT NULL
  AND c.status_cobranca <> 'cancelado';

GRANT SELECT ON public.professional_public TO anon, authenticated;

-- 4) ANTI-CONFLITO de agendamento (server-side, contra race condition)
CREATE OR REPLACE FUNCTION public.check_appointment_conflict()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _duration int;
  _end timestamptz;
  _conflict int;
BEGIN
  SELECT duration_minutes INTO _duration FROM public.service WHERE id = NEW.service_id;
  IF _duration IS NULL THEN _duration := 30; END IF;
  _end := NEW.scheduled_at + (_duration || ' minutes')::interval;

  -- Não bloquear o próprio registro em UPDATE
  IF NEW.status IN ('cancelado','faltou') THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO _conflict
  FROM public.appointment a
  LEFT JOIN public.service s ON s.id = a.service_id
  WHERE a.professional_id = NEW.professional_id
    AND a.company_id = NEW.company_id
    AND a.status NOT IN ('cancelado','faltou')
    AND (TG_OP = 'INSERT' OR a.id <> NEW.id)
    AND tstzrange(
          a.scheduled_at,
          a.scheduled_at + (COALESCE(s.duration_minutes, 30) || ' minutes')::interval,
          '[)'
        ) && tstzrange(NEW.scheduled_at, _end, '[)');

  IF _conflict > 0 THEN
    RAISE EXCEPTION 'APPOINTMENT_CONFLICT'
      USING ERRCODE = 'P0001',
            MESSAGE = 'Esse horário acabou de ser reservado, escolha outro';
  END IF;

  RETURN NEW;
END;
$$;

-- A função é chamada apenas via trigger; não deve ser executável via API
REVOKE ALL ON FUNCTION public.check_appointment_conflict() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_appointment_conflict() FROM anon;
REVOKE ALL ON FUNCTION public.check_appointment_conflict() FROM authenticated;

DROP TRIGGER IF EXISTS trg_check_appointment_conflict ON public.appointment;
CREATE TRIGGER trg_check_appointment_conflict
BEFORE INSERT OR UPDATE OF scheduled_at, professional_id, service_id, status
ON public.appointment
FOR EACH ROW EXECUTE FUNCTION public.check_appointment_conflict();

-- ===== 20260528153942_d978ed8a-7cd5-4d16-b3af-558c98c93df1.sql =====

-- Limpa abordagem anterior (views security definer)
DROP VIEW IF EXISTS public.company_public;
DROP VIEW IF EXISTS public.professional_public;

-- =======================================================================
-- COMPANY: column-level grants para anon (oculta cobrança/contato sensível)
-- =======================================================================
REVOKE SELECT ON public.company FROM anon;
GRANT SELECT (
  id, name, nome_fantasia, slug, logo_url, primary_color,
  whatsapp, endereco, business_hours
) ON public.company TO anon;

-- authenticated continua com SELECT completo (membros via RLS)
GRANT SELECT ON public.company TO authenticated;

-- Restaura política pública (filtrada por slug + não cancelado)
DROP POLICY IF EXISTS "public reads company by slug" ON public.company;
CREATE POLICY "public reads company by slug"
ON public.company
FOR SELECT
USING (slug IS NOT NULL AND status_cobranca <> 'cancelado');

-- =======================================================================
-- PROFESSIONAL: column-level grants para anon (oculta comissão)
-- =======================================================================
REVOKE SELECT ON public.professional FROM anon;
GRANT SELECT (
  id, company_id, name, specialty, photo_url, active
) ON public.professional TO anon;

GRANT SELECT ON public.professional TO authenticated;

DROP POLICY IF EXISTS "public reads active professionals" ON public.professional;
CREATE POLICY "public reads active professionals"
ON public.professional
FOR SELECT
USING (
  active = true
  AND EXISTS (
    SELECT 1 FROM public.company c
    WHERE c.id = professional.company_id
      AND c.slug IS NOT NULL
      AND c.status_cobranca <> 'cancelado'
  )
);

-- ===== 20260528154008_02bfd372-1c08-4ed8-84a7-8d806e3e745f.sql =====

-- Funções usadas SOMENTE dentro de policies/triggers: ninguém deve chamar via API
REVOKE ALL ON FUNCTION public.current_company_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_company_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- is_super_admin é usada como RPC pelo backend autenticado
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- claim_super_admin_if_empty é chamada pelo frontend autenticado (bootstrap)
REVOKE ALL ON FUNCTION public.claim_super_admin_if_empty() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_super_admin_if_empty() TO authenticated;

-- ===== 20260528155930_80e92c07-02ae-4d5e-b95b-def684ee6536.sql =====
-- Permite que a RLS policy "members view their company" (que usa has_company_access)
-- seja avaliada também para usuários anônimos no fluxo público /agendar/:slug.
-- Sem isso o PostgREST retorna 401 "permission denied for function has_company_access"
-- mesmo existindo uma policy alternativa "public reads company by slug".
GRANT EXECUTE ON FUNCTION public.has_company_access(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_company_id() TO anon, authenticated;
-- ===== 20260528160526_aac8ce5e-efd3-48ca-84af-85992e170c27.sql =====
-- Grant SELECT to anon for public booking page tables
-- RLS policies already restrict which rows/contexts are visible
GRANT SELECT ON public.company TO anon;
GRANT SELECT ON public.service TO anon;
GRANT SELECT ON public.service_category TO anon;
GRANT SELECT ON public.professional TO anon;
GRANT SELECT ON public.professional_service TO anon;
GRANT SELECT, INSERT ON public.appointment TO anon;
GRANT SELECT, INSERT ON public.customer TO anon;

-- Ensure authenticated also has needed grants (idempotent)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_category TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_service TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.appointment TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer TO authenticated;

-- Ensure helper functions are executable by anon (required by RLS policies)
GRANT EXECUTE ON FUNCTION public.has_company_access(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_company_id() TO anon, authenticated;

-- Add a policy on appointment so anon can read minimal rows for conflict detection
-- (RLS still requires this; existing policies are all has_company_access which excludes anon)
DROP POLICY IF EXISTS "public reads appointment for conflict" ON public.appointment;
CREATE POLICY "public reads appointment for conflict"
ON public.appointment
FOR SELECT
TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company c
    WHERE c.id = appointment.company_id
      AND c.slug IS NOT NULL
      AND c.status_cobranca <> 'cancelado'::status_cobranca
  )
);
-- ===== 20260528160858_3bf130a3-a0dc-40dc-be4f-94d2e16fe78b.sql =====
-- Public read for booking page (RLS still filters rows)
GRANT SELECT ON public.company TO anon, authenticated;
GRANT SELECT ON public.service TO anon, authenticated;
GRANT SELECT ON public.service_category TO anon, authenticated;
GRANT SELECT ON public.professional TO anon, authenticated;
GRANT SELECT ON public.professional_service TO anon, authenticated;
GRANT SELECT, INSERT ON public.appointment TO anon;
GRANT SELECT, INSERT ON public.customer TO anon;

-- Full CRUD for authenticated members (RLS scopes by has_company_access)
GRANT INSERT, UPDATE, DELETE ON public.company TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.service TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.service_category TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.professional TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.professional_service TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.appointment TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.customer TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_entry TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoice_simulated TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_user TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_config TO authenticated;

GRANT ALL ON public.company, public.service, public.service_category, public.professional,
  public.professional_service, public.appointment, public.customer, public.financial_entry,
  public.invoice_simulated, public.company_user, public.user_roles, public.app_config TO service_role;

-- Helper functions used inside RLS policies must be callable by both roles
GRANT EXECUTE ON FUNCTION public.has_company_access(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_company_id() TO anon, authenticated;

-- Allow anon SELECT on appointment for conflict checks (RLS restricts to valid company slug)
DROP POLICY IF EXISTS "public reads appointment for conflict" ON public.appointment;
CREATE POLICY "public reads appointment for conflict"
ON public.appointment FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company c
    WHERE c.id = appointment.company_id
      AND c.slug IS NOT NULL
      AND c.status_cobranca <> 'cancelado'::status_cobranca
  )
);
-- ===== 20260609204043_b2f55070-1479-4373-b636-cc343de8cdb4.sql =====

-- 1. Add WhatsApp instance fields to company
ALTER TABLE public.company
  ADD COLUMN IF NOT EXISTS whatsapp_instance_name text,
  ADD COLUMN IF NOT EXISTS whatsapp_connected boolean NOT NULL DEFAULT false;

-- 2. scheduled_message table
CREATE TABLE IF NOT EXISTS public.scheduled_message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES public.appointment(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('confirmacao','lembrete_24h','lembrete_2h')),
  channel text CHECK (channel IN ('whatsapp','email')),
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','enviada','falha','pulada')),
  recipient_phone text,
  recipient_email text,
  message_text text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (appointment_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_sched_msg_due
  ON public.scheduled_message (status, scheduled_for)
  WHERE status = 'pendente';
CREATE INDEX IF NOT EXISTS idx_sched_msg_appt
  ON public.scheduled_message (appointment_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduled_message TO authenticated;
GRANT ALL ON public.scheduled_message TO service_role;

ALTER TABLE public.scheduled_message ENABLE ROW LEVEL SECURITY;

CREATE POLICY "company members view scheduled_message"
  ON public.scheduled_message FOR SELECT TO authenticated
  USING (public.has_company_access(company_id));

CREATE POLICY "service role manages scheduled_message"
  ON public.scheduled_message FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE TRIGGER trg_sched_msg_updated
  BEFORE UPDATE ON public.scheduled_message
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Trigger: schedule 3 messages on appointment insert
CREATE OR REPLACE FUNCTION public.schedule_appointment_messages()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c_name text;
  c_endereco jsonb;
  endereco_txt text;
  data_fmt text;
  hora_fmt text;
  msg_conf text;
  msg_24 text;
  msg_2 text;
BEGIN
  IF NEW.status = 'cancelado' THEN RETURN NEW; END IF;

  SELECT COALESCE(nome_fantasia, name), endereco
    INTO c_name, c_endereco
    FROM public.company WHERE id = NEW.company_id;

  endereco_txt := COALESCE(
    NULLIF(trim(concat_ws(', ',
      NULLIF(c_endereco->>'logradouro',''),
      NULLIF(c_endereco->>'numero',''),
      NULLIF(c_endereco->>'bairro',''),
      NULLIF(c_endereco->>'cidade','')
    )),''),
    'consulte a barbearia'
  );

  data_fmt := to_char(NEW.scheduled_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY');
  hora_fmt := to_char(NEW.scheduled_at AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI');

  msg_conf := format(
    'Olá, %s. Seu horário em %s está confirmado: %s com %s em %s às %s. Endereço: %s.',
    NEW.customer_name, c_name, NEW.service_name, NEW.professional_name, data_fmt, hora_fmt, endereco_txt
  );
  msg_24 := format(
    'Oi %s, lembrando do seu horário amanhã em %s, %s com %s. Precisa remarcar? Responda aqui.',
    NEW.customer_name, c_name, hora_fmt, NEW.professional_name
  );
  msg_2 := format('Te esperamos em 2h, %s. %s.', NEW.customer_name, c_name);

  INSERT INTO public.scheduled_message
    (company_id, appointment_id, kind, scheduled_for, recipient_phone, message_text)
  VALUES
    (NEW.company_id, NEW.id, 'confirmacao', now(),                              NEW.customer_phone, msg_conf),
    (NEW.company_id, NEW.id, 'lembrete_24h', NEW.scheduled_at - interval '24 hours', NEW.customer_phone, msg_24),
    (NEW.company_id, NEW.id, 'lembrete_2h',  NEW.scheduled_at - interval '2 hours',  NEW.customer_phone, msg_2)
  ON CONFLICT (appointment_id, kind) DO NOTHING;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_schedule_appointment_messages ON public.appointment;
CREATE TRIGGER trg_schedule_appointment_messages
  AFTER INSERT ON public.appointment
  FOR EACH ROW EXECUTE FUNCTION public.schedule_appointment_messages();

-- 4. Trigger: skip pending messages on appointment cancellation
CREATE OR REPLACE FUNCTION public.cancel_appointment_messages()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cancelado' AND COALESCE(OLD.status,'') <> 'cancelado' THEN
    UPDATE public.scheduled_message
      SET status = 'pulada', updated_at = now()
      WHERE appointment_id = NEW.id AND status = 'pendente';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_cancel_appointment_messages ON public.appointment;
CREATE TRIGGER trg_cancel_appointment_messages
  AFTER UPDATE OF status ON public.appointment
  FOR EACH ROW EXECUTE FUNCTION public.cancel_appointment_messages();

-- ===== 20260609204909_86cf5c1d-3b61-416a-80ca-7f84bf8cd7cb.sql =====

ALTER TABLE public.company
  ADD COLUMN IF NOT EXISTS recall_dias int NOT NULL DEFAULT 30;

ALTER TABLE public.customer
  ADD COLUMN IF NOT EXISTS last_recall_at timestamptz,
  ADD COLUMN IF NOT EXISTS recovered_at timestamptz;

-- Allow 'recall' kind on scheduled_message
ALTER TABLE public.scheduled_message DROP CONSTRAINT IF EXISTS scheduled_message_kind_check;
ALTER TABLE public.scheduled_message
  ADD CONSTRAINT scheduled_message_kind_check
  CHECK (kind IN ('confirmacao','lembrete_24h','lembrete_2h','recall'));

-- Make appointment_id nullable so recall messages (not tied to one appointment) can be stored
ALTER TABLE public.scheduled_message ALTER COLUMN appointment_id DROP NOT NULL;

-- New optional customer_id ref so recall messages can point to a customer
ALTER TABLE public.scheduled_message
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customer(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_sched_msg_customer ON public.scheduled_message (customer_id);

-- Trigger: when a customer creates a new appointment within 7 days of last_recall_at, mark as recovered
CREATE OR REPLACE FUNCTION public.mark_recall_recovered()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.customer_id IS NOT NULL THEN
    UPDATE public.customer
      SET recovered_at = now()
    WHERE id = NEW.customer_id
      AND last_recall_at IS NOT NULL
      AND last_recall_at > now() - interval '7 days'
      AND (recovered_at IS NULL OR recovered_at < last_recall_at);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_mark_recall_recovered ON public.appointment;
CREATE TRIGGER trg_mark_recall_recovered
  AFTER INSERT ON public.appointment
  FOR EACH ROW EXECUTE FUNCTION public.mark_recall_recovered();

-- ===== 20260609215422_17022e0c-ee11-4100-824d-e685d3d6eb49.sql =====

CREATE OR REPLACE FUNCTION public.enforce_plan_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _plan text;
  _plans jsonb;
  _plan_cfg jsonb;
  _max int;
  _count int;
  _resource_key text;
  _resource_label text;
BEGIN
  IF TG_TABLE_NAME = 'professional' THEN
    _resource_key := 'max_profissionais'; _resource_label := 'profissionais';
  ELSIF TG_TABLE_NAME = 'service' THEN
    _resource_key := 'max_servicos'; _resource_label := 'serviços';
  ELSIF TG_TABLE_NAME = 'company_user' THEN
    _resource_key := 'max_usuarios_equipe'; _resource_label := 'usuários da equipe';
  ELSE
    RETURN NEW;
  END IF;

  SELECT plano::text INTO _plan FROM public.company WHERE id = NEW.company_id;
  SELECT (system_settings->'plans') INTO _plans FROM public.app_config LIMIT 1;
  IF _plans IS NULL OR jsonb_typeof(_plans) <> 'array' THEN RETURN NEW; END IF;

  SELECT p INTO _plan_cfg
    FROM jsonb_array_elements(_plans) p
   WHERE p->>'id' = _plan
   LIMIT 1;
  IF _plan_cfg IS NULL THEN RETURN NEW; END IF;

  _max := NULLIF(_plan_cfg->>_resource_key, '')::int;
  IF _max IS NULL OR _max <= 0 THEN RETURN NEW; END IF;

  EXECUTE format('SELECT COUNT(*) FROM public.%I WHERE company_id = $1', TG_TABLE_NAME)
    INTO _count USING NEW.company_id;

  IF _count >= _max THEN
    RAISE EXCEPTION 'Limite do plano atingido: % de % permitidos. Faça upgrade para liberar mais.', _resource_label, _max
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_plan_limit_professional ON public.professional;
CREATE TRIGGER enforce_plan_limit_professional
BEFORE INSERT ON public.professional
FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();

DROP TRIGGER IF EXISTS enforce_plan_limit_service ON public.service;
CREATE TRIGGER enforce_plan_limit_service
BEFORE INSERT ON public.service
FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();

DROP TRIGGER IF EXISTS enforce_plan_limit_company_user ON public.company_user;
CREATE TRIGGER enforce_plan_limit_company_user
BEFORE INSERT ON public.company_user
FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();

-- ===== 20260609221917_b872b6c0-1ac9-4c36-ae8c-bf324bac420b.sql =====
UPDATE public.app_config SET app_name = 'Barb Zap';

-- ===== 20260610160000_fix_cancel_appointment_trigger.sql =====
-- Corrige trigger que quebrava QUALQUER update de status no appointment.
CREATE OR REPLACE FUNCTION public.cancel_appointment_messages()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('cancelado', 'nao_compareceu')
     AND (OLD.status IS NULL OR OLD.status NOT IN ('cancelado', 'nao_compareceu')) THEN
    UPDATE public.scheduled_message
      SET status = 'pulada', updated_at = now()
      WHERE appointment_id = NEW.id AND status = 'pendente';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_appointment_by_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _appt public.appointment%ROWTYPE;
BEGIN
  SELECT * INTO _appt FROM public.appointment WHERE confirmation_token = p_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado';
  END IF;
  IF _appt.status IN ('cancelado', 'nao_compareceu') THEN
    RAISE EXCEPTION 'Este agendamento foi cancelado';
  END IF;
  IF _appt.status IN ('confirmado', 'concluido', 'em_andamento') THEN
    RETURN jsonb_build_object('alreadyConfirmed', true, 'status', _appt.status::text);
  END IF;
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE public.appointment SET status = 'confirmado' WHERE id = _appt.id AND status = 'agendado';
  PERFORM set_config('session_replication_role', 'origin', true);
  IF NOT FOUND THEN
    SELECT * INTO _appt FROM public.appointment WHERE id = _appt.id;
    RETURN jsonb_build_object('alreadyConfirmed', true, 'status', _appt.status::text);
  END IF;
  RETURN jsonb_build_object('alreadyConfirmed', false, 'status', 'confirmado');
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_appointment_by_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_appointment_by_token(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.confirm_appointment_by_token(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.confirm_appointment_by_token(uuid) TO authenticated;
