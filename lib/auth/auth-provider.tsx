"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getDemoSession, signOutDemoAccount, subscribeDemoAuth, type DemoUser } from "@/lib/demo-auth";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  provider: "supabase" | "demo";
};

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  mode: "supabase" | "demo";
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function fromDemoUser(user: DemoUser): AuthUser {
  return { id: user.id, name: user.name, email: user.email, provider: "demo" };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const mode = isSupabaseConfigured && supabase ? "supabase" : "demo";

  async function refresh() {
    setLoading(true);
    if (!isSupabaseConfigured || !supabase) {
      const demoUser = getDemoSession();
      setUser(demoUser ? fromDemoUser(demoUser) : null);
      setLoading(false);
      return;
    }

    const { data } = await supabase.auth.getSession();
    const sessionUser = data.session?.user;
    setUser(
      sessionUser
        ? {
            id: sessionUser.id,
            name: sessionUser.user_metadata?.display_name || sessionUser.user_metadata?.full_name || sessionUser.email?.split("@")[0] || "Roaster",
            email: sessionUser.email ?? "",
            provider: "supabase",
          }
        : null,
    );
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      await refresh();
    };
    hydrate();

    if (!isSupabaseConfigured || !supabase) {
      const stop = subscribeDemoAuth((nextUser) => {
        if (!active) return;
        setUser(nextUser ? fromDemoUser(nextUser) : null);
        setLoading(false);
      });
      return () => {
        active = false;
        stop();
      };
    }

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const sessionUser = session?.user;
      setUser(
        sessionUser
          ? {
              id: sessionUser.id,
              name: sessionUser.user_metadata?.display_name || sessionUser.user_metadata?.full_name || sessionUser.email?.split("@")[0] || "Roaster",
              email: sessionUser.email ?? "",
              provider: "supabase",
            }
          : null,
      );
      setLoading(false);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      mode,
      refresh,
      signOut: async () => {
        if (!isSupabaseConfigured || !supabase) {
          signOutDemoAccount();
          setUser(null);
          return;
        }
        await supabase.auth.signOut();
        setUser(null);
      },
    }),
    [loading, mode, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
