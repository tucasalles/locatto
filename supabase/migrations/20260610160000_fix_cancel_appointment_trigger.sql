-- Corrige trigger que quebrava QUALQUER update de status no appointment.
-- COALESCE(OLD.status, '') força cast de '' para appointment_status → erro de enum vazio.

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

-- Confirmação pública via link (service role / anon com token)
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

  UPDATE public.appointment
    SET status = 'confirmado'
    WHERE id = _appt.id AND status = 'agendado';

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
