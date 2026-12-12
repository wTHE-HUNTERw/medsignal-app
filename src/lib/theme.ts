import { useCallback, useEffect, useState } from "react";

export const COLOR_SCHEME_STORAGE_KEY = "color-scheme";
const THEME_CHANGE_EVENT = "medservice:theme-change";

export type StoredColorScheme = "light" | "dark";
export type ResolvedColorScheme = "light" | "dark";

// Synchronous inline script placed right after <meta name="color-scheme"> to avoid FOUC.
export const THEME_INIT_SCRIPT =
  "(function(){try{var s=localStorage.getItem('color-scheme');var m=document.querySelector('meta[name=\"color-scheme\"]');var v=s==='light'||s==='dark'?s:'light dark';if(m)m.setAttribute('content',v);var d=s==='dark'||(!s&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();";

export function getSystemColorScheme(): ResolvedColorScheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getStoredColorScheme(): StoredColorScheme | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function getEffectiveColorScheme(): ResolvedColorScheme {
  return getStoredColorScheme() ?? getSystemColorScheme();
}

export function applyColorScheme(stored: StoredColorScheme | null): ResolvedColorScheme {
  const resolved: ResolvedColorScheme = stored ?? getSystemColorScheme();
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!meta && document.head) {
      meta = document.createElement("meta");
      meta.name = "color-scheme";
      document.head.appendChild(meta);
    }
    if (meta) {
      meta.content = stored ?? "light dark";
    }
  }
  return resolved;
}

export function toggleColorScheme(): ResolvedColorScheme {
  const target: ResolvedColorScheme = getEffectiveColorScheme() === "dark" ? "light" : "dark";
  const system = getSystemColorScheme();
  const nextStored: StoredColorScheme | null = target === system ? null : target;

  if (typeof window !== "undefined") {
    try {
      if (nextStored === null) {
        window.localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, nextStored);
      }
    } catch {
      /* Storage may be unavailable; still apply the theme to the DOM below. */
    }
  }

  const resolved = applyColorScheme(nextStored);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: resolved }));
  }
  return resolved;
}

export function useColorScheme(): {
  theme: ResolvedColorScheme;
  toggle: () => void;
} {
  // Keep initial SSR/hydration state deterministic; sync real preference on mount.
  const [theme, setTheme] = useState<ResolvedColorScheme>("light");

  useEffect(() => {
    setTheme(applyColorScheme(getStoredColorScheme()));

    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const handleMediaChange = () => {
      // Never clear an explicit stored override when the OS preference shifts.
      setTheme(applyColorScheme(getStoredColorScheme()));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== COLOR_SCHEME_STORAGE_KEY && event.key !== null) return;
      setTheme(applyColorScheme(getStoredColorScheme()));
    };

    const handleThemeChange = () => {
      setTheme(getEffectiveColorScheme());
    };

    media?.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorage);
    window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange);
    return () => {
      media?.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange);
    };
  }, []);

  const toggle = useCallback(() => {
    setTheme(toggleColorScheme());
  }, []);

  return { theme, toggle };
}
