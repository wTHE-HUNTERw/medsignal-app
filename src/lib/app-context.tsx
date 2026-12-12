import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { ApiError, demoMode, read, type Profile } from "@/lib/api";
import { restoreSession, saveSession, type Session } from "@/lib/session";
import { guideNavigation } from "./guide-session";

type AppState = {
  session: Session | null;
  ready: boolean;
  demo: boolean;
  changeSession: (value: Session | null) => void;
  navigate: (path: string) => void;
};
const AppContext = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    setSession(restoreSession());
    setReady(true);
  }, []);

  const navigate = useCallback(
    (next: string) => {
      guideNavigation(next);
      router.history.push(next);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.getElementById("main")?.focus({ preventScroll: true }));
    },
    [router],
  );

  const changeSession = useCallback((value: Session | null) => {
    saveSession(value);
    setSession(value);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = () =>
      void demoMode(controller.signal)
        .then((result) => setDemo(result.mode === "demo"))
        .catch(() => {
          if (!controller.signal.aborted && attempts < 5)
            retry = setTimeout(check, Math.min(30000, 2200 * 2 ** attempts++));
        });
    check();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, []);

  const storedToken = session?.token;
  useEffect(() => {
    if (!storedToken) return;
    const controller = new AbortController();
    void read<Profile>("/session", { token: storedToken }, controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) changeSession({ ...profile, token: storedToken });
      })
      .catch((error) => {
        if (!controller.signal.aborted && error instanceof ApiError && error.status === 401)
          changeSession(null);
      });
    return () => controller.abort();
  }, [storedToken, changeSession]);

  return (
    <AppContext.Provider value={{ session, ready, demo, changeSession, navigate }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

// Views read tab-scoped storage while rendering, so they mount only after hydration.
export function ClientView({ children }: { children: ReactNode }) {
  return useApp().ready ? <>{children}</> : null;
}
