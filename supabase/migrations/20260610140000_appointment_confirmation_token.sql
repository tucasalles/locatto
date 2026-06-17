-- Token público para o cliente confirmar o agendamento via link
ALTER TABLE public.appointment
  ADD COLUMN IF NOT EXISTS confirmation_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointment_confirmation_token
  ON public.appointment (confirmation_token);

-- Mensagens com link de confirmação (status inicia como agendado)
CREATE OR REPLACE FUNCTION public.schedule_appointment_messages()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c_name text;
  c_endereco jsonb;
  endereco_txt text;
  data_fmt text;
  hora_fmt text;
  base_url text;
  confirm_link text;
  msg_conf text;
  msg_24 text;
  msg_2 text;
  cust_email text;
BEGIN
  IF NEW.status IN ('cancelado', 'nao_compareceu') THEN RETURN NEW; END IF;

  SELECT COALESCE(nome_fantasia, name), endereco
    INTO c_name, c_endereco
    FROM public.company WHERE id = NEW.company_id;

  SELECT NULLIF(trim(email), '')
    INTO cust_email
    FROM public.customer
    WHERE id = NEW.customer_id;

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

  SELECT COALESCE(NULLIF(trim(system_settings->>'public_base_url'), ''), 'http://localhost:5173')
    INTO base_url
    FROM public.app_config
    LIMIT 1;

  base_url := rtrim(base_url, '/');
  confirm_link := base_url || '/confirmar/' || NEW.confirmation_token::text;

  msg_conf := format(
    E'Olá, %s! Você tem um agendamento em %s:\n\n📅 %s às %s\n✂️ %s com %s\n📍 %s\n\nConfirme seu horário clicando no link:\n%s',
    COALESCE(NEW.customer_name, 'cliente'),
    c_name,
    data_fmt,
    hora_fmt,
    COALESCE(NEW.service_name, 'serviço'),
    COALESCE(NEW.professional_name, 'profissional'),
    endereco_txt,
    confirm_link
  );

  msg_24 := format(
    'Oi %s, lembrando do seu horário amanhã em %s, %s com %s. Precisa remarcar? Responda aqui.',
    COALESCE(NEW.customer_name, ''), c_name, hora_fmt, COALESCE(NEW.professional_name, '')
  );
  msg_2 := format('Te esperamos em 2h, %s. %s.', COALESCE(NEW.customer_name, ''), c_name);

  INSERT INTO public.scheduled_message
    (company_id, appointment_id, kind, scheduled_for, recipient_phone, recipient_email, message_text)
  VALUES
    (NEW.company_id, NEW.id, 'confirmacao', now(), NEW.customer_phone, cust_email, msg_conf),
    (NEW.company_id, NEW.id, 'lembrete_24h', NEW.scheduled_at - interval '24 hours', NEW.customer_phone, cust_email, msg_24),
    (NEW.company_id, NEW.id, 'lembrete_2h',  NEW.scheduled_at - interval '2 hours',  NEW.customer_phone, cust_email, msg_2)
  ON CONFLICT (appointment_id, kind) DO UPDATE SET
    scheduled_for = EXCLUDED.scheduled_for,
    recipient_phone = EXCLUDED.recipient_phone,
    recipient_email = EXCLUDED.recipient_email,
    message_text = EXCLUDED.message_text,
    status = 'pendente',
    updated_at = now();

  RETURN NEW;
END $$;
