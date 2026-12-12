import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "@/components/SiteChrome";
import { COLOR_SCHEME_STORAGE_KEY } from "@/lib/theme";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;
const originalMatchMedia = window.matchMedia;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", {
    writable: true,
    configurable: true,
    value: height,
  });
}

function mockSystemColorScheme(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      get matches() {
        return query.includes("prefers-color-scheme: dark") ? dark : false;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === "function") {
          listeners.add(listener as (event: MediaQueryListEvent) => void);
        }
      },
      removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        if (typeof listener === "function") {
          listeners.delete(listener as (event: MediaQueryListEvent) => void);
        }
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });

  return {
    setDark(next: boolean) {
      dark = next;
      const event = { matches: next, media: "(prefers-color-scheme: dark)" } as MediaQueryListEvent;
      act(() => {
        for (const listener of listeners) {
          listener(event);
        }
      });
    },
  };
}

function mount(element: ReactNode) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "color-scheme";
    meta.content = "light dark";
    document.head.appendChild(meta);
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });
  return container;
}

function findThemeButton(rootEl: HTMLElement): HTMLButtonElement {
  const button = rootEl.querySelector<HTMLButtonElement>(
    'button[aria-label="Cambiar a modo oscuro"], button[aria-label="Cambiar a modo claro"]',
  );
  if (!button) throw new Error("Expected theme toggle button in SiteHeader");
  return button;
}

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
  }
  container?.remove();
  root = null;
  container = null;
  setViewport(1024, 768);
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  document.querySelector('meta[name="color-scheme"]')?.remove();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: originalMatchMedia,
  });
  vi.clearAllMocks();
});

describe("Dark mode toggle and persistence", () => {
  it("renders the theme toggle button in both desktop and mobile headers", () => {
    mockSystemColorScheme(false);
    setViewport(1280, 800);
    const desktopRoot = mount(<SiteHeader path="/" session={null} onNavigate={vi.fn()} />);
    expect(findThemeButton(desktopRoot).getAttribute("aria-label")).toBe("Cambiar a modo oscuro");

    act(() => {
      root?.unmount();
    });
    container?.remove();

    setViewport(375, 667);
    const mobileRoot = mount(<SiteHeader path="/" session={null} onNavigate={vi.fn()} />);
    expect(findThemeButton(mobileRoot).getAttribute("aria-label")).toBe("Cambiar a modo oscuro");
  });

  it("toggles dark mode on click, updates meta and localStorage, and reverts to system on second click", () => {
    mockSystemColorScheme(false);
    const rootEl = mount(<SiteHeader path="/" session={null} onNavigate={vi.fn()} />);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

    let button = findThemeButton(rootEl);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(meta?.content).toBe("light dark");
    expect(button.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      button.click();
    });

    button = findThemeButton(rootEl);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(meta?.content).toBe("dark");
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe("dark");
    expect(button.getAttribute("aria-label")).toBe("Cambiar a modo claro");
    expect(button.getAttribute("aria-pressed")).toBe("true");

    act(() => {
      button.click();
    });

    button = findThemeButton(rootEl);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(meta?.content).toBe("light dark");
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
    expect(button.getAttribute("aria-label")).toBe("Cambiar a modo oscuro");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("defaults to prefers-color-scheme: dark and keeps explicit light override across system changes", () => {
    const media = mockSystemColorScheme(true);
    const rootEl = mount(<SiteHeader path="/" session={null} onNavigate={vi.fn()} />);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

    let button = findThemeButton(rootEl);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(meta?.content).toBe("light dark");
    expect(button.getAttribute("aria-pressed")).toBe("true");

    act(() => {
      button.click();
    });

    button = findThemeButton(rootEl);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe("light");
    expect(meta?.content).toBe("light");
    expect(button.getAttribute("aria-pressed")).toBe("false");

    // OS shifts to light and back to dark; stored override must not be deleted.
    media.setDark(false);
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe("light");
    media.setDark(true);
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("syncs theme across storage events", () => {
    mockSystemColorScheme(false);
    const rootEl = mount(<SiteHeader path="/" session={null} onNavigate={vi.fn()} />);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

    window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, "dark");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: COLOR_SCHEME_STORAGE_KEY,
          newValue: "dark",
        }),
      );
    });

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(meta?.content).toBe("dark");
    expect(findThemeButton(rootEl).getAttribute("aria-pressed")).toBe("true");
  });
});
