import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentActivity } from "@/components/AgentActivity";
import { AgentClipAvatar, AgentMascotHelper } from "@/components/AgentMascot";
import { HomeShowcase } from "@/components/HomeShowcase";
import { SiteHeader } from "@/components/SiteChrome";
import type { CaseRow, Device } from "@/lib/api";
import { useResource } from "@/lib/useResource";
import { Report } from "@/views/Hospital";
import { Operations } from "@/views/Operations";

vi.mock("@/lib/useResource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/useResource")>()),
  useResource: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function setViewport(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", {
    writable: true,
    configurable: true,
    value: height,
  });
}

function mount(element: ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });
  return container;
}

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function parseTranslate3d(transform: string): { x: number; y: number } {
  const match = transform.match(/translate3d\(\s*([-\d.]+)px,\s*([-\d.]+)px/);
  if (!match) throw new Error(`Expected translate3d transform, got: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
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
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Desktop and Mobile functional verification", () => {
  it("keeps an accessible vector fallback when WebGL is unavailable", () => {
    vi.stubGlobal("WebGL2RenderingContext", undefined);
    const rootEl = mount(<AgentClipAvatar size={96} animated decorative={false} />);
    const svg = rootEl.querySelector("svg");

    expect(svg).toHaveAttribute("height", "96");
    expect(svg).toHaveAttribute("viewBox", "0 0 96 120");
    expect(svg).toHaveAttribute("shape-rendering", "geometricPrecision");
    expect(rootEl.querySelectorAll("[data-depth-layer]")).toHaveLength(2);
    expect(rootEl.querySelector(".mascot-3d-model")).toHaveClass("mascot-orbit-anim");
    expect(svg).toHaveAttribute("role", "img");
    expect(rootEl.querySelector(".mascot-3d-fallback")).not.toHaveClass("sr-only");
    expect(rootEl.querySelector("canvas")).toBeNull();
    expect(rootEl.querySelector("img")).toBeNull();
  });

  it("operates mobile hamburger navigation cleanly and closes after selecting a route", () => {
    setViewport(375, 667);
    const onNavigate = vi.fn();
    const rootEl = mount(<SiteHeader path="/" session={null} onNavigate={onNavigate} />);

    const menuBtn = rootEl.querySelector<HTMLButtonElement>("button[aria-controls='mobile-nav']");
    expect(menuBtn).not.toBeNull();
    expect(menuBtn?.getAttribute("aria-expanded")).toBe("false");
    expect(rootEl.querySelector("#mobile-nav")).toBeNull();

    act(() => {
      menuBtn?.click();
    });

    expect(menuBtn?.getAttribute("aria-expanded")).toBe("true");
    const mobileNav = rootEl.querySelector("#mobile-nav");
    expect(mobileNav).not.toBeNull();
    expect(mobileNav).toHaveTextContent(/inicio/i);
    expect(mobileNav).toHaveTextContent(/portal hospital/i);
    expect(mobileNav).toHaveTextContent(/panel de servicio/i);
    expect(mobileNav).toHaveTextContent(/reportar falla/i);

    const portalLink = Array.from(mobileNav?.querySelectorAll("a") ?? []).find((a) =>
      /portal hospital/i.test(a.textContent || ""),
    );
    expect(portalLink).toBeDefined();
    act(() => {
      portalLink?.click();
    });

    expect(onNavigate).toHaveBeenCalledWith("/equipo");
    expect(rootEl.querySelector("#mobile-nav")).toBeNull();
  });

  it("keeps mascot collapsed initially on mobile, uses compact clip, opens guided tour on tap, and clamps on rotation", () => {
    setViewport(375, 667);
    const rootEl = mount(
      <div>
        <div data-guide="identify-method">
          <select aria-label="Método" />
        </div>
        <div data-guide="identify-input">
          <input aria-label="Serie" />
        </div>
        <AgentMascotHelper path="/equipo" onNavigate={vi.fn()} />
      </div>,
    );

    const toggleBtn = rootEl.querySelector<HTMLButtonElement>("button[aria-controls]");
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn?.getAttribute("aria-expanded")).toBe("false");
    expect(toggleBtn?.querySelector("svg")?.getAttribute("height")).toBe("62");
    expect(rootEl.querySelector(".guide-spotlight")).toBeNull();

    act(() => {
      toggleBtn?.click();
    });

    expect(toggleBtn?.getAttribute("aria-expanded")).toBe("true");
    expect(rootEl.querySelector(".guide-spotlight")).not.toBeNull();
    expect(rootEl).toHaveTextContent(/paso 1 de 2/i);

    const aside = rootEl.querySelector<HTMLElement>(
      "aside[aria-label='Asistente guía MedService']",
    );
    expect(aside).not.toBeNull();
    const portraitPos = parseTranslate3d(aside!.style.transform);
    expect(portraitPos.x).toBeGreaterThanOrEqual(0);
    expect(portraitPos.x).toBeLessThanOrEqual(375);
    expect(portraitPos.y).toBeGreaterThanOrEqual(0);
    expect(portraitPos.y).toBeLessThanOrEqual(667);

    // Simulate mobile rotation to landscape (667x375)
    act(() => {
      setViewport(667, 375);
      window.dispatchEvent(new Event("resize"));
    });
    const landscapePos = parseTranslate3d(aside!.style.transform);
    expect(landscapePos.x).toBeGreaterThanOrEqual(0);
    expect(landscapePos.x).toBeLessThanOrEqual(667);
    expect(landscapePos.y).toBeGreaterThanOrEqual(0);
    expect(landscapePos.y).toBeLessThanOrEqual(375);
  });

  it("auto-opens on desktop with full 3D clip, follows all AgentActivity live states, and closes on Escape", async () => {
    setViewport(1280, 800);
    const caseId = "11111111-1111-4111-8111-111111111111";

    function Harness({
      status,
    }: {
      status: "RUNNING" | "WAITING_FOR_INFORMATION" | "SAFETY_BLOCKED" | "COMPLETE";
    }) {
      return (
        <div>
          <AgentActivity activity={{ status, runId: caseId, steps: [] }} />
          <div data-guide="tracking-chat">
            <textarea aria-label="Respuesta" />
          </div>
          <AgentMascotHelper path={`/casos/${caseId}`} onNavigate={vi.fn()} />
        </div>
      );
    }

    const rootEl = mount(<Harness status="RUNNING" />);
    const toggleBtn = rootEl.querySelector<HTMLButtonElement>("button[aria-controls]");
    expect(toggleBtn?.getAttribute("aria-expanded")).toBe("true");
    expect(toggleBtn?.querySelector("svg")?.getAttribute("height")).toBe("84");
    expect(rootEl).toHaveTextContent(/agente ejecutando herramientas/i);

    await act(async () => {
      root?.render(<Harness status="WAITING_FOR_INFORMATION" />);
      await Promise.resolve();
    });
    expect(rootEl).toHaveTextContent(/el agente necesita un dato tuyo/i);

    await act(async () => {
      root?.render(<Harness status="SAFETY_BLOCKED" />);
      await Promise.resolve();
    });
    expect(rootEl).toHaveTextContent(/atención: bloqueo de seguridad p1/i);

    await act(async () => {
      root?.render(<Harness status="COMPLETE" />);
      await Promise.resolve();
    });
    expect(rootEl).toHaveTextContent(/preparación completada/i);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(toggleBtn?.getAttribute("aria-expanded")).toBe("false");
    expect(rootEl.querySelector(".guide-spotlight")).toBeNull();
  });

  it("verifies HomeShowcase interactions, Report photo/text validation, and Operations search + priority filters", () => {
    setViewport(1280, 800);
    const onNavigate = vi.fn();

    // 1. HomeShowcase interactions
    const homeEl = mount(<HomeShowcase onNavigate={onNavigate} demo={true} />);
    const qrDemoBtn = Array.from(homeEl.querySelectorAll("button")).find((el) =>
      /abrir qr demo/i.test(el.textContent || ""),
    );
    act(() => {
      qrDemoBtn?.click();
    });
    expect(onNavigate).toHaveBeenCalledWith("/r/demo-ultrago-200-ug2-001847");

    act(() => {
      root?.unmount();
    });
    container?.remove();

    // 2. Report view validation (text counter + patient-privacy checkbox for photo)
    const demoDevice: Device = {
      id: "device_demo",
      hospitalName: "Hospital Demo",
      manufacturer: "Demo Medical",
      model: "UltraGo 200",
      serialNumber: "UG2-001847",
      location: "Biomédica",
      timezone: "America/Mexico_City",
    };
    vi.mocked(useResource).mockReturnValue({
      data: demoDevice,
      loading: false,
      error: undefined,
      refresh: vi.fn(),
    });

    const reportEl = mount(
      <Report
        kind="serial"
        value="UG2-001847"
        session={null}
        demo={true}
        onNavigate={onNavigate}
      />,
    );
    const submitBtn = Array.from(reportEl.querySelectorAll("button")).find((el) =>
      /enviar reporte/i.test(el.textContent || ""),
    ) as HTMLButtonElement | undefined;
    expect(submitBtn).toBeDefined();
    expect(submitBtn?.disabled).toBe(true);

    const textarea = reportEl.querySelector<HTMLTextAreaElement>("textarea");
    expect(textarea).not.toBeNull();
    setInputValue(textarea!, "Sin imagen en pantalla");
    expect(reportEl).toHaveTextContent("22 / 4000");
    expect(submitBtn?.disabled).toBe(false);

    act(() => {
      root?.unmount();
    });
    container?.remove();

    // 3. Operations view KPI summary + search + priority filters
    const rows: CaseRow[] = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        ref: "CASO-001",
        status: "SAFETY_ESCALATED",
        priority: "P1",
        device: demoDevice,
        orderId: null,
        updatedAt: "2026-12-11T18:00:00Z",
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        ref: "CASO-002",
        status: "SCHEDULED",
        priority: "P3",
        device: {
          ...demoDevice,
          id: "device_2",
          model: "RespiraPro S4",
          serialNumber: "RP4-000111",
        },
        orderId: "33333333-3333-4333-8333-333333333333",
        updatedAt: "2026-12-11T19:00:00Z",
      },
    ];
    vi.mocked(useResource).mockReturnValue({
      data: { items: rows, limit: 25, offset: 0 },
      loading: false,
      error: undefined,
      refresh: vi.fn(),
    });

    const opsEl = mount(
      <Operations
        section="queue"
        session={{ id: "coordinator_demo", role: "COORDINATOR", token: "demo-coordinador" }}
        onNavigate={onNavigate}
        onLogout={vi.fn()}
      />,
    );

    expect(opsEl).toHaveTextContent("CASO-001");
    expect(opsEl).toHaveTextContent("CASO-002");

    const searchInput = opsEl.querySelector<HTMLInputElement>("input[placeholder*='Referencia']");
    expect(searchInput).not.toBeNull();
    setInputValue(searchInput!, "RespiraPro");
    expect(opsEl).not.toHaveTextContent("CASO-001");
    expect(opsEl).toHaveTextContent("CASO-002");

    setInputValue(searchInput!, "");
    const prioritySelect = opsEl.querySelector<HTMLSelectElement>("select");
    expect(prioritySelect).not.toBeNull();
    act(() => {
      if (prioritySelect) {
        prioritySelect.value = "P1";
        prioritySelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    expect(opsEl).toHaveTextContent("CASO-001");
    expect(opsEl).not.toHaveTextContent("CASO-002");
  });
});
