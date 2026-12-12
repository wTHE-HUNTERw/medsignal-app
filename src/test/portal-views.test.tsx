import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentActivity } from "@/components/AgentActivity";
import { AgentMascotHelper } from "@/components/AgentMascot";
import { AssistantLimitationsNotice, MessageList } from "@/components/Workspace";
import { Identify } from "@/views/Hospital";
import { SignIn } from "@/views/Operations";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(element: ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });
  return container;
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
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Hospital and Coordination portals", () => {
  it("renders agent reasoning limitations, clip mascot, triage tips, and demo shortcuts in Identify", () => {
    const onNavigate = vi.fn();
    const rootEl = mount(<Identify demo={true} onNavigate={onNavigate} />);

    expect(rootEl).toHaveTextContent(/limitaciones de razonamiento/i);
    expect(rootEl).toHaveTextContent(/no analiza fotografías automáticamente/i);
    expect(rootEl).toHaveTextContent(/qué información agiliza el triaje/i);
    expect(rootEl.textContent).not.toMatch(/chatbot/i);
    expect(rootEl.querySelector("svg")).not.toBeNull();

    const qrBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /probar qr de demostración/i.test(el.textContent || ""),
    );
    expect(qrBtn).toBeDefined();
    act(() => {
      qrBtn?.click();
    });
    expect(onNavigate).toHaveBeenCalledWith("/r/demo-ultrago-200-ug2-001847");
  });

  it.each([
    ["device_demo_v12", "V12-000112", "demo-monitor-v12-000112"],
    ["device_demo_s4", "RP4-000111", "demo-respirapro-s4-rp4-000111"],
  ])("identifica por serie y QR el equipo demo seleccionado %s", (id, serialNumber, qrToken) => {
    const onNavigate = vi.fn();
    const page = within(mount(<Identify demo={true} onNavigate={onNavigate} />));

    fireEvent.change(page.getByLabelText("Equipo de demostración"), { target: { value: id } });
    expect(page.getByLabelText("Número de serie")).toHaveAttribute("placeholder", serialNumber);
    act(() => {
      page.getByRole("button", { name: "Serie " + serialNumber }).click();
    });
    expect(onNavigate).toHaveBeenLastCalledWith("/serie/" + serialNumber);
    act(() => {
      page.getByRole("button", { name: "Probar QR de demostración" }).click();
    });
    expect(onNavigate).toHaveBeenLastCalledWith("/r/" + qrToken);
  });

  it("renders agent limitations notice and clearly distinguishes Hospital, Agent, and Coordinator messages", () => {
    const rootEl = mount(
      <div>
        <AssistantLimitationsNotice variant="chat" />
        <MessageList
          timezone="America/Mexico_City"
          messages={[
            {
              id: "11111111-1111-4111-8111-111111111111",
              at: "2026-12-11T18:00:00.000Z",
              author: "HOSPITAL",
              content: "El monitor no enciende.",
            },
            {
              id: "22222222-2222-4222-8222-222222222222",
              at: "2026-12-11T18:01:00.000Z",
              author: "AGENT",
              content: "¿Cuenta con equipo de respaldo en el área?",
            },
            {
              id: "33333333-3333-4333-8333-333333333333",
              at: "2026-12-11T18:05:00.000Z",
              author: "COORDINATOR",
              content: "Visita programada para hoy.",
            },
          ]}
        />
      </div>,
    );

    expect(rootEl).toHaveTextContent(/limitaciones de razonamiento/i);
    expect(rootEl).toHaveTextContent(/hospital/i);
    expect(rootEl).toHaveTextContent(/agente automatizado/i);
    expect(rootEl).toHaveTextContent(/coordinación \(humano\)/i);
    expect(rootEl.textContent).not.toMatch(/chatbot/i);
  });

  it("automatically starts guided tour on desktop, advances steps, pauses to tips, and dismisses cleanly", () => {
    const onNavigate = vi.fn();
    const rootEl = mount(
      <div>
        <div data-guide="identify-method">
          <select aria-label="Método" />
        </div>
        <div data-guide="identify-input">
          <input aria-label="Serie" />
        </div>
        <AgentMascotHelper path="/equipo" onNavigate={onNavigate} />
      </div>,
    );

    const toggleBtn = rootEl.querySelector<HTMLButtonElement>("button[aria-controls]");
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn?.className).toContain("bg-transparent");
    expect(toggleBtn?.querySelector("svg")).not.toBeNull();
    expect(rootEl).toHaveTextContent(/paso 1 de 2/i);
    expect(rootEl.querySelector(".guide-spotlight")).not.toBeNull();
    expect(rootEl.textContent).not.toMatch(/chatbot/i);

    const nextStepBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /^siguiente$/i.test((el.textContent || "").trim()),
    );
    expect(nextStepBtn).toBeDefined();
    act(() => {
      nextStepBtn?.click();
    });
    expect(rootEl).toHaveTextContent(/paso 2 de 2/i);

    const pauseBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /pausar guía/i.test(el.textContent || ""),
    );
    expect(pauseBtn).toBeDefined();
    act(() => {
      pauseBtn?.click();
    });
    expect(rootEl.querySelector(".guide-spotlight")).toBeNull();
    expect(rootEl).toHaveTextContent(/alcance del agente automatizado/i);

    const nextTipBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /siguiente consejo/i.test(el.textContent || ""),
    );
    expect(nextTipBtn).toBeDefined();
    act(() => {
      nextTipBtn?.click();
    });
    expect(rootEl).toHaveTextContent(/4 datos que agilizan el triaje/i);

    const closeBtn = rootEl.querySelector<HTMLButtonElement>(
      "button[aria-label='Cerrar asistente guía']",
    );
    expect(closeBtn).not.toBeNull();
    act(() => {
      closeBtn?.click();
    });
    expect(rootEl).not.toHaveTextContent(/4 datos que agilizan el triaje/i);
  });

  it("reacts to live AgentActivity status and focuses the reply field when information is requested", () => {
    const rootEl = mount(
      <div>
        <AgentActivity
          activity={{
            status: "WAITING_FOR_INFORMATION",
            runId: "11111111-1111-4111-8111-111111111111",
            steps: [],
          }}
        />
        <div data-guide="tracking-chat">
          <textarea aria-label="Respuesta" />
        </div>
        <AgentMascotHelper
          path="/casos/11111111-1111-4111-8111-111111111111"
          onNavigate={vi.fn()}
        />
      </div>,
    );

    expect(rootEl).toHaveTextContent(/el agente necesita un dato tuyo/i);
    const focusBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /responder ahora/i.test(el.textContent || ""),
    );
    expect(focusBtn).toBeDefined();
    act(() => {
      focusBtn?.click();
    });
    expect(document.activeElement).toBe(rootEl.querySelector("textarea"));
  });

  it("renders demo role cards in SignIn and authenticates when a demo profile is clicked", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "coordinator_demo", role: "COORDINATOR" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const onSession = vi.fn();
    const rootEl = mount(<SignIn demo={true} onSession={onSession} />);

    expect(rootEl).toHaveTextContent(/evalúa casos, ajusta prioridad/i);

    const coordinatorBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /entrar como coordinación/i.test(el.textContent || ""),
    );
    expect(coordinatorBtn).toBeDefined();

    await act(async () => {
      coordinatorBtn?.click();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/session",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer demo-coordinador" }),
      }),
    );
    expect(onSession).toHaveBeenCalledWith({
      id: "coordinator_demo",
      role: "COORDINATOR",
      token: "demo-coordinador",
    });
  });
});
