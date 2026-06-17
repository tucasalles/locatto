-- Corrige lembretes 24h/2h: texto "hoje"/"amanhã" dinâmico e não envia lembretes já vencidos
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
  appt_date date;
  now_br date;
  day_label text;
  reminder_24 timestamptz;
  reminder_2 timestamptz;
  status_24 text;
  status_2 text;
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
  appt_date := (NEW.scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date;
  now_br := (now() AT TIME ZONE 'America/Sao_Paulo')::date;

  IF appt_date = now_br THEN
    day_label := 'hoje';
  ELSIF appt_date = now_br + 1 THEN
    day_label := 'amanhã';
  ELSE
    day_label := data_fmt;
  END IF;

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
    'Oi %s, lembrando do seu horário %s em %s, %s com %s. Precisa remarcar? Responda aqui.',
    COALESCE(NEW.customer_name, ''), day_label, c_name, hora_fmt, COALESCE(NEW.professional_name, '')
  );
  msg_2 := format('Te esperamos em 2h, %s. %s.', COALESCE(NEW.customer_name, ''), c_name);

  reminder_24 := NEW.scheduled_at - interval '24 hours';
  reminder_2 := NEW.scheduled_at - interval '2 hours';
  status_24 := CASE WHEN reminder_24 > now() THEN 'pendente' ELSE 'pulada' END;
  status_2 := CASE WHEN reminder_2 > now() THEN 'pendente' ELSE 'pulada' END;

  INSERT INTO public.scheduled_message
    (company_id, appointment_id, kind, scheduled_for, recipient_phone, recipient_email, message_text, status)
  VALUES
    (NEW.company_id, NEW.id, 'confirmacao', now(), NEW.customer_phone, cust_email, msg_conf, 'pendente')
  ON CONFLICT (appointment_id, kind) DO UPDATE SET
    scheduled_for = EXCLUDED.scheduled_for,
    recipient_phone = EXCLUDED.recipient_phone,
    recipient_email = EXCLUDED.recipient_email,
    message_text = EXCLUDED.message_text,
    status = 'pendente',
    updated_at = now();

  INSERT INTO public.scheduled_message
    (company_id, appointment_id, kind, scheduled_for, recipient_phone, recipient_email, message_text, status)
  VALUES
    (
      NEW.company_id, NEW.id, 'lembrete_24h',
      CASE WHEN status_24 = 'pendente' THEN reminder_24 ELSE now() END,
      NEW.customer_phone, cust_email, msg_24, status_24
    )
  ON CONFLICT (appointment_id, kind) DO UPDATE SET
    scheduled_for = EXCLUDED.scheduled_for,
    recipient_phone = EXCLUDED.recipient_phone,
    recipient_email = EXCLUDED.recipient_email,
    message_text = EXCLUDED.message_text,
    status = EXCLUDED.status,
    updated_at = now();

  INSERT INTO public.scheduled_message
    (company_id, appointment_id, kind, scheduled_for, recipient_phone, recipient_email, message_text, status)
  VALUES
    (
      NEW.company_id, NEW.id, 'lembrete_2h',
      CASE WHEN status_2 = 'pendente' THEN reminder_2 ELSE now() END,
      NEW.customer_phone, cust_email, msg_2, status_2
    )
  ON CONFLICT (appointment_id, kind) DO UPDATE SET
    scheduled_for = EXCLUDED.scheduled_for,
    recipient_phone = EXCLUDED.recipient_phone,
    recipient_email = EXCLUDED.recipient_email,
    message_text = EXCLUDED.message_text,
    status = EXCLUDED.status,
    updated_at = now();

  RETURN NEW;
END $$;

-- Lembretes 24h/2h pendentes com horário já passado (agendamentos de curto prazo)
UPDATE public.scheduled_message sm
SET status = 'pulada', updated_at = now()
FROM public.appointment a
WHERE sm.appointment_id = a.id
  AND sm.kind = 'lembrete_24h'
  AND sm.status = 'pendente'
  AND a.scheduled_at - interval '24 hours' <= now();

UPDATE public.scheduled_message sm
SET status = 'pulada', updated_at = now()
FROM public.appointment a
WHERE sm.appointment_id = a.id
  AND sm.kind = 'lembrete_2h'
  AND sm.status = 'pendente'
  AND a.scheduled_at - interval '2 hours' <= now();
