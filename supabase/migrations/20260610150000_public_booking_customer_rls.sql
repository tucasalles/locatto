-- Permite fluxo público de agendamento mesmo com usuário logado em outra conta
DROP POLICY IF EXISTS "public reads customer for booking" ON public.customer;
CREATE POLICY "public reads customer for booking"
ON public.customer FOR SELECT TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company c
    WHERE c.id = customer.company_id
      AND c.slug IS NOT NULL
      AND c.status_cobranca <> 'cancelado'::status_cobranca
  )
);

DROP POLICY IF EXISTS "public updates customer email for booking" ON public.customer;
CREATE POLICY "public updates customer email for booking"
ON public.customer FOR UPDATE TO anon, authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.company c
    WHERE c.id = customer.company_id
      AND c.slug IS NOT NULL
      AND c.status_cobranca <> 'cancelado'::status_cobranca
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.company c
    WHERE c.id = customer.company_id
      AND c.slug IS NOT NULL
      AND c.status_cobranca <> 'cancelado'::status_cobranca
  )
);

GRANT UPDATE (email, name) ON public.customer TO anon;
GRANT UPDATE (email, name) ON public.customer TO authenticated;
