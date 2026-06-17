-- Permite super admin alterar plano e cobrança de qualquer barbearia
DROP POLICY IF EXISTS "super admin update company" ON public.company;
CREATE POLICY "super admin update company"
ON public.company
FOR UPDATE
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());
