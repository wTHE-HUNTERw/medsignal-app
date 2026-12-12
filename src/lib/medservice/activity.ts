import { calculatePriority, hold, type DeviceModel, type ServiceCase } from "./domain";

export const agentSummaryStepPrefix = "summary:";

const deviceCategories: Record<DeviceModel["category"], string> = {
  ULTRASOUND: "Ultrasonido",
  PATIENT_MONITOR: "Monitor de signos vitales",
  VENTILATOR: "Ventilador mecánico",
};

const labels: Record<string, string> = {
  get_device: "Identificar el equipo",
  get_contract_and_warranty: "Consultar contrato y garantía",
  get_service_history: "Revisar historial de servicio",
  search_approved_documents: "Buscar documentación aprobada",
  check_parts_inventory: "Comprobar inventario de repuestos",
  list_available_technicians: "Buscar técnicos certificados",
  interpret_report: "Interpretar el reporte y detectar riesgos",
  plan_next_action: "Elegir la siguiente herramienta",
  prepare_work_order: "Preparar borrador y solicitar aprobación",
};

function priorityReason(item: ServiceCase) {
  if (item.priority === "P1" && item.safetyEscalated) {
    let reason = "Se registró una señal de riesgo.";
    if (item.priorityOverride === "P1") {
      reason = "El personal autorizado escaló el caso.";
    } else if (item.safetySignals?.some(({ code }) => code === "SMOKE_OR_FIRE")) {
      reason = "Se reportó humo o fuego.";
    }
    return hold(item) ? reason + " Programación bloqueada hasta la revisión de seguridad." : reason;
  }
  if (item.priority && item.priorityOverride === item.priority) {
    return "El personal autorizado fijó esta prioridad.";
  }
  if (
    item.priority === "P2" &&
    !item.analysisPending &&
    item.intake &&
    calculatePriority(item.intake) === "P2"
  ) {
    return "Fuera de servicio y sin equipo de respaldo.";
  }
  return null;
}

/** Public projection: no raw tool outputs, internal identifiers, contracts or schedules. */
export function agentActivity(item: ServiceCase, deviceModel?: DeviceModel | null) {
  const summary = [];
  // These entries describe saved facts, not additional tool executions.
  if (deviceModel) {
    summary.push({
      id: agentSummaryStepPrefix + "device",
      label: "Equipo verificado en el catálogo",
      status: "OK" as const,
      detail: [
        deviceModel.model,
        deviceModel.manufacturer,
        deviceCategories[deviceModel.category],
      ].join(" · "),
    });
  }
  const reason = priorityReason(item);
  if (reason && item.priority) {
    summary.push({
      id: agentSummaryStepPrefix + "priority",
      label: "Por qué " + item.priority,
      status: "OK" as const,
      detail: reason,
    });
  }
  const run = item.runs.at(-1);
  const pendingApproval = item.approvals.some((a) => a.status === "PENDING");
  const status = hold(item)
    ? "SAFETY_BLOCKED"
    : run?.status === "RUNNING" && item.analysisPending
      ? "RUNNING"
      : run?.status === "FAILED"
        ? "FAILED"
        : item.question
          ? "WAITING_FOR_INFORMATION"
          : pendingApproval
            ? "WAITING_FOR_APPROVAL"
            : ["NEEDS_REVIEW", "SAFETY_REVIEW"].includes(item.status)
              ? "WAITING_FOR_REVIEW"
              : run?.status === "SUCCEEDED"
                ? "COMPLETE"
                : "IDLE";
  const recentEvents = item.timeline
    .filter(
      (e) =>
        ["SAFETY_ESCALATED", "WEB_RESEARCH"].includes(e.type) && (!run || e.at >= run.startedAt),
    )
    .slice(-3);
  return {
    status,
    runId: run?.id ?? null,
    steps: [
      ...summary,
      ...(run?.tools ?? [])
        .filter((t) => Object.hasOwn(labels, t.name))
        .map((t, index) => ({
          id: `${run!.id}:${index}`,
          label: labels[t.name]!,
          status: t.status === "RUNNING" && run?.status !== "RUNNING" ? "FAILED" : t.status,
          detail:
            t.status === "RUNNING" && run?.status !== "RUNNING"
              ? "Ejecución interrumpida; no se aplicaron resultados pendientes"
              : t.status === "RUNNING"
                ? "En ejecución"
                : t.status === "FAILED"
                  ? "No se completó; requiere revisión"
                  : t.name === "prepare_work_order"
                    ? t.resultCount
                      ? "Borrador guardado; no confirma una visita"
                      : "No se encontró una ventana disponible; coordinación debe revisarlo"
                    : t.name === "plan_next_action"
                      ? t.resultCount
                        ? "Herramienta seleccionada por Gemini"
                        : "Se aplicó el flujo local de respaldo"
                      : t.name === "interpret_report"
                        ? t.resultCount
                          ? "Interpretación con Gemini validada"
                          : "Interpretación mediante reglas locales"
                        : t.resultCount
                          ? `${t.resultCount} resultado(s) consultado(s)`
                          : "Sin resultados en el catálogo configurado",
        })),
      ...recentEvents.map((e) => ({
        id: `event:${e.seq}`,
        label:
          e.type === "SAFETY_ESCALATED"
            ? "Escalar el incidente y bloquear acciones operativas"
            : "Consultar fuentes externas con Gemini",
        status: e.type === "SAFETY_ESCALATED" || e.data["outcome"] === "GROUNDED" ? "OK" : "FAILED",
        detail:
          e.type === "SAFETY_ESCALATED"
            ? "Escalamiento registrado; requiere al responsable de seguridad"
            : e.data["outcome"] === "GROUNDED"
              ? "Respuesta con fuentes disponible en la conversación"
              : "No se obtuvo una respuesta web verificada; consulta el aviso en la conversación",
      })),
    ],
  };
}
