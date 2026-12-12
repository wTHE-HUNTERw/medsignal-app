import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentActivity } from "@/components/AgentActivity";
import { Tracking } from "@/views/Hospital";
import type { PortalCase } from "@/lib/api";
import { useResource } from "@/lib/useResource";

vi.mock("@/lib/useResource", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/useResource")>()),
  useResource: vi.fn(),
}));
const caseId = "11111111-1111-4111-8111-111111111111";
const data: PortalCase = {
  id: caseId,
  ref: "TEST-1",
  status: "DRAFT",
  priority: null,
  createdAt: "2026-12-11T12:00:00Z",
  updatedAt: "2026-12-11T12:00:00Z",
  question: null,
  safetyEscalated: false,
  schedule: null,
  customerReceivedAt: null,
  attachments: [],
  notifications: [],
  device: {
    id: "device_demo",
    hospitalName: "Hospital Demo",
    manufacturer: "Demo",
    model: "UltraGo 200",
    serialNumber: "UG2-001847",
    location: "Biomédica",
    timezone: "America/Mexico_City",
  },
  messages: [
    { id: "report", at: "2026-12-11T12:00:00Z", author: "HOSPITAL", content: "Hace ruido" },
  ],
  agentActivity: { status: "IDLE", runId: null, steps: [] },
};
const agentAnswer: PortalCase["messages"][number] = {
  id: "agent-reply",
  at: "2026-12-11T12:01:00Z",
  author: "AGENT",
  content: "El borrador de orden está pendiente de revisión por coordinación.",
};
const answeredCase: PortalCase = {
  ...data,
  status: "NEEDS_REVIEW",
  messages: [...data.messages, agentAnswer],
};

function trackingPortal() {
  return (
    <Tracking
      id={caseId}
      session={{ id: "requester_demo", role: "HOSPITAL", token: "demo-hospital" }}
      onNavigate={vi.fn()}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("Visible agent activity", () => {
  it("shows only recorded steps and explains the human approval boundary", () => {
    render(
      <AgentActivity
        activity={{
          status: "WAITING_FOR_APPROVAL",
          runId: caseId,
          steps: [
            {
              id: "1",
              label: "Consultar contrato y garantía",
              status: "OK",
              detail: "1 resultado consultado",
            },
          ],
        }}
      />,
    );
    expect(screen.getByText("Propuesta lista para aprobar")).toBeTruthy();
    expect(screen.getByText(/Coordinación debe aprobar/)).toBeTruthy();
    expect(screen.queryByText("Buscar técnicos certificados")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("does not show fabricated completed tasks during execution", () => {
    render(
      <AgentActivity
        activity={{
          status: "RUNNING",
          runId: caseId,
          steps: [
            { id: "1", label: "Revisar historial", status: "RUNNING", detail: "En ejecución" },
          ],
        }}
      />,
    );
    expect(screen.getByText("Agente en ejecución")).toBeTruthy();
    expect(screen.queryByLabelText("Completado")).toBeNull();
  });

  it.each([
    {
      status: "WAITING_FOR_APPROVAL",
      label: "Por qué P2",
      reason: "Fuera de servicio y sin equipo de respaldo.",
      step: "Buscar documentación aprobada",
    },
    {
      status: "SAFETY_BLOCKED",
      label: "Por qué P1",
      reason: "Se reportó humo o fuego. Programación bloqueada hasta la revisión de seguridad.",
      step: "Escalar el incidente y bloquear acciones operativas",
    },
  ] as const)("destaca la verificación y el motivo en estado $status", (scenario) => {
    render(
      <AgentActivity
        activity={{
          status: scenario.status,
          runId: null,
          steps: [
            {
              id: "summary:device",
              label: "Equipo verificado en el catálogo",
              status: "OK",
              detail: "UltraGo 200 · Demo Medical · Ultrasonido",
            },
            {
              id: "summary:priority",
              label: scenario.label,
              status: "OK",
              detail: scenario.reason,
            },
            { id: "event:1", label: scenario.step, status: "OK", detail: "Resultado registrado" },
          ],
        }}
      />,
    );
    expect(screen.getByText("Equipo verificado en el catálogo")).toBeInTheDocument();
    expect(screen.getByText("UltraGo 200 · Demo Medical · Ultrasonido")).toBeInTheDocument();
    expect(screen.getByText(scenario.label)).toBeInTheDocument();
    expect(screen.getByText(scenario.reason)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("listitem")).toHaveTextContent(scenario.step);
  });

  it("starts a freshly submitted draft only once, with a stable idempotency key", async () => {
    sessionStorage.setItem(`medservice.auto-start.${caseId}`, "1");
    const refresh = vi.fn();
    vi.mocked(useResource).mockReturnValue({ data, loading: false, error: undefined, refresh });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ id: caseId, status: "INTAKE" }));
    vi.stubGlobal("fetch", fetcher);
    render(
      <StrictMode>
        <Tracking
          id={caseId}
          session={{ id: "requester_demo", role: "HOSPITAL", token: "demo-hospital" }}
          onNavigate={vi.fn()}
        />
      </StrictMode>,
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toContain(`/service-requests/${caseId}/submit`);
    expect(fetcher.mock.calls[0]![1]?.headers).toHaveProperty(
      "Idempotency-Key",
      `start-agent:${caseId}`,
    );
    expect(sessionStorage.getItem(`medservice.auto-start.${caseId}`)).toBeNull();
  });

  it("does not automatically submit an old or incomplete draft", () => {
    vi.mocked(useResource).mockReturnValue({
      data,
      loading: false,
      error: undefined,
      refresh: vi.fn(),
    });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(
      <Tracking
        id={caseId}
        session={{ id: "requester_demo", role: "HOSPITAL", token: "demo-hospital" }}
        onNavigate={vi.fn()}
      />,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("Follow-up after an agent answer", () => {
  function showCase(item: PortalCase) {
    vi.mocked(useResource).mockReturnValue({
      data: item,
      loading: false,
      error: undefined,
      refresh: vi.fn(),
    });
  }

  it("remembers the answer in this tab and offers to continue after a new reply", () => {
    showCase(answeredCase);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const view = render(trackingPortal());

    fireEvent.click(screen.getByRole("button", { name: "Me quedó clara" }));
    expect(screen.queryByRole("button", { name: "Seguir con el agente" })).toBeNull();
    view.unmount();
    const reopened = render(trackingPortal());
    expect(screen.queryByRole("button", { name: "Seguir con el agente" })).toBeNull();

    showCase({
      ...answeredCase,
      messages: [...answeredCase.messages, { ...agentAnswer, id: "second-answer" }],
    });
    reopened.rerender(trackingPortal());
    fireEvent.click(screen.getByRole("button", { name: "Seguir con el agente" }));
    expect(screen.getByRole("textbox", { name: "Información adicional" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Seguir con el agente" })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    { ...answeredCase, status: "NEEDS_INFORMATION", question: "¿Tiene respaldo?" },
    { ...answeredCase, status: "SAFETY_ESCALATED", safetyEscalated: true },
    { ...answeredCase, status: "CLOSED" },
    { ...answeredCase, messages: data.messages },
  ] satisfies PortalCase[])(
    "omits the optional prompt for status $status when appropriate",
    (item) => {
      showCase(item);
      render(trackingPortal());
      expect(screen.queryByRole("button", { name: "Seguir con el agente" })).toBeNull();
    },
  );
});
