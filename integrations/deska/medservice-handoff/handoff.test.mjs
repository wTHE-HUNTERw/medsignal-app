import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  MAX_IMPORT_BYTES,
  STORAGE_KEY,
  buildEmptySummary,
  buildSummaryResponse,
  clearPersistedSnapshot,
  normalizeAuditExport,
  readPersistedSnapshot,
  registerAgentHandler,
  savePersistedSnapshot,
} from "./handoff.js";

const dir = path.dirname(fileURLToPath(import.meta.url));

function createMockDeska(initial = null) {
  const store = new Map();
  if (initial !== null) store.set(STORAGE_KEY, initial);
  const events = [];
  const handlers = new Map();
  const responses = [];

  return {
    events,
    responses,
    store,
    on(event, fn) {
      events.push(`on:${event}`);
      handlers.set(event, fn);
    },
    async ready() {
      events.push("ready");
      return { panel: { id: "medservice-handoff" } };
    },
    storage: {
      async get(key) {
        return store.has(key) ? structuredClone(store.get(key)) : null;
      },
      async set(key, value) {
        store.set(key, structuredClone(value));
      },
      async remove(key) {
        store.delete(key);
      },
    },
    agent: {
      async respond(callId, payload) {
        responses.push({ callId, payload });
      },
    },
    async triggerAction(callId, action = "resumir_expediente", input = {}) {
      const handler = handlers.get("agent.action");
      assert.ok(handler, "Debe registrar el listener agent.action");
      await handler({ callId, action, input });
    },
  };
}

test("normaliza una bitácora sintética válida y descarta datos crudos", () => {
  const sampleExport = {
    caseId: "2c920a2f-10f0-4a1a-b9d8-2f44b9081b70",
    ref: "MS-2C920A2F10F0",
    status: "NEEDS_REVIEW",
    priority: "P2",
    safetySignals: [],
    timeline: [{ seq: 1, type: "CASE_CREATED", data: { secret: "internal" } }],
    approvals: [
      {
        id: "a1",
        action: "SCHEDULE",
        status: "PENDING",
        payload: { technicianId: "tech_demo", notes: "texto libre interno" },
        reason: "interno",
      },
      {
        id: "a2",
        action: "CUSTOMER_UPDATE",
        status: "APPROVED",
        payload: { message: "ya aprobado" },
      },
    ],
    runs: [{ id: "r1", model: "gemini", status: "SUCCEEDED", tools: [] }],
  };

  const projected = normalizeAuditExport(
    JSON.stringify(sampleExport),
    undefined,
    "2026-12-12T07:00:00.000Z",
  );

  assert.deepEqual(projected, {
    folio: "MS-2C920A2F10F0",
    estado: "NEEDS_REVIEW",
    prioridad: "P2",
    aprobacionesPendientes: ["SCHEDULE"],
    senalesSeguridad: 0,
    importadoEn: "2026-12-12T07:00:00.000Z",
    siguientePaso: "Revisar la aprobación de programación en MedService Agent.",
  });
  assert.equal("caseId" in projected, false);
  assert.equal("timeline" in projected, false);
  assert.equal("runs" in projected, false);
});

test("admite bitácora sintética sin prioridad (priority: null)", () => {
  const withoutPriority = {
    caseId: "11111111-1111-4111-8111-111111111111",
    ref: "MS-SINPRIORIDAD",
    status: "NEEDS_INFORMATION",
    priority: null,
    safetySignals: [],
    timeline: [],
    approvals: [],
    runs: [],
  };

  const projected = normalizeAuditExport(withoutPriority, 256, "2026-12-12T07:05:00.000Z");
  assert.equal(projected.prioridad, null);
  assert.equal(projected.estado, "NEEDS_INFORMATION");
  assert.deepEqual(projected.aprobacionesPendientes, []);
  assert.equal(
    projected.siguientePaso,
    "Consultar el expediente en MedService Agent para dar seguimiento al estado actual.",
  );
});

test("remite al flujo de Seguridad sin exponer evidencia ni recalcular prioridad", () => {
  const safetyCase = {
    ref: "MS-SEGURIDAD01",
    status: "SAFETY_ESCALATED",
    priority: "P1",
    safetySignals: [
      { code: "SMOKE_OR_FIRE", evidence: "humo cerca del paciente Juan" },
      { code: "ELECTRICAL_SHOCK", evidence: "chispas en cable" },
    ],
    approvals: [],
  };

  const projected = normalizeAuditExport(safetyCase, 300, "2026-12-12T07:10:00.000Z");
  assert.equal(projected.senalesSeguridad, 2);
  assert.match(projected.siguientePaso, /Seguridad/);
  assert.equal(JSON.stringify(projected).includes("Juan"), false);
  assert.equal(JSON.stringify(projected).includes("humo"), false);
});

test("rechaza JSON inválido, tamaño > 1 MiB y tipos inesperados sin sobreescribir el estado previo", async () => {
  const deska = createMockDeska();
  const valid = normalizeAuditExport(
    {
      ref: "MS-VALIDO001",
      status: "NEEDS_REVIEW",
      priority: "P2",
      safetySignals: [],
      approvals: [{ action: "SCHEDULE", status: "PENDING" }],
    },
    200,
    "2026-12-12T07:00:00.000Z",
  );
  await savePersistedSnapshot(deska, valid);

  assert.throws(() => normalizeAuditExport("{no-json"), /JSON válido/);
  assert.throws(() => normalizeAuditExport("[]"), /objeto JSON/);
  assert.throws(
    () => normalizeAuditExport("{}", MAX_IMPORT_BYTES + 1),
    /límite permitido de 1 MiB/,
  );
  assert.throws(
    () =>
      normalizeAuditExport({
        ref: "MS-BAD",
        status: "INVENTADO",
        priority: "P2",
        safetySignals: [],
        approvals: [],
      }),
    /estado del expediente/i,
  );
  assert.throws(
    () =>
      normalizeAuditExport({
        ref: "MS-BAD",
        status: "NEEDS_REVIEW",
        priority: "P9",
        safetySignals: [],
        approvals: [],
      }),
    /prioridad/i,
  );
  assert.throws(
    () =>
      normalizeAuditExport({
        ref: "MS-BAD",
        status: "NEEDS_REVIEW",
        priority: "P2",
        safetySignals: "ninguna",
        approvals: [],
      }),
    /safetySignals/,
  );
  assert.throws(
    () =>
      normalizeAuditExport({
        ref: "MS-BAD",
        status: "NEEDS_REVIEW",
        priority: "P2",
        safetySignals: [],
        approvals: [{ action: "DROP_DB", status: "PENDING" }],
      }),
    /aprobaciones/i,
  );

  const persisted = await readPersistedSnapshot(deska);
  assert.deepEqual(persisted, valid);
});

test("resumir_expediente responde en segundo plano antes de ready() y tras borrar devuelve disponible: false", async () => {
  const deska = createMockDeska();
  registerAgentHandler(deska);
  assert.deepEqual(deska.events, ["on:agent.action"]);

  // Llamada antes de ready() cuando todavía no hay expediente importado
  await deska.triggerAction("call-1", "resumir_expediente", {});
  assert.deepEqual(deska.responses.at(-1), {
    callId: "call-1",
    payload: buildEmptySummary(),
  });
  assert.equal(deska.responses.at(-1).payload.disponible, false);

  await deska.ready();
  assert.deepEqual(deska.events, ["on:agent.action", "ready"]);

  // Importa expediente y consulta la acción
  const valid = normalizeAuditExport(
    {
      ref: "MS-TURNO007",
      status: "NEEDS_REVIEW",
      priority: "P2",
      safetySignals: [],
      approvals: [{ action: "SCHEDULE", status: "PENDING" }],
    },
    220,
    "2026-12-12T07:15:00.000Z",
  );
  await savePersistedSnapshot(deska, valid);
  await deska.triggerAction("call-2", "resumir_expediente", {});

  assert.deepEqual(deska.responses.at(-1), {
    callId: "call-2",
    payload: {
      disponible: true,
      folio: "MS-TURNO007",
      estado: "NEEDS_REVIEW",
      prioridad: "P2",
      aprobacionesPendientes: ["SCHEDULE"],
      senalesSeguridad: 0,
      siguientePaso: "Revisar la aprobación de programación en MedService Agent.",
      importadoEn: "2026-12-12T07:15:00.000Z",
    },
  });

  // Borra expediente y verifica limpieza en vista/acción
  await clearPersistedSnapshot(deska);
  assert.equal(await readPersistedSnapshot(deska), null);
  assert.equal(buildSummaryResponse(await readPersistedSnapshot(deska)).disponible, false);

  await deska.triggerAction("call-3", "resumir_expediente", {});
  assert.equal(deska.responses.at(-1).payload.disponible, false);
  assert.equal(deska.responses.at(-1).payload.folio, null);
});

test("manifiesto panel.json y archivos estáticos cumplen aislamiento y esquema MCP sdk 8", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "panel.json"), "utf8"));
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.id, "medservice-handoff");
  assert.equal(manifest.sdk, 8);
  assert.deepEqual(manifest.permissions, ["agent"]);
  assert.deepEqual(manifest.network, []);
  assert.equal(manifest.contributes?.panel?.entry, "index.html");
  assert.equal(manifest.agent?.actions?.length, 1);
  assert.equal(manifest.agent.actions[0].name, "resumir_expediente");
  assert.equal(manifest.agent.actions[0].kind, "read");

  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(html, /src="\/__deska\/sdk\.js"/);
  assert.doesNotMatch(html, /https?:\/\//);

  const appJs = fs.readFileSync(path.join(dir, "app.js"), "utf8");
  assert.doesNotMatch(appJs, /innerHTML/);
  const registerPos = appJs.indexOf("registerAgentHandler(");
  const readyPos = appJs.indexOf("await deska.ready()");
  assert.ok(registerPos >= 0 && readyPos > registerPos);
});
