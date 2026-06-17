-- Rede multi-unidade: filiais apontam para a empresa matriz
ALTER TABLE public.company
  ADD COLUMN IF NOT EXISTS parent_company_id uuid REFERENCES public.company(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_company_parent ON public.company (parent_company_id);
