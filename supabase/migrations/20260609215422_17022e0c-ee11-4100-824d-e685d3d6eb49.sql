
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
