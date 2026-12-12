import {
  MAX_IMPORT_BYTES,
  STATUS_LABELS,
  clearPersistedSnapshot,
  formatApprovalLabel,
  normalizeAuditExport,
  readPersistedSnapshot,
  registerAgentHandler,
  savePersistedSnapshot,
} from "./handoff.js";

const deska = typeof window !== "undefined" ? window.deska : undefined;

// Registrar el listener MCP antes de deska.ready() para responder aunque Deska
// abra el panel en segundo plano.
registerAgentHandler(deska);

const fileInput = document.getElementById("audit-file");
const clearButton = document.getElementById("clear-btn");
const feedbackEl = document.getElementById("feedback");
const emptyEl = document.getElementById("empty-state");
const summaryEl = document.getElementById("summary-card");
const folioEl = document.getElementById("val-folio");
const statusEl = document.getElementById("val-status");
const priorityEl = document.getElementById("val-priority");
const signalsEl = document.getElementById("val-signals");
const approvalsEl = document.getElementById("val-approvals");
const nextStepEl = document.getElementById("val-next-step");
const importedAtEl = document.getElementById("val-imported-at");

let currentSnapshot = null;

function setFeedback(message, tone = "neutral") {
  if (!message) {
    feedbackEl.hidden = true;
    feedbackEl.textContent = "";
    feedbackEl.className = "feedback";
    return;
  }
  feedbackEl.hidden = false;
  feedbackEl.textContent = message;
  feedbackEl.className = `feedback feedback-${tone}`;
}

function formatDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function renderSnapshot(snapshot) {
  currentSnapshot = snapshot;
  const hasCase = Boolean(snapshot);
  emptyEl.hidden = hasCase;
  summaryEl.hidden = !hasCase;
  clearButton.disabled = !hasCase;

  if (!snapshot) {
    folioEl.textContent = "—";
    statusEl.textContent = "—";
    priorityEl.textContent = "—";
    signalsEl.textContent = "0";
    approvalsEl.replaceChildren();
    nextStepEl.textContent = "";
    importedAtEl.textContent = "";
    return;
  }

  folioEl.textContent = snapshot.folio;
  const estadoTexto = STATUS_LABELS[snapshot.estado]
    ? `${STATUS_LABELS[snapshot.estado]} (${snapshot.estado})`
    : snapshot.estado;
  statusEl.textContent = estadoTexto;

  priorityEl.textContent = snapshot.prioridad ?? "Sin prioridad";
  priorityEl.className = `pill ${
    snapshot.prioridad === "P1"
      ? "pill-critical"
      : snapshot.prioridad === "P2"
        ? "pill-high"
        : "pill-neutral"
  }`;

  signalsEl.textContent = String(snapshot.senalesSeguridad);
  signalsEl.className = `pill ${snapshot.senalesSeguridad > 0 ? "pill-critical" : "pill-neutral"}`;

  approvalsEl.replaceChildren();
  if (snapshot.aprobacionesPendientes.length === 0) {
    const item = document.createElement("span");
    item.className = "muted";
    item.textContent = "Ninguna pendiente";
    approvalsEl.appendChild(item);
  } else {
    for (const action of snapshot.aprobacionesPendientes) {
      const chip = document.createElement("span");
      chip.className = "pill pill-warn";
      chip.textContent = `${formatApprovalLabel(action)} (${action})`;
      approvalsEl.appendChild(chip);
    }
  }

  nextStepEl.textContent = snapshot.siguientePaso;
  importedAtEl.textContent = formatDate(snapshot.importadoEn);
}

async function handleFileSelection(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;

  try {
    if (file.size > MAX_IMPORT_BYTES) {
      throw new Error("El archivo excede el límite de 1 MiB.");
    }
    const text = await file.text();
    const projected = normalizeAuditExport(text, file.size);
    await savePersistedSnapshot(deska, projected);
    renderSnapshot(projected);
    setFeedback(`Expediente ${projected.folio} importado correctamente.`, "success");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo importar el archivo JSON.";
    setFeedback(
      currentSnapshot
        ? `${message} Se conserva el expediente ${currentSnapshot.folio}.`
        : message,
      "error",
    );
  } finally {
    input.value = "";
  }
}

async function handleClear() {
  clearButton.disabled = true;
  try {
    await clearPersistedSnapshot(deska);
    renderSnapshot(null);
    setFeedback("Expediente borrado de este panel.", "neutral");
  } catch {
    setFeedback("No se pudo borrar el expediente guardado.", "error");
    clearButton.disabled = !currentSnapshot;
  }
}

async function boot() {
  fileInput.addEventListener("change", handleFileSelection);
  clearButton.addEventListener("click", handleClear);

  if (deska?.ready) {
    await deska.ready();
  }

  const saved = await readPersistedSnapshot(deska).catch(() => null);
  renderSnapshot(saved);
}

void boot();
