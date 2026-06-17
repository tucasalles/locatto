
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
