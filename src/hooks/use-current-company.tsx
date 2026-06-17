import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./use-auth";
import { useCompanyContext } from "./use-company-context";

export function useCurrentCompany() {
  const { user } = useAuth();
  const { selectedCompanyId } = useCompanyContext();

  return useQuery({
    queryKey: ["current-company", user?.id, selectedCompanyId],
    enabled: !!user && !!selectedCompanyId,
    queryFn: async () => {
      const { data: company, error } = await supabase
        .from("company")
        .select("*")
        .eq("id", selectedCompanyId!)
        .maybeSingle();
      if (error) throw error;
      if (!company) return null;

      const { data: cu } = await supabase
        .from("company_user")
        .select("role")
        .eq("company_id", selectedCompanyId!)
        .eq("user_id", user!.id)
        .eq("ativo", true)
        .maybeSingle();

      const role = cu?.role ?? (company.created_by === user!.id ? "owner" : null);

      return { ...company, role };
    },
  });
}
