import {
  AlertCircle,
  Bot,
  Building2,
  Check,
  LoaderCircle,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import type { ReactNode } from "react";
import { AgentClipAvatar } from "./AgentMascot";
import type { Approval, CaseDetail, Device, PortalCase, Priority, Status } from "@/lib/api";
import type { Impact } from "@/lib/medservice/domain";
import { ResearchSources } from "@/components/ResearchSources";

export const statusNames: Record<Status, string> = {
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
  CANCELLED: "Cancelado",
  SAFETY_ESCALATED: "Escalado a seguridad",
  SAFETY_REVIEW: "En revisión de seguridad",
};

export const priorityName = (priority: Priority | null) =>
  priority
    ? {
        P1: "P1 · Crítica",
        P2: "P2 · Alta",
        P3: "P3 · Media",
        P4: "P4 · Baja",
      }[priority]
    : "Prioridad por definir";

export const impactNames: Record<Impact, string> = {
  NONE: "Sin impacto operativo",
  DEGRADED: "Operación degradada",
  UNAVAILABLE: "Equipo fuera de servicio",
  UNKNOWN: "Impacto por confirmar",
};

export const orderStatusNames: Record<NonNullable<CaseDetail["order"]>["status"], string> = {
  DRAFT: "Borrador",
  APPROVED: "Aprobada",
  SCHEDULED: "Programada",
  IN_PROGRESS: "En curso",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
};

export const approvalStatusNames: Record<Approval["status"], string> = {
  PENDING: "Pendiente",
  APPROVED: "Aprobada",
  REJECTED: "Rechazada",
  EXECUTED: "Ejecutada",
  SUPERSEDED: "Sustituida",
};

export const confidenceNames: Record<"LOW" | "MEDIUM" | "HIGH", string> = {
  HIGH: "Confianza alta",
  MEDIUM: "Confianza media",
  LOW: "Confianza baja",
};

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export const activeSafety = (status: Status) =>
  status === "SAFETY_ESCALATED" || status === "SAFETY_REVIEW";
export const terminal = (status: Status) => status === "CLOSED" || status === "CANCELLED";

export function dateLabel(value: string, timezone?: string) {
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone || undefined,
  }).format(new Date(value));
}

export function Workspace({
  title,
  intro,
  eyebrow,
  meta,
  actions,
  children,
}: {
  title: string;
  intro?: string;
  eyebrow?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bg-surface-studio">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <header className="mb-8 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              {eyebrow && (
                <p className="mb-2 inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-0.5 text-xs font-semibold tracking-wide text-brand-cobalt uppercase dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300">
                  {eyebrow}
                </p>
              )}
              <h1 className="font-display text-4xl leading-none font-bold text-brand-navy sm:text-5xl dark:text-slate-100">
                {title}
              </h1>
              {intro && (
                <p className="mt-3 max-w-[70ch] text-base text-slate-600 dark:text-slate-300">
                  {intro}
                </p>
              )}
            </div>
            {actions}
          </div>
          {meta}
        </header>
        {children}
      </div>
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  badge,
  actions,
  dataGuide,
  className = "",
  children,
}: {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  dataGuide?: string;
  className?: string;
  children: ReactNode;
}) {
  const hasHeaderMeta = Boolean(subtitle || badge || actions);
  return (
    <section
      data-guide={dataGuide}
      className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {hasHeaderMeta ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl leading-tight font-bold text-brand-navy dark:text-slate-100">
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          {actions}
        </div>
      ) : (
        <h2 className="mb-4 font-display text-2xl leading-tight font-bold text-brand-navy dark:text-slate-100">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export function Feedback({
  message,
  tone = "error",
}: {
  message?: string;
  tone?: "error" | "success" | "neutral";
}) {
  if (!message) return null;
  const Icon = tone === "success" ? Check : AlertCircle;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg border p-3 text-base ${
        {
          error:
            "border-red-200 bg-red-50 text-red-900 dark:border-red-800/80 dark:bg-red-950/50 dark:text-red-200",
          success:
            "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-200",
          neutral:
            "border-blue-200 bg-blue-50 text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/50 dark:text-blue-100",
        }[tone]
      }`}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{" "}
      <span className="wrap-anywhere">{message}</span>
    </p>
  );
}

export function Loading({ label = "Cargando…" }: { label?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 py-6 text-slate-700 dark:text-slate-300">
      <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> {label}
    </p>
  );
}

export function StatusChip({ status }: { status: Status }) {
  const color = activeSafety(status)
    ? "border-red-200 bg-red-100 text-red-900 dark:border-red-800/80 dark:bg-red-950/70 dark:text-red-200"
    : terminal(status)
      ? "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
      : status === "SCHEDULED" || status === "IN_PROGRESS" || status === "RESOLVED"
        ? "border-emerald-200 bg-emerald-100 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/70 dark:text-emerald-200"
        : status === "NEEDS_INFORMATION" ||
            status === "NEEDS_REVIEW" ||
            status === "RESOLUTION_REVIEW"
          ? "border-amber-200 bg-amber-100 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-200"
          : "border-blue-200 bg-blue-100 text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/70 dark:text-blue-200";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold ${color}`}
    >
      {statusNames[status]}
    </span>
  );
}

export function PriorityChip({ priority }: { priority: Priority | null }) {
  const styles =
    priority === "P1"
      ? "border-red-200 bg-red-100 text-red-900 dark:border-red-800/80 dark:bg-red-950/70 dark:text-red-200"
      : priority === "P2"
        ? "border-amber-200 bg-amber-100 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-200"
        : priority === "P3"
          ? "border-blue-200 bg-blue-100 text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/70 dark:text-blue-200"
          : "border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-xs font-semibold ${styles}`}
    >
      {priority === "P1" && <ShieldAlert size={13} aria-hidden="true" />}
      {priorityName(priority)}
    </span>
  );
}

export function DeviceFacts({ device, extended = false }: { device: Device; extended?: boolean }) {
  const entries: { label: string; value: string; mono?: boolean }[] = [
    { label: "Equipo", value: device.model },
    { label: "Fabricante", value: device.manufacturer },
    { label: "Serie", value: device.serialNumber, mono: true },
    { label: "Hospital", value: device.hospitalName },
    { label: "Ubicación", value: device.location },
  ];
  if (extended) {
    entries.push(
      { label: "Zona horaria", value: device.timezone },
      { label: "ID del equipo", value: device.id, mono: true },
    );
  }
  return (
    <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      {entries.map((item) => (
        <div
          key={item.label}
          className="rounded-lg border border-slate-100 bg-surface-studio/70 p-3 dark:border-slate-800"
        >
          <dt className="text-xs font-medium text-slate-600 dark:text-slate-400">{item.label}</dt>
          <dd
            className={`mt-0.5 wrap-anywhere font-semibold text-brand-navy dark:text-slate-100 ${item.mono ? "font-mono text-xs sm:text-sm" : ""}`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AssistantLimitationsNotice({
  variant = "portal",
}: {
  variant?: "portal" | "report" | "chat";
}) {
  if (variant === "report") {
    return (
      <div
        role="note"
        aria-label="Limitaciones del agente automatizado"
        className="flex items-start gap-3 rounded-xl border border-amber-300/90 bg-amber-50/90 p-3.5 text-sm text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-100"
      >
        <AgentClipAvatar size={40} mood="alert" animated decorative className="mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-semibold">Agente automatizado con limitaciones de razonamiento</p>
          <p>
            El agente automatizado consulta el catálogo, revisa antecedentes y prepara borradores
            con controles de seguridad: no interpreta fotografías, no realiza diagnóstico clínico ni
            físico y toda recomendación requiere validación humana.
          </p>
        </div>
      </div>
    );
  }

  if (variant === "chat") {
    return (
      <div
        role="note"
        aria-label="Limitaciones del agente de seguimiento"
        className="mb-4 flex items-start gap-3 rounded-xl border border-amber-300/90 bg-amber-50/90 p-3.5 text-sm text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-100"
      >
        <AgentClipAvatar size={40} mood="alert" animated decorative className="mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-semibold">
            Aviso sobre el agente automatizado (limitaciones de razonamiento)
          </p>
          <p>
            Los mensajes de <span className="font-semibold">Agente automatizado</span> se generan
            con modelos y herramientas de apoyo: consulta cobertura, historial y documentos,
            comprueba candidatos y prepara una orden pendiente de aprobación. Pregunta solo por
            datos necesarios que faltan; no interpreta imágenes ni sustituye la evaluación de
            ingeniería biomédica. Ante riesgo inmediato, activa el protocolo del hospital y marca al{" "}
            <span className="font-semibold">911</span>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Alcance y limitaciones del agente automatizado"
      className="mb-6 rounded-2xl border border-amber-300/90 bg-amber-50/90 p-4 text-amber-950 sm:p-5 dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-100"
    >
      <div className="flex items-start gap-3.5">
        <AgentClipAvatar size={52} mood="alert" animated decorative className="mt-0.5" />
        <div className="space-y-1.5 text-sm leading-relaxed">
          <h2 className="font-display text-xl font-bold text-amber-950 dark:text-amber-100">
            Alcance y limitaciones del agente automatizado
          </h2>
          <p>
            El agente automatizado tiene{" "}
            <span className="font-semibold">limitaciones de razonamiento</span>: ordena la
            descripción escrita, consulta herramientas y guarda propuestas de servicio, pero{" "}
            <span className="font-semibold">no diagnostica equipos</span>,{" "}
            <span className="font-semibold">no analiza fotografías automáticamente</span> y{" "}
            <span className="font-semibold">
              no aprueba ni ejecuta órdenes de trabajo por cuenta propia
            </span>
            .
          </p>
          <p className="text-amber-900 dark:text-amber-200">
            Toda prioridad final, revisión de seguridad P1 y programación de visita pasa por
            revisión humana de coordinación. En emergencias activas, no esperes al seguimiento en
            línea: aplica el protocolo local y llama al <span className="font-semibold">911</span>.
          </p>
        </div>
      </div>
    </section>
  );
}

const authorMeta = {
  HOSPITAL: {
    label: "Hospital",
    Icon: Building2,
    cardClass: "border-blue-200 bg-blue-50/60 dark:border-blue-800/70 dark:bg-blue-950/35",
    badgeClass:
      "border-blue-200 bg-white text-blue-950 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200",
  },
  AGENT: {
    label: "Agente automatizado",
    Icon: Bot,
    cardClass: "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60",
    badgeClass:
      "border-slate-300 bg-white text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200",
  },
  COORDINATOR: {
    label: "Coordinación (humano)",
    Icon: UserCheck,
    cardClass:
      "border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/70 dark:bg-emerald-950/35",
    badgeClass:
      "border-emerald-200 bg-white text-emerald-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200",
  },
} as const;

export function MessageList({
  messages,
  timezone,
  emptyLabel = "El reporte no incluye mensajes.",
}: {
  messages: PortalCase["messages"];
  timezone?: string;
  emptyLabel?: string;
}) {
  if (!messages.length) return <p className="text-slate-600 dark:text-slate-400">{emptyLabel}</p>;
  return (
    <ol aria-live="polite" className="space-y-3">
      {messages.map((message) => {
        const meta =
          (authorMeta as Record<string, (typeof authorMeta)[keyof typeof authorMeta]>)[
            message.author
          ] ?? authorMeta.AGENT;
        const Icon = meta.Icon;
        return (
          <li key={message.id} className={`rounded-xl border p-3.5 ${meta.cardClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
              >
                <Icon size={13} aria-hidden="true" />
                {meta.label}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {dateLabel(message.at, timezone)}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed text-slate-900 dark:text-slate-100">
              {message.content}
            </p>
            <ResearchSources research={message.research} />
          </li>
        );
      })}
    </ol>
  );
}
