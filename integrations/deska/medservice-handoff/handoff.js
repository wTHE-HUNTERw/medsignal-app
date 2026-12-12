export const MAX_IMPORT_BYTES = 1024 * 1024;
export const STORAGE_KEY = "medservice.handoff.expediente.v1";

export const VALID_STATUSES = new Set([
  "DRAFT",
  "INTAKE",
  "NEEDS_INFORMATION",
  "TRIAGED",
  "NEEDS_REVIEW",
  "APPROVED",
  "SCHEDULED",
  "IN_PROGRESS",
  "RESOLUTION_REVIEW",
  "RESOLVED",
  "CLOSED",
  "SAFETY_ESCALATED",
  "SAFETY_REVIEW",
  "CANCELLED",
]);

export const VALID_PRIORITIES = new Set(["P1", "P2", "P3", "P4"]);
export const VALID_APPROVAL_ACTIONS = new Set(["SCHEDULE", "CUSTOMER_UPDATE", "CLOSE"]);
export const VALID_APPROVAL_STATUSES = new Set([
  "PENDING",
  "APPROVED",
  "REJECTED",
  "EXECUTED",
  "SUPERSEDED",
]);

const APPROVAL_LABELS = {
  SCHEDULE: "programación",
  CUSTOMER_UPDATE: "actualización al hospital",
  CLOSE: "cierre",
};

export const STATUS_LABELS = {
  DRAFT: "Borrador",
  INTAKE: "En análisis",
  NEEDS_INFORMATION: "Espera información",
  TRIAGED: "Evaluado",
  NEEDS_REVIEW: "Por revisar",
  APPROVED: "Aprobado",
  SCHEDULED: "Programado",
  IN_PROGRESS: "En atención",
  RESOLUTION_REVIEW: "En revisión de cierre",
  RESOLVED: "Resuelto",
  CLOSED: "Cerrado",
  SAFETY_ESCALATED: "Escalado a seguridad",
  SAFETY_REVIEW: "En revisión de seguridad",
  CANCELLED: "Cancelado",
};

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function computeNextStep(snapshot) {
  if (!snapshot) {
    return "Importa la bitácora JSON descargada desde el perfil Seguridad en MedService Agent antes de preparar el pase de turno.";
  }
  const { estado, aprobacionesPendientes } = snapshot;
  if (estado === "SAFETY_ESCALATED" || estado === "SAFETY_REVIEW") {
    return "Atender la revisión en el flujo de Seguridad de MedService Agent antes de programar o reanudar acciones.";
  }
  if (aprobacionesPendientes.length > 0) {
    if (aprobacionesPendientes.length === 1) {
      const tipo = APPROVAL_LABELS[aprobacionesPendientes[0]] ?? aprobacionesPendientes[0];
      return `Revisar la aprobación de ${tipo} en MedService Agent.`;
    }
    const lista = aprobacionesPendientes.map((item) => APPROVAL_LABELS[item] ?? item).join(", ");
    return `Revisar las aprobaciones pendientes (${lista}) en MedService Agent.`;
  }
  if (estado === "CLOSED" || estado === "CANCELLED") {
    return "Expediente cerrado o cancelado en MedService Agent; confirmar solo su registro en el pase de turno.";
  }
  return "Consultar el expediente en MedService Agent para dar seguimiento al estado actual.";
}

export function normalizeAuditExport(rawInput, byteLength, importedAt = new Date().toISOString()) {
  if (typeof byteLength === "number" && byteLength > MAX_IMPORT_BYTES) {
    throw new Error("El archivo excede el límite permitido de 1 MiB.");
  }

  let data = rawInput;
  if (typeof rawInput === "string") {
    const encodedSize = new TextEncoder().encode(rawInput).length;
    if (encodedSize > MAX_IMPORT_BYTES) {
      throw new Error("El archivo excede el límite permitido de 1 MiB.");
    }
    try {
      data = JSON.parse(rawInput);
    } catch {
      throw new Error("El archivo no contiene JSON válido.");
    }
  }

  if (!isPlainObject(data)) {
    throw new Error("La bitácora debe ser un objeto JSON.");
  }

  if (typeof data.ref !== "string" || !data.ref.trim() || data.ref.trim().length > 64) {
    throw new Error("Falta un folio (ref) válido en el JSON.");
  }

  if (typeof data.status !== "string" || !VALID_STATUSES.has(data.status)) {
    throw new Error("El estado del expediente no es válido.");
  }

  if (
    data.priority !== null &&
    (typeof data.priority !== "string" || !VALID_PRIORITIES.has(data.priority))
  ) {
    throw new Error("La prioridad del expediente debe ser P1–P4 o null.");
  }

  if (!Array.isArray(data.safetySignals)) {
    throw new Error("El campo safetySignals debe ser una lista.");
  }
  for (const signal of data.safetySignals) {
    if (!isPlainObject(signal) || typeof signal.code !== "string" || !signal.code.trim()) {
      throw new Error("Cada señal de seguridad debe incluir un código válido.");
    }
  }

  if (!Array.isArray(data.approvals)) {
    throw new Error("El campo approvals debe ser una lista.");
  }
  const pendingSet = new Set();
  for (const approval of data.approvals) {
    if (
      !isPlainObject(approval) ||
      typeof approval.action !== "string" ||
      !VALID_APPROVAL_ACTIONS.has(approval.action) ||
      typeof approval.status !== "string" ||
      !VALID_APPROVAL_STATUSES.has(approval.status)
    ) {
      throw new Error("Las aprobaciones del JSON tienen formato inválido.");
    }
    if (approval.status === "PENDING") {
      pendingSet.add(approval.action);
    }
  }

  if (data.caseId !== undefined && typeof data.caseId !== "string") {
    throw new Error("El identificador caseId tiene formato inválido.");
  }
  if (data.timeline !== undefined && !Array.isArray(data.timeline)) {
    throw new Error("El campo timeline debe ser una lista.");
  }
  if (data.runs !== undefined && !Array.isArray(data.runs)) {
    throw new Error("El campo runs debe ser una lista.");
  }

  const snapshot = {
    folio: data.ref.trim(),
    estado: data.status,
    prioridad: data.priority,
    aprobacionesPendientes: [...pendingSet],
    senalesSeguridad: data.safetySignals.length,
    importadoEn: String(importedAt),
  };

  return {
    ...snapshot,
    siguientePaso: computeNextStep(snapshot),
  };
}

export function isValidSnapshot(value) {
  if (!isPlainObject(value)) return false;
  if (typeof value.folio !== "string" || !value.folio.trim() || value.folio.length > 64) {
    return false;
  }
  if (typeof value.estado !== "string" || !VALID_STATUSES.has(value.estado)) {
    return false;
  }
  if (
    value.prioridad !== null &&
    (typeof value.prioridad !== "string" || !VALID_PRIORITIES.has(value.prioridad))
  ) {
    return false;
  }
  if (
    !Array.isArray(value.aprobacionesPendientes) ||
    value.aprobacionesPendientes.some(
      (action) => typeof action !== "string" || !VALID_APPROVAL_ACTIONS.has(action),
    )
  ) {
    return false;
  }
  if (!Number.isInteger(value.senalesSeguridad) || value.senalesSeguridad < 0) {
    return false;
  }
  if (typeof value.importadoEn !== "string" || !value.importadoEn) {
    return false;
  }
  return true;
}

export function buildEmptySummary() {
  return {
    disponible: false,
    folio: null,
    estado: null,
    prioridad: null,
    aprobacionesPendientes: [],
    senalesSeguridad: 0,
    siguientePaso: computeNextStep(null),
    importadoEn: null,
  };
}

export function buildSummaryResponse(stored) {
  if (!isValidSnapshot(stored)) {
    return buildEmptySummary();
  }
  return {
    disponible: true,
    folio: stored.folio,
    estado: stored.estado,
    prioridad: stored.prioridad,
    aprobacionesPendientes: [...stored.aprobacionesPendientes],
    senalesSeguridad: stored.senalesSeguridad,
    siguientePaso: computeNextStep(stored),
    importadoEn: stored.importadoEn,
  };
}

export function formatApprovalLabel(action) {
  return APPROVAL_LABELS[action] ?? action;
}

export async function readPersistedSnapshot(deska) {
  if (!deska?.storage?.get) return null;
  const raw = await deska.storage.get(STORAGE_KEY);
  return isValidSnapshot(raw) ? raw : null;
}

export async function savePersistedSnapshot(deska, snapshot) {
  if (!deska?.storage?.set) return;
  await deska.storage.set(STORAGE_KEY, snapshot);
}

export async function clearPersistedSnapshot(deska) {
  if (!deska?.storage) return;
  if (typeof deska.storage.remove === "function") {
    await deska.storage.remove(STORAGE_KEY);
    return;
  }
  if (typeof deska.storage.set === "function") {
    await deska.storage.set(STORAGE_KEY, null);
  }
}

export function registerAgentHandler(deska) {
  if (typeof deska?.on !== "function") return;
  deska.on("agent.action", async ({ callId, action }) => {
    let result;
    try {
      if (action !== "resumir_expediente") {
        result = buildEmptySummary();
      } else {
        const stored = await readPersistedSnapshot(deska);
        result = buildSummaryResponse(stored);
      }
    } catch {
      result = buildEmptySummary();
    }
    if (deska?.agent?.respond) {
      await deska.agent.respond(callId, result);
    }
  });
}
