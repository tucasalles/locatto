import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listUserCompanies } from "@/lib/company.functions";
import { useAuth } from "./use-auth";

const STORAGE_KEY = "locatto-selected-company";

export type UserCompany = {
  id: string;
  name: string;
  nome_fantasia: string | null;
  slug: string | null;
  parent_company_id: string | null;
  onboarding_concluido: boolean;
  plano: string | null;
  status_cobranca: string | null;
};

type CompanyContextValue = {
  companies: UserCompany[];
  selectedCompanyId: string | null;
  switchCompany: (id: string) => void;
  isLoading: boolean;
  refetchCompanies: () => void;
};

const CompanyContext = createContext<CompanyContextValue | null>(null);

export function CompanyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const listFn = useServerFn(listUserCompanies);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(STORAGE_KEY);
  });

  const { data: companies = [], isLoading, refetch } = useQuery({
    queryKey: ["user-companies", user?.id],
    enabled: !!user,
    queryFn: () => listFn() as Promise<UserCompany[]>,
  });

  useEffect(() => {
    if (!companies.length) return;
    const valid = selectedCompanyId && companies.some((c) => c.id === selectedCompanyId);
    if (!valid) {
      const next = companies[0].id;
      setSelectedCompanyId(next);
      localStorage.setItem(STORAGE_KEY, next);
    }
  }, [companies, selectedCompanyId]);

  const switchCompany = useCallback(
    (id: string) => {
      setSelectedCompanyId(id);
      localStorage.setItem(STORAGE_KEY, id);
      qc.invalidateQueries({ queryKey: ["current-company"] });
      qc.invalidateQueries({ queryKey: ["plan-limits"] });
      qc.invalidateQueries({ queryKey: ["plan-counts"] });
    },
    [qc],
  );

  const value = useMemo(
    () => ({
      companies,
      selectedCompanyId,
      switchCompany,
      isLoading,
      refetchCompanies: () => void refetch(),
    }),
    [companies, selectedCompanyId, switchCompany, isLoading, refetch],
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompanyContext() {
  const ctx = useContext(CompanyContext);
  if (!ctx) throw new Error("useCompanyContext must be used within CompanyProvider");
  return ctx;
}
