import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

const COMPANY_STORAGE_KEY = "locatto-selected-company";

function isProtectedPath(path: string) {
  return path.startsWith("/app") || path.startsWith("/master");
}

async function clearAuthSession(queryClient: ReturnType<typeof useQueryClient>) {
  localStorage.removeItem(COMPANY_STORAGE_KEY);
  queryClient.clear();
}

interface AuthCtx {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isSuperAdmin: boolean;
  signOut: () => Promise<void>;
  refreshRoles: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null,
  session: null,
  loading: true,
  isSuperAdmin: false,
  signOut: async () => {},
  refreshRoles: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const redirectToSignIn = () => {
    const path = window.location.pathname;
    if (!isProtectedPath(path)) return;
    void navigate({ to: "/entrar", search: { tab: "signin" }, replace: true });
  };

  const computeRoles = async (s: Session | null) => {
    if (!s?.user) {
      setIsSuperAdmin(false);
      return;
    }
    // Try to claim super admin if list is empty (first user ever)
    try {
      await supabase.rpc("claim_super_admin_if_empty");
    } catch {}
    // Check via app_config.super_admin_emails OR user_roles
    const { data: cfg } = await supabase.from("app_config").select("super_admin_emails").maybeSingle();
    const emails = (cfg?.super_admin_emails ?? []).map((e: string) => e.toLowerCase());
    const email = (s.user.email ?? "").toLowerCase();
    if (emails.includes(email)) {
      setIsSuperAdmin(true);
      return;
    }
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", s.user.id);
    setIsSuperAdmin(!!roles?.some((r) => r.role === "super_admin"));
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setLoading(false);
      if (!s?.user) {
        setIsSuperAdmin(false);
        if (event === "SIGNED_OUT") {
          void clearAuthSession(queryClient);
          redirectToSignIn();
        }
        return;
      }
      setTimeout(() => { void computeRoles(s); }, 0);
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
      if (!data.session?.user) {
        setIsSuperAdmin(false);
        return;
      }
      void computeRoles(data.session);
    });
    return () => subscription.unsubscribe();
  }, [queryClient, navigate]);

  return (
    <Ctx.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading,
        isSuperAdmin,
        signOut: async () => {
          await clearAuthSession(queryClient);
          await supabase.auth.signOut();
          redirectToSignIn();
        },
        refreshRoles: () => computeRoles(session),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
