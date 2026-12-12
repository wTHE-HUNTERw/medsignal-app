import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Hospital and Coordination portals", () => {
  it("renders chatbot reasoning limitations, triage tips, and demo shortcuts in Identify", () => {
    const onNavigate = vi.fn();
    const rootEl = mount(<Identify demo={true} onNavigate={onNavigate} />);

    expect(rootEl).toHaveTextContent(/limitaciones de razonamiento/i);
    expect(rootEl).toHaveTextContent(/no analiza fotografías automáticamente/i);
    expect(rootEl).toHaveTextContent(/qué información agiliza el triaje/i);

    const qrBtn = Array.from(rootEl.querySelectorAll("button")).find((el) =>
      /probar qr de demostración/i.test(el.textContent || ""),
    );
    expect(qrBtn).toBeDefined();
    act(() => {
      qrBtn?.click();
    });
    expect(onNavigate).toHaveBeenCalledWith("/r/demo-ultrago-200-ug2-001847");
  });

  it("renders chat limitations notice and clearly distinguishes Hospital, Chatbot, and Coordinator messages", () => {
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

    expect(rootEl).toHaveTextContent(/limitantes de razonamiento/i);
    expect(rootEl).toHaveTextContent(/hospital/i);
    expect(rootEl).toHaveTextContent(/agente automático \(chatbot\)/i);
    expect(rootEl).toHaveTextContent(/coordinación \(humano\)/i);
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
