import { afterEach, describe, expect, it, vi } from "vitest";
import { Agent, loadSkill } from "@/lib/medservice/agent.server";
import type { Attachments } from "@/lib/medservice/attachments.server";
import { demoCatalog } from "@/lib/medservice/config.server";
import { safetySignals, type ServiceCase } from "@/lib/medservice/domain";
import { Service } from "@/lib/medservice/service.server";
import type { Store } from "@/lib/medservice/store.server";
import { resolutionActions } from "@/lib/resolution-actions";

async function report(description: string) {
  let stored: ServiceCase;
  const store = {
    create(item: ServiceCase) {
      stored = item;
      return { item, created: true };
    },
    get: () => stored,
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
  const { id, caseToken } = await service.createBySerial("UG2-001847", {}, { description });
  await service.drain();
  const send = async (text: string, key?: string) => {
    await service.message(id, { caseToken }, text, key);
    await service.drain();
  };
  return { item: store.get(), send, service, id };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Conversación de servicio", () => {
  it("no confunde una explicación clara con reparación ni permite cierre sin conformidad", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send, service, id } = await report("El equipo no funciona. Sin respaldo.");
    await expect(send(resolutionActions.satisfied)).rejects.toMatchObject({
      code: "RESOLUTION_NOT_READY",
    });
    await expect(
      service.close(id, { actor: { id: "coord", role: "COORDINATOR", orgId: "org_demo" } }),
    ).rejects.toMatchObject({ code: "CUSTOMER_CONFIRMATION_REQUIRED" });
    expect(item.status).not.toBe("CLOSED");
  });

  it("guarda conformidad y reporte remoto, pero conserva la validación humana de cierre", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("El equipo no funciona. Sin respaldo.");
    item.timeline.push({
      seq: item.timeline.length + 1,
      at: new Date().toISOString(),
      type: "EQUIPMENT_GUIDANCE",
      status: item.status,
      actorType: "SYSTEM",
      actorId: "system",
      public: true,
      data: { source: "MANUAL" },
    });
    await send(resolutionActions.satisfied);
    expect(item.status).toBe("RESOLUTION_REVIEW");
    expect(item.customerSatisfiedAt).toBeTruthy();
    expect(item.remoteResolution?.report).toContain(item.ref);
    expect(item.order).toBeUndefined();
    expect(item.approvals.findLast((approval) => approval.action === "CLOSE")?.status).toBe(
      "PENDING",
    );
    await send(resolutionActions.maintenance);
    expect(item.customerSatisfiedAt).toBeUndefined();
    expect(item.status).not.toBe("CLOSED");
    expect(item.order?.status).toBe("DRAFT");
    expect(item.order?.instructions).toContain("Reportes, orientación y resultado");
  });

  it("conserva una visita ya agendada cuando falla la solución remota", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("El equipo no funciona. Sin respaldo.");
    item.status = "SCHEDULED";
    item.order!.status = "SCHEDULED";
    const orderId = item.order!.id;
    await send(resolutionActions.maintenance);
    expect(item.order?.id).toBe(orderId);
    expect(item.status).toBe("SCHEDULED");
    expect(item.messages.at(-1)?.content).toContain("conservé la visita");
  });
  it("orienta la primera pregunta al síntoma y omite preguntas con respuesta conocida", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const noise = await report("Hace ruido al arrancar.");
    const image = await report("La pantalla se ve rara.");
    expect(noise.item.question).toContain("el ruido reportado");
    expect(image.item.question).toContain("el problema de imagen");
    const unavailable = await report("El equipo no enciende.");
    expect(unavailable.item.question).toContain("otro equipo");
    expect(unavailable.item.question).not.toContain("completamente");
    const complete = await report("El equipo no funciona. Sin respaldo.");
    expect(complete.item.question).toBeUndefined();
    expect(complete.item.order?.status).toBe("DRAFT");
  });

  it("interpreta respuestas breves por el campo pendiente aunque haya mensajes informativos intermedios", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("Hace ruido.");
    expect(item.messages.at(-1)?.questionField).toBe("operationalImpact");
    item.messages.push({
      id: "informative-note",
      at: new Date().toISOString(),
      author: "AGENT",
      content: "Información general adicional del equipo.",
    });
    await send("Sí");
    expect(item.intake?.operationalImpact).toBe("UNAVAILABLE");
    expect(item.messages.at(-1)?.questionField).toBe("backupAvailable");
  });

  it("no escala negaciones de calor, humo, chispas ni olor", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    for (const text of [
      "No se calentó el equipo.",
      "Sin humo, ni chispas ni olor a quemado.",
      "No hay humo ni olor a quemado ni chispas.",
      "No presenta calentamiento.",
    ])
      expect(safetySignals([text]), text).toEqual([]);
    expect(
      safetySignals(["Sin humo, ni chispas, pero sí olor a quemado."]).map((s) => s.code),
    ).toContain("BURNING_SMELL");
    expect(safetySignals(["No se calentó ayer. Hoy se calentó."]).map((s) => s.code)).toContain(
      "UNEXPECTED_HEAT",
    );
  });

  it("conserva peligro real después de una negación", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item } = await report("No hay humo, pero sí chispas.");
    expect(item.priority).toBe("P1");
    expect(item.status).toBe("SAFETY_ESCALATED");
  });

  it("resuelve impacto y respaldo antes de preguntar por transductores", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("El transductor hace ruido.");
    expect(item.question).toContain("completamente");
    await send("Sí");
    expect(item.question).toContain("otro equipo");
    await send("No");
    expect(item.priority).toBe("P2");
    expect(item.question).toContain("todos los transductores");
    expect(item.order).toBeUndefined();
    await send("No");
    expect(item.intake?.missingFields).toEqual([]);
    expect(item.order).toBeDefined();
  });

  it("aclara una respuesta ambigua antes de derivar a coordinación", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("El equipo no funciona.");
    expect(item.question).toContain("otro equipo");
    await send("No sé");
    expect(item.status).toBe("NEEDS_INFORMATION");
    expect(item.question).toContain("responsable del área");
    await send("No lo sabemos");
    expect(item.status).toBe("NEEDS_REVIEW");
    expect(item.order).toBeUndefined();
    expect(item.intake?.missingFields).toContain("backupAvailable");
    expect(item.messages.at(-1)?.content).toContain("Aún faltan datos");
  });

  it("continúa orientando cuando el hospital responde que no detecta nada", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("Necesito ayuda");
    await send("pues no detecta nada");
    expect(item.status).toBe("NEEDS_INFORMATION");
    expect(item.question).toContain("qué debería hacer o detectar");
    expect(item.order).toBeUndefined();
    await send("No podemos usar el equipo");
    expect(item.intake?.operationalImpact).toBe("UNAVAILABLE");
    expect(item.question).toContain("otro equipo");
    await send("No");
    expect(item.intake?.backupAvailable).toBe(false);
    expect(item.order).toBeDefined();
  });

  it("incluye la skill operativa en la solicitud al proveedor existente", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi.fn(async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: "Falla parcial",
                    symptoms: ["Imagen intermitente"],
                    facts: ["La imagen va y viene"],
                    impact: "DEGRADED",
                    backup: "UNKNOWN",
                    danger: "NONE",
                    actionsAlreadyTaken: [],
                    affectedTransducers: "UNKNOWN",
                  }),
                },
              ],
            },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const { item } = await report("La imagen va y viene");
    expect(fetcher).toHaveBeenCalledTimes(2); // Extraction, then bounded planner (invalid mock -> local fallback).
    const request = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(request[0]).toContain("generativelanguage.googleapis.com");
    expect(String(request[1].body)).toContain("Medical device service");
    expect(item.assessment?.summary).toBe("Falla parcial");
    expect(item.intake?.observedEvidence).toEqual(["La imagen va y viene"]);
    expect(item.runs.at(-1)?.model).toBe("gemini-3.8-flash");
  });

  it("consulta a Gemini para seguir un incidente sin liberar el bloqueo de seguridad", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi.fn(async () =>
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [{ text: JSON.stringify({ intent: "STATUS", question: "COORDINATION" }) }],
            },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const { item, send } = await report("Exploto y nos morimos todos");
    expect(item.messages.at(-1)?.content).toMatch(/posible explosión.*911/);
    expect(item.question).toBeUndefined();
    await send("Si");
    expect(item.priority).toBe("P1");
    expect(item.status).toBe("SAFETY_ESCALATED");
    expect(item.messages.at(-1)?.content).toContain("no confirma que un técnico");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0])).not.toContain("undefined");
    await send("El equipo explotó, sigue igual");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(item.messages.at(-1)?.content).not.toContain("posible explosión");
  });

  it("interpreta riesgo radiológico en seguimiento sin inventar instrucciones técnicas", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubGlobal("fetch", async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                { text: JSON.stringify({ intent: "RADIOLOGICAL", question: "RADIOLOGICAL" }) },
              ],
            },
          },
        ],
      }),
    );
    const { item, send } = await report("El equipo explotó");
    await send("Además creemos que es radioactivo, ¿qué hacemos?");
    expect(item.messages.at(-1)?.content).toContain("protección radiológica");
    expect(item.messages.at(-1)?.content).toContain("alarma, una etiqueta");
    expect(item.status).toBe("SAFETY_ESCALATED");
    expect(item.priority).toBe("P1");
    expect(item.order).toBeUndefined();
  });

  it("prioriza peligro nuevo y distingue negaciones locales", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(
      safetySignals(["No hubo una explosión ni heridos. No explotó. Nadie salió lesionado."]),
    ).toEqual([]);
    const { item, send } = await report("Hace ruido al arrancar.");
    expect(item.question).toMatch(/completamente/);
    await send("No hay humo pero estalló");
    expect(item.priority).toBe("P1");
    expect(item.question).toBeUndefined();
    expect(item.messages.at(-1)?.content).toContain("911");
  });

  it("recupera una alerta omitida en el historial cuando llega otra respuesta", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("Hace ruido.");
    item.messages[0]!.content = "Explotó el monitor";
    await send("Sí");
    expect(item.priority).toBe("P1");
    expect(item.messages.at(-1)?.content).toContain("posible explosión");
  });

  it("interpreta sí y no según la pregunta y confirma el siguiente paso", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const { item, send } = await report("Hace ruido.");
    await send("Sí");
    expect(item.question).toContain("otro equipo");
    await send("No");
    expect(item.priority).toBe("P2");
    expect(item.messages.at(-1)?.content).toMatch(/P2.*coordinación/);
  });

  it("usa los hechos validados del modelo para evitar preguntas innecesarias", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const text = JSON.stringify({
      summary: "Imagen irregular",
      symptoms: [],
      facts: [],
      impact: "DEGRADED",
      backup: "UNKNOWN",
      danger: "NONE",
    });
    vi.stubGlobal("fetch", async () =>
      Response.json({ candidates: [{ content: { parts: [{ text }] } }] }),
    );
    const { item } = await report("La imagen va y viene.");
    expect(item.priority).toBe("P3");
    expect(item.assessment?.aiSummary?.source).toBe("GEMINI");
    expect(item.messages.at(-1)?.content).toContain("falla parcial");
  });

  it("escala peligros no cubiertos por palabras clave usando el Gemini existente", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const text = JSON.stringify({
      summary: "Posible riesgo radiológico reportado",
      symptoms: [],
      facts: ["El detector señala radiación fuera del blindaje"],
      impact: "UNKNOWN",
      backup: "UNKNOWN",
      danger: "OTHER_RISK",
    });
    vi.stubGlobal("fetch", async () =>
      Response.json({ candidates: [{ content: { parts: [{ text }] } }] }),
    );
    const { item } = await report("El detector señala radiación fuera del blindaje");
    expect(item.priority).toBe("P1");
    expect(item.status).toBe("SAFETY_ESCALATED");
    expect(item.order).toBeUndefined();
  });

  it("responde consultas complejas con fuentes, conserva P1 y no duplica reintentos", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          candidates: [{ content: { parts: [{ text: '{"topic":"RADIATION"}' }] } }],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          candidates: [
            {
              content: { parts: [{ text: "La radiación transporta energía." }] },
              groundingMetadata: {
                webSearchQueries: ["radiation"],
                groundingChunks: [{ web: { uri: "https://www.iaea.org/", title: "IAEA" } }],
                groundingSupports: [{ segment: { endIndex: 31 }, groundingChunkIndices: [0] }],
                searchEntryPoint: { renderedContent: "<div>Google Search</div>" },
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ candidates: [{ content: { parts: [{ text: '{"safe":true}' }] } }] }),
      );
    vi.stubGlobal("fetch", fetcher);
    const { item, send } = await report("El equipo explotó");
    await send("¿Qué significa radiación ionizante?", "research-turn-1");
    expect(item.messages.at(-1)?.research?.sources[0]?.title).toBe("IAEA");
    expect(item.priority).toBe("P1");
    expect(item.status).toBe("SAFETY_ESCALATED");
    expect(item.order).toBeUndefined();
    const count = item.messages.length;
    await send("¿Qué significa radiación ionizante?", "research-turn-1");
    expect(item.messages.length).toBe(count);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("no retrasa una alerta nueva con una búsqueda web", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { item, send } = await report("El equipo explotó");
    await send("Ahora hay humo y llamas, ¿puedes investigar?");
    expect(item.messages.at(-1)?.content).toContain("911");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("descarta respuestas web cuando otro mensaje cambia la revisión del caso", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const { item, send } = await report("El equipo explotó");
    vi.stubGlobal("fetch", async () => {
      item.revision++;
      return new Response("offline", { status: 503 });
    });
    await send("¿Qué significa radiación?");
    expect(item.timeline.some((e) => e.type === "WEB_RESEARCH")).toBe(false);
    expect(item.messages.at(-1)?.author).toBe("HOSPITAL");
  });
});
