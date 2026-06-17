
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
