import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SidebarMaster, MasterSidebarNav } from "@/components/sidebar-master";
import { MobileTopBar } from "@/components/mobile-top-bar";

export const Route = createFileRoute("/master")({
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/entrar", search: { tab: "signin" } as any });
  },
  component: MasterLayout,
});

function MasterLayout() {
  const { isSuperAdmin, loading, user } = useAuth();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setChecking(false), 600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      void navigate({ to: "/entrar", search: { tab: "signin" }, replace: true });
    }
  }, [loading, user, navigate]);

  if (loading || checking) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Verificando acesso…</div>;
  }
  if (!user) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Saindo…</div>;
  }
  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface)]">
        <div className="text-center max-w-md p-8">
          <h1 className="text-xl font-semibold">Acesso restrito</h1>
          <p className="text-sm text-muted-foreground mt-2">
            Esta área é exclusiva para super administradores. Seu email ({user?.email}) não tem permissão.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--surface)]">
      <SidebarMaster />
      <div className="flex-1 flex flex-col min-w-0">
        <MobileTopBar
          title="Master"
          subtitle="Super Admin"
          menuOpen={menuOpen}
          onMenuOpenChange={setMenuOpen}
          sidebar={<MasterSidebarNav onNavigate={() => setMenuOpen(false)} />}
        />
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto"><Outlet /></main>
      </div>
    </div>
  );
}
