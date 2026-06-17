import { Link, useLocation } from "@tanstack/react-router";
import {
  LayoutDashboard, CalendarDays, Users, Scissors, UserCog, DollarSign,
  Briefcase, BarChart3, Sparkles, Settings, LogOut, Shield, Building2, LifeBuoy,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { usePlanLimits } from "@/hooks/use-plan-limits";
import { CompanySwitcher } from "@/components/company-switcher";
import { brandLogo } from "@/lib/brand";
import { SALES_WHATSAPP } from "@/lib/site-meta";
import { toWhatsAppDigits } from "@/lib/format";

const SUPPORT_WHATSAPP_URL = `https://wa.me/${toWhatsAppDigits(SALES_WHATSAPP)}?text=${encodeURIComponent(
  "Olá! Preciso de suporte com o Locatto.",
)}`;

const GROUPS = [
  {
    label: "Principal",
    items: [
      { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { to: "/app/agenda", label: "Agenda", icon: CalendarDays },
      { to: "/app/clientes", label: "Clientes", icon: Users },
      { to: "/app/servicos", label: "Serviços", icon: Scissors },
      { to: "/app/profissionais", label: "Profissionais", icon: UserCog },
    ],
  },
  {
    label: "Operacional",
    items: [
      { to: "/app/financeiro", label: "Financeiro", icon: DollarSign },
      { to: "/app/relatorios", label: "Relatórios", icon: BarChart3 },
      { to: "/app/aigrowth", label: "AI Growth", icon: Sparkles, badge: "IA" },
    ],
  },
  {
    label: "Gestão",
    items: [
      { to: "/app/equipe", label: "Equipe", icon: Briefcase },
      { to: "/app/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];

export function TenantSidebarNav({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
  const location = useLocation();
  const { signOut, isSuperAdmin } = useAuth();
  const { hasFeature } = usePlanLimits();
  const showUnits = hasFeature("multi_unidade");

  const groups = GROUPS.map((g) => {
    if (g.label !== "Gestão" || !showUnits) return g;
    return {
      ...g,
      items: [
        ...g.items,
        { to: "/app/unidades", label: "Unidades", icon: Building2 },
      ],
    };
  });

  return (
    <div
      className="h-full flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--sidebar-bg)", color: "var(--sidebar-bg-foreground)" }}
    >
      <div className="px-2 py-3 border-b border-white/10 space-y-2">
        <img src={brandLogo} alt="Locatto" className="h-9 w-auto max-w-full object-contain px-2" />
        <CompanySwitcher compact />
      </div>
      <nav className="flex-1 min-h-0 px-2 py-3 space-y-4 overflow-y-auto overscroll-contain">
        {groups.map((g) => (
          <div key={g.label}>
            <p className="px-3 mb-1.5 text-[10px] uppercase tracking-wider text-white/40 font-semibold">{g.label}</p>
            <div className="space-y-0.5">
              {g.items.map((it) => {
                const active = location.pathname === it.to || location.pathname.startsWith(it.to + "/");
                return (
                  <Link
                    key={it.to}
                    to={it.to as any}
                    onClick={onNavigate}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm transition ${
                      active ? "bg-white/10 text-white" : "text-white/70 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <it.icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1">{it.label}</span>
                    {(it as any).badge && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--brand)] text-white font-semibold">
                        {(it as any).badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
        {isSuperAdmin && (
          <Link
            to="/master/painel"
            onClick={onNavigate}
            className="flex items-center gap-2.5 px-3 py-2.5 mx-1 rounded-md text-sm bg-red-600/20 text-red-200 hover:bg-red-600/30"
          >
            <Shield className="w-4 h-4" /> Master Panel
          </Link>
        )}
      </nav>
      <div className="shrink-0 p-3 border-t border-white/10 safe-area-bottom space-y-0.5">
        <a
          href={SUPPORT_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onNavigate}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md text-sm text-white/70 hover:text-white hover:bg-white/5"
        >
          <LifeBuoy className="w-4 h-4 shrink-0" />
          <span className="flex-1">Suporte</span>
          <span className="text-[10px] text-white/40">{SALES_WHATSAPP}</span>
        </a>
        <button
          onClick={() => {
            onNavigate?.();
            void signOut();
          }}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md text-sm text-white/70 hover:text-white hover:bg-white/5"
        >
          <LogOut className="w-4 h-4" /> Sair
        </button>
      </div>
    </div>
  );
}

export function SidebarTenant() {
  return (
    <aside className="hidden md:flex w-60 shrink-0 min-h-screen flex-col h-screen sticky top-0">
      <TenantSidebarNav />
    </aside>
  );
}
