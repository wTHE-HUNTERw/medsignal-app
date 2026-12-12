import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanText, safetySignals, type ServiceCase } from "@/lib/medservice/domain";
import { boundedBody } from "@/lib/medservice/request-body.server";
import { demoCatalog } from "@/lib/medservice/config.server";
import { Agent, loadSkill } from "@/lib/medservice/agent.server";
import { Service } from "@/lib/medservice/service.server";
import type { Store } from "@/lib/medservice/store.server";
import type { Attachments } from "@/lib/medservice/attachments.server";

function fixture() {
  let item: ServiceCase;
  const store = {
    create(value: ServiceCase) {
      item = value;
      return { item, created: true };
    },
    get: () => item,
    list: () => [item],
    mutate: async <T>(
      _id: string,
      _org: string,
      change: (item: ServiceCase, free: () => Promise<boolean>) => T,
    ) => change(item, async () => true),
  };
  const files = {
    sanitize: async (bytes: Buffer, mimeType: string) => ({
      bytes,
      mimeType,
      digest: "test-digest",
    }),
    put: vi.fn(),
    remove: vi.fn(),
  };
  const service = new Service(
    { demo: true, catalog: demoCatalog, credentials: new Map(), signingSecret: "test-only" },
    store as unknown as Store,
    new Agent(loadSkill()),
    files as unknown as Attachments,
  );
  return { service, get: () => item };
}
const coordinator = {
  actor: { id: "coordinator", role: "COORDINATOR" as const, orgId: "org_demo" },
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Audit regression cases", () => {
  it("recognizes singular electrical shocks and keeps genuine hazards after denials", () => {
    expect(safetySignals(["Me dio un toque eléctrico"]).map((s) => s.code)).toContain(
      "ELECTRICAL_SHOCK",
    );
    expect(
      safetySignals(["No hubo humo ni tampoco fuego, pero me dio un toque eléctrico"]).map(
        (s) => s.code,
      ),
    ).toEqual(["ELECTRICAL_SHOCK"]);
    expect(safetySignals(["Hay un arco eléctrico"]).map((s) => s.code)).toContain(
      "ELECTRICAL_SHOCK",
    );
  });
  it("does not escalate negated hazards or a dead battery as a fatality", () => {
    for (const report of [
      "No hubo humo ni tampoco fuego",
      "No presentó humo o chispas",
      "No se quemó el equipo",
      "No entró agua al equipo",
      "Se murió la batería del monitor",
    ])
      expect(safetySignals([report]), report).toEqual([]);
    expect(safetySignals(["Murió un paciente junto al monitor"]).map((s) => s.code)).toContain(
      "DEATH_OR_SERIOUS_DETERIORATION",
    );
  });
  it("redacts the audit identifiers before persistence", () => {
    const text = cleanText("Llamar al 5512345678, CURP ABCD900101HDFXYZ01, paciente Juan Perez");
    expect(text).not.toMatch(/5512345678|ABCD900101HDFXYZ01|Juan Perez/);
    expect(cleanText("El UltraGo 200 no enciende. Serie UG2-001847")).toContain("UG2-001847");
  });
  it("limits actual UTF-8 body bytes and cancels oversized streams", async () => {
    await expect(
      boundedBody(new Request("https://test/", { method: "POST", body: "ááá" }), 5),
    ).rejects.toMatchObject({ status: 413 });
    await expect(
      boundedBody(
        new Request("https://test/", {
          method: "POST",
          body: "x",
          headers: { "content-length": "100" },
        }),
        5,
      ),
    ).rejects.toMatchObject({ status: 413 });
    expect(
      new TextDecoder().decode(
        await boundedBody(new Request("https://test/", { method: "POST", body: "hola" }), 5),
      ),
    ).toBe("hola");
  });
  it("accepts a real emergency even if the report also contains clinical out-of-scope wording", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const f = fixture();
    await f.service.createBySerial(
      "UG2-001847",
      {},
      {
        description: "Diagnóstico del paciente después de que el equipo dio una descarga eléctrica",
      },
    );
    expect(f.get().status).toBe("SAFETY_ESCALATED");
    expect(f.get().priority).toBe("P1");
    expect(f.get().messages[0]?.content).not.toContain("Diagnóstico");
  });
  it("expires abandoned pending files so a written draft can be submitted", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const f = fixture();
    const created = await f.service.createBySerial(
      "UG2-001847",
      {},
      { description: "No funciona. Sin respaldo.", deferAnalysis: true },
    );
    f.get().attachments.push({
      id: "expired",
      state: "PENDING",
      uploadedBy: "hospital",
      hospitalVisible: true,
      mimeType: "image/png",
      size: 3,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    await f.service.submit(created.id, { caseToken: created.caseToken });
    await f.service.drain();
    expect(f.get().attachments).toEqual([]);
    expect(f.get().order?.status).toBe("DRAFT");
  });
  it("does not invalidate an approved draft when staff upload internal evidence", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const f = fixture();
    const created = await f.service.createBySerial(
      "UG2-001847",
      {},
      { description: "No funciona. Sin respaldo." },
    );
    await f.service.drain();
    f.get().status = "APPROVED";
    f.get().order!.status = "APPROVED";
    const revision = f.get().revision;
    const orderId = f.get().order!.id;
    const reservation = await f.service.presign(created.id, coordinator, {
      mimeType: "image/png",
      size: 3,
    });
    const url = new URL(reservation.uploadUrl, "https://test");
    await f.service.upload(
      created.id,
      reservation.attachmentId,
      Number(url.searchParams.get("expires")),
      url.searchParams.get("token")!,
      "image/png",
      Buffer.from("png"),
    );
    expect(f.get().status).toBe("APPROVED");
    expect(f.get().order?.id).toBe(orderId);
    expect(f.get().revision).toBe(revision);
  });
  it("keeps a removed device visible in the queue without returning another tenant device", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const f = fixture();
    await f.service.createBySerial(
      "UG2-001847",
      {},
      { description: "Hace ruido", deferAnalysis: true },
    );
    f.get().deviceId = "removed";
    const queue = await f.service.list(coordinator, 25, 0);
    expect(queue.items[0]?.device.model).toContain("retirado");
  });
  it("treats damaged and missing backup as unavailable, not as a working alternative", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    for (const backup of ["El equipo de respaldo está dañado", "Falta respaldo"]) {
      const f = fixture();
      await f.service.createBySerial("UG2-001847", {}, { description: "No funciona. " + backup });
      await f.service.drain();
      expect(f.get().intake?.backupAvailable).toBe(false);
      expect(f.get().priority).toBe("P2");
    }
  });
});
