import { createFileRoute, Outlet, Link } from "@tanstack/react-router";
import { useState } from "react";
import { SidebarDemo, DemoSidebarNav } from "@/components/sidebar-demo";
import { MobileTopBar } from "@/components/mobile-top-bar";
import { Sparkles } from "lucide-react";

export const Route = createFileRoute("/demo")({ component: DemoLayout });

function DemoLayout() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: "var(--surface)" }}>
      <SidebarDemo />
      <div className="flex-1 flex flex-col min-w-0">
        <MobileTopBar
          title="Barbearia Excellence"
          subtitle="Demonstração"
          menuOpen={menuOpen}
          onMenuOpenChange={setMenuOpen}
          sidebar={<DemoSidebarNav onNavigate={() => setMenuOpen(false)} />}
        />
        <div className="bg-amber-400 text-amber-950 text-xs sm:text-sm px-3 sm:px-4 py-2 flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3 text-center sm:text-left">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Modo demonstração com dados fictícios.</span>
          </div>
          <Link to="/entrar" search={{ tab: "signup" }} className="underline font-semibold whitespace-nowrap">
            Criar minha conta grátis →
          </Link>
        </div>
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
