import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AgentMascotHelper } from "@/components/AgentMascot";
import { guideNavigation, readGuideSession, saveGuideSession } from "@/lib/guide-session";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
const view = (path: string) => (
  <>
    <div data-guide="report-description">
      <textarea />
    </div>
    <button data-guide="report-submit">Enviar reporte</button>
    <div data-guide="tracking-chat">
      <textarea />
    </div>
    <div data-guide="agent-activity" data-agent-status="WAITING_FOR_INFORMATION" />
    <AgentMascotHelper path={path} onNavigate={() => {}} />
  </>
);

describe("Persistent cross-route guidance", () => {
  it("reactivates for a demo report even when an earlier tour was closed", async () => {
    sessionStorage.setItem("medservice.mascot.dismissed", "1");
    saveGuideSession({ mode: "paused", path: "/", index: 0 });
    guideNavigation("/r/demo-equipment");
    render(view("/r/demo-equipment"));
    await waitFor(() =>
      expect(screen.getByLabelText("Recomendaciones del agente guía")).toBeTruthy(),
    );
    expect(readGuideSession()?.mode).toBe("active");
  });
  it("continues on tracking after a report and completes only on explicit satisfaction", async () => {
    guideNavigation("/r/demo-equipment");
    const page = render(view("/r/demo-equipment"));
    await waitFor(() => expect(screen.getByText("2. Describe la falla por escrito")).toBeTruthy());
    fireEvent.click(screen.getByText("Siguiente"));
    fireEvent.click(screen.getByText("Continuar con esta acción"));
    expect(readGuideSession()?.mode).toBe("active");
    guideNavigation("/casos/test-case");
    page.rerender(view("/casos/test-case"));
    await waitFor(() => expect(screen.getByText("El agente necesita un dato tuyo")).toBeTruthy());
    fireEvent.click(screen.getByText("Necesito más ayuda"));
    expect(readGuideSession()?.mode).toBe("active");
    fireEvent.click(screen.getByText("Sí, estoy satisfecho"));
    expect(readGuideSession()?.mode).toBe("satisfied");
    expect(screen.queryByLabelText("Recomendaciones del agente guía")).toBeNull();
  });
  it("respects a paused guide across ordinary navigation without treating it as satisfied", async () => {
    guideNavigation("/r/demo-equipment");
    const page = render(view("/r/demo-equipment"));
    await waitFor(() => expect(screen.getByText("Pausar guía")).toBeTruthy());
    fireEvent.click(screen.getByText("Pausar guía"));
    guideNavigation("/casos/test-case");
    page.rerender(view("/casos/test-case"));
    await waitFor(() =>
      expect(screen.queryByLabelText("Recomendaciones del agente guía")).toBeNull(),
    );
    expect(readGuideSession()?.mode).toBe("paused");
  });
});
