import { afterEach, describe, expect, it, vi } from "vitest";
import { Agent, loadSkill } from "@/lib/medservice/agent.server";
import type { Attachments } from "@/lib/medservice/attachments.server";
import { demoCatalog } from "@/lib/medservice/config.server";
import type { ServiceCase } from "@/lib/medservice/domain";
import { Service } from "@/lib/medservice/service.server";
import type { Store } from "@/lib/medservice/store.server";

async function runCase(serial: string, description: string) {
  let stored: ServiceCase;
  const store = {
    create(item: ServiceCase) {
      stored = structuredClone(item);
      return { item: structuredClone(item), created: true };
    },
    get: () => structuredClone(stored),
    mutate: (
      _id: string,
      _org: string,
      fn: (item: ServiceCase, free: () => Promise<boolean>) => unknown,
    ) => Promise.resolve(fn(stored, async () => true)),
  };
  const service = new Service(
    {
      demo: true,
      catalog: demoCatalog,
      credentials: new Map(),
      signingSecret: "unit-test-only",
    },
    store as unknown as Store,
    new Agent(loadSkill()),
    {} as Attachments,
  );
  const created = await service.createBySerial(serial, {}, { description });
  await service.drain();
  const send = async (text: string) => {
    await service.message(created.id, { caseToken: created.caseToken }, text);
    await service.drain();
    return store.get();
  };
  return { get: () => store.get(), send };
}

function mockGeminiSummary(payload: Record<string, unknown>) {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: JSON.stringify(payload) }] } },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Evaluación del agente por equipo del catálogo", () => {
  it("UltraGo 200 (ULTRASOUND): triaje completo con manual, parte UGT-200, hipótesis y orden P2", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { get } = await runCase(
      "UG2-001847",
      "El ultrasonido no muestra imagen con un solo transductor. Sin equipo de respaldo.",
    );
    const item = get();

    expect(item.status).toBe("NEEDS_REVIEW");
    expect(item.priority).toBe("P2");
    expect(item.order?.certification).toBe("ULTRASOUND_L1");
    expect(item.order?.partNumbers).toEqual(["UGT-200"]);
    expect(item.assessment?.hypotheses).toHaveLength(1);
    expect(item.assessment?.hypotheses[0]?.sourceReferences).toEqual(["manual_ultrago_200"]);
    expect(
      item.runs.at(-1)?.tools.find((t) => t.name === "search_approved_documents")?.resultCount,
    ).toBe(1);
  });

  it("UltraGo 200 (ULTRASOUND): si la falla no menciona 'sin imagen' ni transductor, no genera hipótesis ni partes", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { get } = await runCase(
      "UG2-001847",
      "El equipo no enciende desde la mañana. No tenemos respaldo.",
    );
    const item = get();

    expect(item.status).toBe("NEEDS_REVIEW");
    expect(item.priority).toBe("P2");
    expect(item.assessment?.hypotheses).toEqual([]);
    expect(item.order?.partNumbers).toEqual([]);
  });

  it("Monitor multiparámetro V12 (PATIENT_MONITOR): resuelve flujo de encendido con ficha técnica y técnico L1", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { get, send } = await runCase("V12-000112", "El monitor no enciende.");
    expect(get().status).toBe("NEEDS_INFORMATION");
    expect(get().messages.at(-1)?.questionField).toBe("backupAvailable");

    const updated = await send("No tenemos respaldo.");
    expect(updated.status).toBe("NEEDS_REVIEW");
    expect(updated.priority).toBe("P2");
    expect(updated.order?.certification).toBe("PATIENT_MONITOR_L1");
    expect(updated.order?.partNumbers).toEqual([]);
    expect(updated.assessment?.hypotheses).toEqual([]);
    expect(
      updated.runs.at(-1)?.tools.find((t) => t.name === "search_approved_documents")?.resultCount,
    ).toBe(1);
  });

  it("Monitor multiparámetro V12 (PATIENT_MONITOR): en modo reglas no infiere impacto en pérdida de SpO2 ni halla documentos en el reporte inicial, pero sí orienta en seguimiento", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { get, send } = await runCase("V12-000112", "El sensor de SpO2 no da lectura.");
    const item = get();

    // Limitación observada en modo reglas: 'no da lectura' no está mapeado en demoExtraction
    expect(item.intake?.operationalImpact).toBe("UNKNOWN");
    expect(item.status).toBe("NEEDS_INFORMATION");
    expect(item.messages.at(-1)?.questionField).toBe("operationalImpact");
    // search_approved_documents solo busca en doc.title + doc.text (no en doc.guidance)
    expect(
      item.runs.at(-1)?.tools.find((t) => t.name === "search_approved_documents")?.resultCount,
    ).toBe(0);
    // equipmentInquiry solo se ejecuta en message(), no en el reporte inicial
    expect(item.messages.some((m) => m.content.includes("2 · Pérdida de señal de un sensor"))).toBe(
      false,
    );

    const afterFollowUp = await send("Sigue igual, el sensor de SpO2 no da lectura.");
    expect(
      afterFollowUp.messages.some((m) => m.content.includes("2 · Pérdida de señal de un sensor")),
    ).toBe(true);
  });

  it("RespiraPro S4 (VENTILATOR): completa triaje P2, cita ficha y respeta seguridad P1", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const normal = await runCase(
      "RP4-000111",
      "El ventilador quedó fuera de servicio por alarma de flujo. Sin respaldo.",
    );
    expect(normal.get().status).toBe("NEEDS_REVIEW");
    expect(normal.get().priority).toBe("P2");
    expect(normal.get().order?.certification).toBe("VENTILATOR_L1");
    expect(normal.get().assessment?.hypotheses).toEqual([]);
    expect(
      normal
        .get()
        .runs.at(-1)
        ?.tools.find((t) => t.name === "search_approved_documents")?.resultCount,
    ).toBe(1);

    const hazard = await runCase(
      "RP4-000111",
      "El ventilador sacó humo y olor a quemado durante la prueba.",
    );
    expect(hazard.get().status).toBe("SAFETY_ESCALATED");
    expect(hazard.get().priority).toBe("P1");
    expect(hazard.get().order).toBeUndefined();
  });

  it("RespiraPro S4 (VENTILATOR): en modo reglas 'no cicla' sin 'fuera de servicio' queda como UNKNOWN", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { get } = await runCase("RP4-000111", "El ventilador no cicla y marca fuga de presión.");
    const item = get();

    expect(item.intake?.operationalImpact).toBe("UNKNOWN");
    expect(item.status).toBe("NEEDS_INFORMATION");
    expect(item.messages.at(-1)?.questionField).toBe("operationalImpact");
  });

  it("Con Gemini activo envía la skill e identidad verificada para Monitor V12 y RespiraPro S4", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = mockGeminiSummary({
      summary: "Pérdida de lectura de SpO2 con monitor aún operativo parcialmente",
      symptoms: ["Sensor de SpO2 sin lectura"],
      facts: ["El sensor de SpO2 no da lectura"],
      actionsAlreadyTaken: [],
      affectedTransducers: "UNKNOWN",
      impact: "DEGRADED",
      backup: "UNKNOWN",
      danger: "NONE",
    });

    const { get } = await runCase("V12-000112", "El sensor de SpO2 no da lectura.");
    const item = get();

    expect(item.status).toBe("NEEDS_REVIEW");
    expect(item.priority).toBe("P3");
    expect(item.intake?.operationalImpact).toBe("DEGRADED");
    const systemPrompt = String(
      JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)).systemInstruction
        .parts[0].text,
    );
    expect(systemPrompt).toContain('"category":"PATIENT_MONITOR"');
    expect(systemPrompt).toContain('"model":"V12"');
    expect(systemPrompt).toContain("Medical device service");
    expect(systemPrompt).toContain("PATIENT_MONITOR");
    expect(systemPrompt).toContain("VENTILATOR");
    expect(loadSkill().version).toBe("1.2.0");
  });
});
