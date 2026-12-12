import { CheckCircle2, CircleAlert, Clock3, LoaderCircle, ShieldAlert } from "lucide-react";
import type { PortalCase } from "@/lib/api";
import { agentSummaryStepPrefix } from "@/lib/medservice/activity";

const states = {
  RUNNING: [
    "Agente en ejecución",
    "Consulta herramientas y guarda los resultados. Esta vista se actualiza periódicamente.",
  ],
  WAITING_FOR_INFORMATION: [
    "Necesita un dato tuyo",
    "Responde la pregunta de abajo. El agente retomará la preparación con tu respuesta.",
  ],
  WAITING_FOR_APPROVAL: [
    "Propuesta lista para aprobar",
    "El borrador está guardado. Coordinación debe aprobar antes de confirmar la visita.",
  ],
  WAITING_FOR_REVIEW: [
    "Requiere revisión de coordinación",
    "No se ejecutarán acciones externas mientras el caso esté pendiente de revisión.",
  ],
  SAFETY_BLOCKED: [
    "Acciones bloqueadas por seguridad",
    "El caso está escalado. Solo el responsable autorizado puede permitir que continúe. No esperes al agente ante una emergencia.",
  ],
  FAILED: [
    "Ejecución incompleta",
    "Tu reporte sigue guardado. Coordinación debe revisar el error o reintentar el análisis.",
  ],
  COMPLETE: [
    "Preparación completada",
    "Consulta los resultados y el estado del servicio. Esto no confirma una visita ni libera el equipo.",
  ],
  IDLE: [
    "Pendiente de iniciar",
    "Se mostrarán únicamente acciones realmente ejecutadas. Si no inicia, revisa el envío del reporte en Evidencia.",
  ],
} as const;

export function AgentActivity({ activity }: { activity?: PortalCase["agentActivity"] }) {
  if (!activity) return null;
  const [title, next] = Object.hasOwn(states, activity.status)
    ? states[activity.status as keyof typeof states]
    : states.IDLE;
  const summary = activity.steps.filter((step) => step.id.startsWith(agentSummaryStepPrefix));
  const history = activity.steps.filter((step) => !step.id.startsWith(agentSummaryStepPrefix));
  return (
    <section
      data-guide="agent-activity"
      data-agent-status={activity.status}
      aria-label="Actividad del agente"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start gap-3">
        {activity.status === "RUNNING" ? (
          <LoaderCircle
            aria-hidden="true"
            className="mt-1 shrink-0 animate-spin text-brand-navy dark:text-blue-300"
            size={22}
          />
        ) : activity.status === "SAFETY_BLOCKED" ? (
          <ShieldAlert
            aria-hidden="true"
            className="mt-1 shrink-0 text-red-700 dark:text-red-400"
            size={22}
          />
        ) : (
          <Clock3
            aria-hidden="true"
            className="mt-1 shrink-0 text-brand-navy dark:text-blue-300"
            size={22}
          />
        )}
        <div className="min-w-0">
          <h2 className="font-display text-xl font-bold text-brand-navy dark:text-slate-100">
            Actividad del agente
          </h2>
          <p role="status" className="text-sm font-semibold text-brand-navy dark:text-slate-200">
            {title}
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{next}</p>
        </div>
      </div>
      {summary.length > 0 && (
        <dl aria-label="Verificación y prioridad" className="mt-4 grid gap-2 sm:grid-cols-2">
          {summary.map((step) => (
            <div
              key={step.id}
              className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
            >
              <dt className="text-sm font-semibold text-brand-navy dark:text-slate-100">
                {step.label}
              </dt>
              <dd className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {step.detail}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {history.length > 0 && (
        <ol className="mt-4 space-y-2">
          {history.map((step) => (
            <li
              key={step.id}
              className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50"
            >
              {step.status === "RUNNING" ? (
                <LoaderCircle
                  aria-label="En ejecución"
                  className="mt-0.5 shrink-0 animate-spin text-brand-navy dark:text-blue-300"
                  size={17}
                />
              ) : step.status === "FAILED" ? (
                <CircleAlert
                  aria-label="No completado"
                  className="mt-0.5 shrink-0 text-red-700 dark:text-red-400"
                  size={17}
                />
              ) : (
                <CheckCircle2
                  aria-label="Completado"
                  className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                  size={17}
                />
              )}
              <div className="min-w-0">
                <p className="font-medium text-brand-navy dark:text-slate-100">{step.label}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Registro de ejecuciones reales, no del razonamiento interno del modelo. Datos del catálogo
        configurado; en demo son sintéticos.
      </p>
    </section>
  );
}
