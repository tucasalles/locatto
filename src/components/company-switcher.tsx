import { Link } from "@tanstack/react-router";
import { Building2, Check, ChevronsUpDown, Plus } from "lucide-react";
import { useCompanyContext } from "@/hooks/use-company-context";
import { usePlanLimits } from "@/hooks/use-plan-limits";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function CompanySwitcher({ compact }: { compact?: boolean }) {
  const { companies, selectedCompanyId, switchCompany } = useCompanyContext();
  const { hasFeature } = usePlanLimits();
  const multi = hasFeature("multi_unidade");
  const current = companies.find((c) => c.id === selectedCompanyId);
  const label = current?.nome_fantasia || current?.name || "Barbearia";

  if (companies.length <= 1 && !multi) {
    return (
      <div className="px-3 py-2">
        <p className="text-sm font-semibold truncate text-white">{label}</p>
        <p className="text-[10px] uppercase tracking-wider text-white/50">Painel</p>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={`w-full justify-between text-white hover:bg-white/10 hover:text-white h-auto ${
            compact ? "px-3 py-2" : "px-4 py-3"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 text-left">
            <Building2 className="w-4 h-4 shrink-0 opacity-70" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{label}</p>
              <p className="text-[10px] uppercase tracking-wider text-white/50">
                {companies.length > 1 ? `${companies.length} unidades` : "Painel"}
              </p>
            </div>
          </div>
          <ChevronsUpDown className="w-4 h-4 shrink-0 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Suas unidades</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {companies.map((c) => (
          <DropdownMenuItem
            key={c.id}
            onClick={() => switchCompany(c.id)}
            className="flex items-center justify-between gap-2"
          >
            <span className="truncate">{c.nome_fantasia || c.name}</span>
            {c.id === selectedCompanyId && <Check className="w-4 h-4 shrink-0 text-[var(--brand)]" />}
          </DropdownMenuItem>
        ))}
        {multi && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/app/unidades" className="flex items-center gap-2 cursor-pointer">
                <Plus className="w-4 h-4" />
                Nova unidade
              </Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
