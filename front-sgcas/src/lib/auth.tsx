"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { api, isMarkedLoggedOut, markLoggedOut } from "@/lib/api";
import type { Operador } from "@/types/sgcas";

type AuthContextValue = {
  user: Operador | null;
  loading: boolean;
  authenticated: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const publicRoutes = new Set(["/login", "/waiting-approval"]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<Operador | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (isMarkedLoggedOut()) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const currentUser = await api<Operador>("/auth/me", { skipAuthRedirect: true });
      setUser(currentUser);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let timer: number;

    if (publicRoutes.has(pathname)) {
      timer = window.setTimeout(() => {
        setLoading(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname, refresh]);

  // O voltar (botão ou gesto) pode trazer a página inteira da memória do navegador, como
  // estava e sem carregar de novo. Se a sessão terminou nesse meio-tempo (Sair em outra aba,
  // sessão vencida), a tela com nomes de pessoas reapareceria para quem estiver no computador
  // compartilhado ou com o celular. Por isso a tela logada é escondida quando vai para essa
  // memória e, na volta, só reaparece depois de a API confirmar a sessão; sem ela, vai ao login.
  useEffect(() => {
    const raiz = document.documentElement;

    const aoGuardar = (evento: PageTransitionEvent) => {
      if (evento.persisted && !publicRoutes.has(window.location.pathname)) {
        raiz.dataset.conferindoSessao = "sim";
      }
    };

    const aoVoltar = (evento: PageTransitionEvent) => {
      if (!evento.persisted || raiz.dataset.conferindoSessao !== "sim") return;
      void (async () => {
        try {
          if (isMarkedLoggedOut()) throw new Error("sessão encerrada");
          setUser(await api<Operador>("/auth/me", { skipAuthRedirect: true }));
          delete raiz.dataset.conferindoSessao;
        } catch {
          // Só uma resposta positiva da API mostra a tela de novo; qualquer outra vai ao login.
          window.location.replace("/login");
        }
      })();
    };

    window.addEventListener("pagehide", aoGuardar);
    window.addEventListener("pageshow", aoVoltar);
    return () => {
      window.removeEventListener("pagehide", aoGuardar);
      window.removeEventListener("pageshow", aoVoltar);
    };
  }, []);

  const logout = useCallback(async () => {
    let logoutUrl = "/login";

    try {
      const response = await api<{ urlDeLogout?: string; logoutUrl?: string }>("/auth/logout", {
        method: "POST",
        skipAuthRedirect: true,
      });
      logoutUrl = response.urlDeLogout ?? response.logoutUrl ?? logoutUrl;
    } finally {
      markLoggedOut();
      setUser(null);
      // `replace`, e não `href`: a tela de onde a pessoa saiu deixa o histórico, e o voltar
      // não a encontra mais.
      window.location.replace(logoutUrl);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, authenticated: Boolean(user), refresh, logout }),
    [loading, logout, refresh, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth precisa estar dentro de AuthProvider");
  }
  return context;
}

export function defaultRouteForRole(role?: string) {
  if (role === "RECEPCIONISTA") return "/recepcao";
  if (role === "VISUALIZADOR") return "/cidadaos";
  if (role === "ADMIN") return "/admin";
  return "/dashboard";
}
