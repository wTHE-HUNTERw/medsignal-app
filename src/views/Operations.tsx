import { useId, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  ClipboardCheck,
  FileText,
  List,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  casePath,
  orderPath,
  read,
  write,
  type Approval,
  type CaseDetail,
  type CaseRow,
  type Page,
  type Priority,
  type Profile,
  type Role,
} from "@/lib/api";
import { roleNames, type Session } from "@/lib/session";
import { messageOf, useResource } from "@/lib/useResource";
import {
  activeSafety,
  approvalStatusNames,
  confidenceNames,
  dateLabel,
  DeviceFacts,
  Feedback,
  impactNames,
  Loading,
  MessageList,
  Panel,
  PriorityChip,
  priorityName,
  StatusChip,
  statusNames,
  Workspace,
} from "@/components/Workspace";
import { SafetyNotice } from "@/components/SafetyNotice";
import { AgentActivity } from "@/components/AgentActivity";
import { approvalNames, CaseActions, type RunAction } from "./CaseActions";

type Navigation = { onNavigate: (path: string) => void };
type Section = "queue" | "approvals" | "orders";

const sectionNames: Record<Section, string> = {
  queue: "Cola de casos",
  approvals: "Aprobaciones",
  orders: "Órdenes de trabajo",
};

const demoTokens: { role: Role; token: string; summary: string }[] = [
  {
    role: "COORDINATOR",
    token: "demo-coordinador",
    summary: "Evalúa casos, ajusta prioridad, pide información y programa órdenes de trabajo.",
  },
  {
    role: "TECHNICIAN",
    token: "demo-tecnico",
    summary: "Consulta órdenes asignadas, inicia visitas y registra hallazgos y repuestos.",
  },
  {
    role: "SAFETY",
    token: "demo-seguridad",
    summary:
      "Atiende escalamientos críticos P1, autoriza reanudación o cierre y exporta bitácoras.",
  },
  {
    role: "HOSPITAL",
    token: "demo-hospital",
    summary: "Busca equipos por serie o QR y da seguimiento a los reportes del hospital.",
  },
  {
    role: "ADMIN",
    token: "demo-admin",
    summary: "Supervisa la cola general de casos y órdenes de trabajo de la organización.",
  },
];

const pageSize = 25;

const actorTypeLabels: Record<"USER" | "AGENT" | "SYSTEM", string> = {
  USER: "Usuario",
  AGENT: "Agente automático",
  SYSTEM: "Sistema",
};

const timelineLabels: Record<string, string> = {
  CASE_CREATED: "Caso creado",
  AGENT_STARTED: "Análisis iniciado",
  AGENT_SUCCEEDED: "Análisis completado",
  AGENT_FAILED: "Error en el análisis",
  APPROVAL_REQUESTED: "Aprobación solicitada",
  APPROVAL_APPROVED: "Aprobación registrada",
  APPROVAL_REJECTED: "Solicitud rechazada",
  SAFETY_ESCALATED: "Alerta de seguridad",
  ORDER_DRAFTED: "Borrador preparado",
  ATTACHMENT_ADDED: "Fotografía recibida",
};

export function SignIn({
  demo,
  onSession,
}: {
  demo: boolean;
  onSession: (session: Session) => void;
}) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tokenInputId = useId();

  async function authenticate(value: string) {
    if (busy || !value.trim()) return;
    setBusy(true);
    setError("");
    try {
      const credential = value.trim();
      const profile = await read<Profile>("/session", { token: credential });
      onSession({ ...profile, token: credential });
    } catch (authError) {
      setError(messageOf(authError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Workspace
      eyebrow="Panel de servicio y coordinación"
      title="Acceso al panel"
      intro="Ingresa el token de la cuenta autorizada por tu organización o selecciona un perfil de demostración."
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Panel
          dataGuide={demo ? undefined : "panel-signin"}
          title="Iniciar sesión"
          subtitle="Autenticación por token de rol operativo."
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void authenticate(token);
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor={tokenInputId} className="field-label">
                Token de acceso
              </label>
              <input
                id={tokenInputId}
                type="password"
                autoComplete="off"
                className="field"
                required
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
            </div>
            <Feedback message={error} />
            <button className="action" disabled={busy || !token.trim()} type="submit">
              {busy ? "Verificando…" : "Ingresar"}
            </button>
          </form>
        </Panel>

        {demo && (
          <Panel
            dataGuide="panel-signin"
            title="Perfiles de demostración"
            subtitle="Acceso directo con datos sintéticos según las responsabilidades de cada rol."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {demoTokens.map(({ role, token: demoToken, summary }) => (
                <article
                  key={role}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-surface-studio/60 p-4 dark:border-slate-800"
                >
                  <div>
                    <p className="font-display text-xl font-bold text-brand-navy dark:text-slate-100">
                      {roleNames[role]}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {summary}
                    </p>
                  </div>
                  <button
                    className="action-secondary mt-4 w-full text-sm"
                    disabled={busy}
                    onClick={() => void authenticate(demoToken)}
                  >
                    Entrar como {roleNames[role].toLowerCase()}
                  </button>
                </article>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </Workspace>
  );
}

const navItems = [
  { id: "queue", href: "/panel", Icon: List },
  { id: "approvals", href: "/panel/aprobaciones", Icon: ClipboardCheck },
  { id: "orders", href: "/panel/ordenes", Icon: Wrench },
] as const;

function PanelNav({ section, role, onNavigate }: Navigation & { section: Section; role: Role }) {
  return (
    <nav
      aria-label="Operación"
      className="mb-6 flex flex-wrap gap-2 border-b border-slate-300 pb-3 dark:border-slate-800"
    >
      {navItems
        .filter(
          (item) =>
            (role !== "TECHNICIAN" || item.id === "orders") &&
            (role !== "ADMIN" || item.id !== "approvals"),
        )
        .map(({ id, href, Icon }) => (
          <button
            key={id}
            className={section === id ? "action" : "action-secondary"}
            aria-current={section === id ? "page" : undefined}
            onClick={() => onNavigate(href)}
          >
            <Icon size={17} aria-hidden="true" /> {sectionNames[id]}
          </button>
        ))}
    </nav>
  );
}

function rowBorderClass(row: CaseRow): string {
  if (activeSafety(row.status) || row.priority === "P1") return "border-l-4 border-l-red-600";
  if (row.priority === "P2") return "border-l-4 border-l-amber-500";
  if (row.priority === "P3") return "border-l-4 border-l-brand-cobalt dark:border-l-blue-500";
  return "border-l-4 border-l-slate-300 dark:border-l-slate-700";
}

function Rows({ rows, section, onNavigate }: Navigation & { rows: CaseRow[]; section: Section }) {
  if (!rows.length) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 bg-surface-studio/50 p-6 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">
        No se encontraron registros que coincidan con los filtros actuales.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.id}>
          <button
            type="button"
            className={`group grid w-full gap-3 rounded-xl border border-slate-200 bg-white px-4 py-4 text-left transition-colors hover:border-brand-cobalt/40 hover:bg-blue-50/40 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.75fr)_auto] sm:items-center dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500/50 dark:hover:bg-slate-800/70 ${rowBorderClass(row)}`}
            onClick={() =>
              onNavigate(
                section === "orders" && row.orderId
                  ? `/panel/ordenes/${row.orderId}`
                  : `/panel/casos/${row.id}`,
              )
            }
          >
            <span className="min-w-0 space-y-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-brand-cobalt dark:text-blue-400">
                  {row.ref}
                </span>
                {row.orderId && (
                  <span className="rounded-md border border-slate-200 bg-surface-studio px-2 py-0.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
                    Orden vinculada
                  </span>
                )}
              </span>
              <span className="block wrap-anywhere text-base font-semibold text-brand-navy dark:text-slate-100">
                {row.device.model} · {row.device.hospitalName}
              </span>
              <span className="block wrap-anywhere text-xs text-slate-600 dark:text-slate-400">
                {row.device.manufacturer} · Serie{" "}
                <span className="font-mono">{row.device.serialNumber}</span> · {row.device.location}
              </span>
            </span>

            <span className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-start">
              <StatusChip status={row.status} />
              <PriorityChip priority={row.priority} />
            </span>

            <span className="flex items-center justify-between gap-3 text-xs text-slate-600 sm:justify-end dark:text-slate-400">
              <span>{dateLabel(row.updatedAt, row.device.timezone)}</span>
              <ArrowRight
                className="shrink-0 text-slate-400 group-hover:text-brand-cobalt dark:group-hover:text-blue-300"
                size={18}
                aria-hidden="true"
              />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Approvals({ approvals, onNavigate }: Navigation & { approvals: Approval[] }) {
  if (!approvals.length) {
    return (
      <p className="rounded-xl border border-dashed border-slate-300 bg-surface-studio/50 p-6 text-center text-slate-600 dark:border-slate-700 dark:text-slate-300">
        No hay aprobaciones pendientes.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {approvals.map((approval) => {
        const messagePreview =
          approval.action === "CUSTOMER_UPDATE" && typeof approval.payload["message"] === "string"
            ? approval.payload["message"]
            : null;
        const schedulePreview =
          approval.action === "SCHEDULE" &&
          typeof approval.payload["technicianId"] === "string" &&
          typeof approval.payload["scheduledStart"] === "string" &&
          typeof approval.payload["scheduledEnd"] === "string"
            ? `Técnico ${approval.payload["technicianId"]} · ${dateLabel(approval.payload["scheduledStart"])} a ${dateLabel(approval.payload["scheduledEnd"])}`
            : null;

        return (
          <li
            key={approval.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-brand-navy dark:text-slate-100">
                  {approvalNames[approval.action]}
                </span>
                <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-200">
                  {approvalStatusNames[approval.status]}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Solicitado por <span className="font-mono font-medium">{approval.requestedBy}</span>{" "}
                · {dateLabel(approval.requestedAt)}
              </p>
              {schedulePreview && (
                <p className="text-sm text-slate-700 dark:text-slate-300">{schedulePreview}</p>
              )}
              {messagePreview && (
                <p className="line-clamp-2 rounded-lg bg-surface-studio px-3 py-2 text-sm text-slate-700 dark:text-slate-300">
                  {messagePreview}
                </p>
              )}
            </div>
            {approval.caseId && (
              <button
                className="action-secondary"
                onClick={() => onNavigate(`/panel/casos/${approval.caseId}`)}
              >
                Revisar solicitud <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Operations({
  section,
  session,
  onNavigate,
  onLogout,
}: Navigation & {
  section: Section;
  session: Session;
  onLogout: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<"" | Priority>("");
  const [searchTerm, setSearchTerm] = useState("");
  const statusFilterId = useId();
  const priorityFilterId = useId();
  const searchInputId = useId();

  const approvals = section === "approvals";
  const path =
    section === "orders" ? "/work-orders" : approvals ? "/approvals" : "/service-requests";
  const query = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if (section === "queue" && status) query.set("status", status);
  const { data, refresh, loading, error } = useResource<Page<CaseRow | Approval>>(
    session.role === "HOSPITAL" ? null : `${path}?${query}`,
    session,
    6000,
  );

  const logout = (
    <button className="action-secondary" onClick={onLogout}>
      <LogOut size={16} aria-hidden="true" /> Cerrar sesión
    </button>
  );

  if (session.role === "HOSPITAL") {
    return (
      <Workspace eyebrow="Portal del hospital" title="Acceso del hospital" actions={logout}>
        <button className="action" onClick={() => onNavigate("/equipo")}>
          Buscar equipo o consultar reportes
        </button>
      </Workspace>
    );
  }

  const allCaseRows = !approvals && data ? (data.items as CaseRow[]) : [];
  const allApprovalRows = approvals && data ? (data.items as Approval[]) : [];

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const filteredRows = allCaseRows.filter((row) => {
    if (priorityFilter && row.priority !== priorityFilter) return false;
    if (!normalizedQuery) return true;
    const haystack = [
      row.ref,
      row.device.model,
      row.device.serialNumber,
      row.device.hospitalName,
      row.device.location,
      row.device.manufacturer,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  const criticalCount = allCaseRows.filter(
    (row) => row.priority === "P1" || activeSafety(row.status),
  ).length;
  const reviewCount = allCaseRows.filter((row) =>
    ["NEEDS_INFORMATION", "NEEDS_REVIEW", "RESOLUTION_REVIEW", "TRIAGED"].includes(row.status),
  ).length;
  const activeVisitCount = allCaseRows.filter((row) =>
    ["SCHEDULED", "IN_PROGRESS"].includes(row.status),
  ).length;

  const scheduleApprovals = allApprovalRows.filter((item) => item.action === "SCHEDULE").length;
  const updateApprovals = allApprovalRows.filter(
    (item) => item.action === "CUSTOMER_UPDATE",
  ).length;
  const closeApprovals = allApprovalRows.filter((item) => item.action === "CLOSE").length;

  return (
    <Workspace
      eyebrow={`Panel de servicio · ${roleNames[session.role]}`}
      title={sectionNames[section]}
      intro={`Sesión activa como ${roleNames[session.role].toLowerCase()}. Supervisa prioridades, alertas de seguridad y órdenes técnicas.`}
      actions={logout}
    >
      <PanelNav section={section} role={session.role} onNavigate={onNavigate} />

      {data && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {approvals ? (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Pendientes visibles
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-brand-navy dark:text-slate-100">
                  {allApprovalRows.length}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Programación de visitas
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-brand-cobalt dark:text-blue-400">
                  {scheduleApprovals}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Actualizaciones hospital
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-brand-navy dark:text-slate-100">
                  {updateApprovals}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Cierres de caso
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-emerald-800 dark:text-emerald-300">
                  {closeApprovals}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  Registros en vista
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-brand-navy dark:text-slate-100">
                  {allCaseRows.length}
                </p>
              </div>
              <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-xs dark:border-red-800/80 dark:bg-red-950/45">
                <p className="text-xs font-semibold tracking-wide text-red-900 uppercase dark:text-red-200">
                  Críticos / Seguridad P1
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-red-900 dark:text-red-200">
                  {criticalCount}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs dark:border-amber-800/80 dark:bg-amber-950/45">
                <p className="text-xs font-semibold tracking-wide text-amber-950 uppercase dark:text-amber-200">
                  Requieren revisión / info
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-amber-950 dark:text-amber-200">
                  {reviewCount}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs dark:border-emerald-800/80 dark:bg-emerald-950/45">
                <p className="text-xs font-semibold tracking-wide text-emerald-900 uppercase dark:text-emerald-200">
                  Programados / En atención
                </p>
                <p className="mt-1 font-display text-3xl font-bold text-emerald-900 dark:text-emerald-200">
                  {activeVisitCount}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      <Panel
        title={
          approvals
            ? "Solicitudes pendientes"
            : section === "orders"
              ? "Visitas y órdenes"
              : "Reportes recibidos"
        }
        subtitle={
          approvals
            ? "Autoriza o rechaza propuestas de agenda, mensajes al hospital y cierres."
            : "Haz clic en cualquier registro para inspeccionar el análisis, el historial y las acciones disponibles."
        }
        badge={
          data && (
            <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
              {approvals ? allApprovalRows.length : filteredRows.length}
            </span>
          )
        }
        actions={
          <button className="action-secondary" onClick={refresh}>
            <RefreshCw size={16} aria-hidden="true" /> Actualizar
          </button>
        }
      >
        {!approvals && (
          <div
            data-guide="panel-filters"
            className="mb-5 grid items-end gap-3 rounded-xl border border-slate-200 bg-surface-studio/60 p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,0.7fr)] dark:border-slate-800"
          >
            <div className="space-y-1.5">
              <label htmlFor={searchInputId} className="field-label text-sm">
                Buscar en resultados
              </label>
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id={searchInputId}
                  className="field pl-9"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Referencia, modelo, serie, hospital o área…"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={priorityFilterId} className="field-label text-sm">
                Prioridad
              </label>
              <select
                id={priorityFilterId}
                className="field"
                value={priorityFilter}
                onChange={(event) => setPriorityFilter(event.target.value as "" | Priority)}
              >
                <option value="">Todas las prioridades</option>
                <option value="P1">P1 · Crítica</option>
                <option value="P2">P2 · Alta</option>
                <option value="P3">P3 · Media</option>
                <option value="P4">P4 · Baja</option>
              </select>
            </div>

            {section === "queue" ? (
              <div className="space-y-1.5">
                <label htmlFor={statusFilterId} className="field-label text-sm">
                  Estado
                </label>
                <select
                  id={statusFilterId}
                  className="field"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="">Todos los estados</option>
                  {Object.entries(statusNames).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="text-xs text-slate-600 md:pb-2 dark:text-slate-400">
                Mostrando {filteredRows.length} de {allCaseRows.length} registros cargados.
              </div>
            )}
          </div>
        )}

        <Feedback message={error} />
        {loading && <Loading />}
        {data &&
          (approvals ? (
            <Approvals approvals={allApprovalRows} onNavigate={onNavigate} />
          ) : (
            <Rows rows={filteredRows} section={section} onNavigate={onNavigate} />
          ))}

        {Boolean(offset || data?.items.length === pageSize) && (
          <div className="mt-5 flex gap-2">
            <button
              className="action-secondary"
              disabled={!offset || loading}
              onClick={() => setOffset((value) => value - pageSize)}
            >
              Anterior
            </button>
            <button
              className="action-secondary"
              disabled={data?.items.length !== pageSize || loading}
              onClick={() => setOffset((value) => value + pageSize)}
            >
              Siguiente
            </button>
          </div>
        )}
      </Panel>
    </Workspace>
  );
}

export function CaseWorkspace({
  session,
  id,
  order,
  onNavigate,
}: Navigation & { session: Session; id: string; order: boolean }) {
  const { data, error, loading, refresh } = useResource<CaseDetail>(
    order ? orderPath(id) : casePath(id),
    session,
    4500,
  );
  const [busy, setBusy] = useState(false);
  const [failure, fail] = useState("");
  const [notice, note] = useState("");

  const run: RunAction = async (path, body, success, after) => {
    if (busy) return;
    setBusy(true);
    fail("");
    note("");
    try {
      const result = await write(path, body, session);
      await after?.(result);
      note(success);
    } catch (actionError) {
      fail(messageOf(actionError));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const section = order || session.role === "TECHNICIAN" ? "orders" : "queue";

  return (
    <Workspace
      eyebrow={`Coordinación y servicio · ${roleNames[session.role]}`}
      title={data ? `Caso ${data.ref}` : order ? "Detalle de orden" : "Detalle de caso"}
      intro={
        data
          ? `${data.device.model} · ${data.device.hospitalName} (${data.device.location})`
          : undefined
      }
      actions={
        <button
          className="action-secondary"
          onClick={() => onNavigate(section === "orders" ? "/panel/ordenes" : "/panel")}
        >
          Volver a {section === "orders" ? "órdenes" : "casos"}
        </button>
      }
    >
      <PanelNav section={section} role={session.role} onNavigate={onNavigate} />
      {loading && <Loading />}
      {(error || failure || notice) && (
        <div className="mb-5 space-y-3">
          <Feedback message={failure || error} />
          <Feedback tone="success" message={notice} />
        </div>
      )}
      {error && !data && (
        <button className="action-secondary" onClick={refresh}>
          Reintentar
        </button>
      )}

      {data && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Estado y prioridad
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusChip status={data.status} />
                <PriorityChip priority={data.priority} />
              </div>
              {data.assessment && (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                  Revisión humana: {data.assessment.requiresHumanReview ? "Requerida" : "Estándar"}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Tiempos del caso
              </p>
              <p className="mt-2 text-sm font-semibold text-brand-navy dark:text-slate-100">
                Creado: {dateLabel(data.createdAt, data.device.timezone)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Actualizado: {dateLabel(data.updatedAt, data.device.timezone)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Contrato y SLA
              </p>
              {data.contract ? (
                <>
                  <p className="mt-2 text-sm font-semibold text-brand-navy dark:text-slate-100">
                    {data.contract.type}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {data.warrantyActive ? "Garantía vigente" : "Garantía no vigente"}
                    {data.priority
                      ? ` · SLA ${data.priority}: ${data.contract.slaHours[data.priority]} h`
                      : ""}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Sin contrato registrado
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Alertas y registros
              </p>
              <p className="mt-2 text-sm font-semibold text-brand-navy dark:text-slate-100">
                {data.safetySignals.length} señal(es) · {data.attachments.length} foto(s)
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {data.messages.length} mensaje(s) · {data.timeline.length} evento(s)
              </p>
            </div>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.78fr)]">
            <div className="min-w-0 space-y-6">
              <SafetyNotice data={data} />
              <AgentActivity activity={data.agentActivity} />

              <Panel
                title="Estado y equipo"
                subtitle="Datos técnicos del equipo, cobertura de contrato e historial previo."
              >
                <div className="mb-4 flex flex-wrap items-center gap-2.5">
                  <StatusChip status={data.status} />
                  <PriorityChip priority={data.priority} />
                  {data.crmCaseId && (
                    <span className="rounded-full border border-slate-200 bg-surface-studio px-3 py-0.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
                      CRM {data.crmCaseId}
                    </span>
                  )}
                </div>

                <DeviceFacts device={data.device} extended />

                {data.contract && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-surface-studio/70 p-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-brand-navy dark:text-slate-100">
                        Contrato {data.contract.type}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          data.warrantyActive
                            ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {data.warrantyActive ? "Garantía vigente" : "Garantía no vigente"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Vigencia: {data.contract.start} a {data.contract.end} · Fin de garantía:{" "}
                      {data.contract.warrantyEndsAt}
                    </p>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                      {(["P1", "P2", "P3", "P4"] as const).map((level) => (
                        <div
                          key={level}
                          className={`rounded-lg border px-2 py-1.5 text-xs ${
                            data.priority === level
                              ? "border-brand-cobalt bg-brand-cobalt/10 font-bold text-brand-cobalt dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300"
                              : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          }`}
                        >
                          <span className="block font-mono">{level}</span>
                          <span>{data.contract!.slaHours[level]} h</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {data.history.length > 0 && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      Historial previo del equipo
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
                      {data.history.map((entry, index) => (
                        <li key={index}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Panel>

              {data.intake && (
                <Panel
                  dataGuide="case-intake"
                  title="Triaje e información recopilada"
                  subtitle="Hechos estructurados extraídos del reporte escrito del hospital."
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-slate-200 bg-surface-studio px-3 py-1 text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
                      {impactNames[data.intake.operationalImpact]}
                    </span>
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        data.intake.backupAvailable === true
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : data.intake.backupAvailable === false
                            ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200"
                            : "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {data.intake.backupAvailable === true
                        ? "Sí cuenta con respaldo"
                        : data.intake.backupAvailable === false
                          ? "Sin equipo de respaldo"
                          : "Respaldo por confirmar"}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        Síntomas
                      </p>
                      {data.intake.symptoms.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {data.intake.symptoms.map((item, index) => (
                            <span
                              key={index}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/50 dark:text-blue-200"
                            >
                              {item}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                          Sin síntomas estructurados.
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        Campos faltantes
                      </p>
                      {data.intake.missingFields.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {data.intake.missingFields.map((field, index) => (
                            <span
                              key={index}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200"
                            >
                              {field}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-sm text-emerald-800 dark:text-emerald-300">
                          Información inicial completa.
                        </p>
                      )}
                    </div>
                  </div>

                  {data.intake.observedEvidence.length > 0 && (
                    <div className="mt-4">
                      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        Evidencia observada
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
                        {data.intake.observedEvidence.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {data.intake.actionsAlreadyTaken.length > 0 && (
                    <div className="mt-4">
                      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                        Acciones previas del hospital
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
                        {data.intake.actionsAlreadyTaken.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Panel>
              )}

              <Panel
                dataGuide="case-analysis"
                title="Reporte y análisis"
                subtitle="Evaluación automatizada, hipótesis técnicas y conversación completa."
              >
                {data.assessment && (
                  <div className="mb-5 space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-surface-studio/60 p-4 dark:border-slate-800">
                      <p className="font-semibold text-brand-navy dark:text-slate-100">
                        {data.assessment.summary}
                      </p>
                      <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">
                        {data.assessment.proposedAction}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono font-semibold text-brand-navy dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                          Certificación: {data.assessment.requiredCertification}
                        </span>
                        {data.assessment.possiblePartNumbers.map((part) => (
                          <span
                            key={part}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            Parte: {part}
                          </span>
                        ))}
                      </div>
                    </div>

                    {data.assessment.aiSummary && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                            <Bot size={14} aria-hidden="true" />
                            Resumen{" "}
                            {data.assessment.aiSummary.source === "GEMINI"
                              ? "generado con Gemini"
                              : "por reglas"}
                          </p>
                          <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
                            Apoyo automatizado · validar datos
                          </span>
                        </div>
                        <p className="mb-2 text-sm text-slate-900 dark:text-slate-100">
                          {data.assessment.aiSummary.summary}
                        </p>
                        {data.assessment.aiSummary.fallbackReason &&
                          data.assessment.aiSummary.fallbackReason !== "SAFETY_BYPASS" && (
                            <p
                              role="status"
                              className="mb-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200"
                            >
                              Análisis limitado: se aplicaron reglas locales porque el análisis de
                              IA no estuvo disponible o no pasó la validación. Revisa los datos
                              antes de aprobar la orden.
                            </p>
                          )}
                        {data.assessment.aiSummary.symptoms.length > 0 && (
                          <ul className="list-disc pl-5 text-sm text-slate-800 dark:text-slate-200">
                            {data.assessment.aiSummary.symptoms.map((symptom, index) => (
                              <li key={index}>{symptom}</li>
                            ))}
                          </ul>
                        )}
                        {data.assessment.aiSummary.facts.length > 0 && (
                          <ul className="mt-1 list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">
                            {data.assessment.aiSummary.facts.map((fact, index) => (
                              <li key={index}>{fact}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {data.assessment.nextBestQuestion && (
                      <Feedback
                        message={`Siguiente pregunta sugerida: ${data.assessment.nextBestQuestion}`}
                        tone="neutral"
                      />
                    )}

                    {data.assessment.hypotheses.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                          Hipótesis técnicas
                        </p>
                        {data.assessment.hypotheses.map((hypothesis) => (
                          <div
                            key={hypothesis.label}
                            className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-brand-navy dark:text-slate-100">
                                {hypothesis.label}
                              </p>
                              <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300">
                                {confidenceNames[
                                  hypothesis.confidence as keyof typeof confidenceNames
                                ] ?? hypothesis.confidence}
                              </span>
                            </div>
                            {hypothesis.evidenceFor.length > 0 && (
                              <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                                <span className="font-semibold">A favor:</span>{" "}
                                {hypothesis.evidenceFor.join(" · ")}
                              </p>
                            )}
                            {hypothesis.evidenceAgainst.length > 0 && (
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                <span className="font-semibold">En contra:</span>{" "}
                                {hypothesis.evidenceAgainst.join(" · ")}
                              </p>
                            )}
                            {hypothesis.sourceReferences.length > 0 && (
                              <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                                Ref: {hypothesis.sourceReferences.join(", ")}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {data.safetySignals.length > 0 && (
                  <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-950 dark:border-red-800/80 dark:bg-red-950/50 dark:text-red-100">
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-bold">
                      <ShieldAlert size={16} aria-hidden="true" /> Señales de seguridad detectadas
                    </p>
                    <ul className="space-y-1.5 text-sm">
                      {data.safetySignals.map((signal) => (
                        <li
                          key={`${signal.code}:${signal.evidence}`}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <span className="rounded-md bg-red-100 px-2 py-0.5 font-mono text-xs font-bold text-red-900 dark:bg-red-900/70 dark:text-red-100">
                            {signal.code}
                          </span>
                          <span>{signal.evidence}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    Historial de mensajes ({data.messages.length})
                  </p>
                  <MessageList messages={data.messages} timezone={data.device.timezone} />
                </div>

                {data.sources.map((source) => (
                  <details
                    className="mt-4 rounded-xl border border-slate-200 bg-surface-studio/50 p-3.5 dark:border-slate-800"
                    key={source.id}
                  >
                    <summary className="flex cursor-pointer items-center justify-between gap-2 font-semibold text-brand-navy dark:text-slate-100">
                      <span className="inline-flex items-center gap-2">
                        <FileText size={16} aria-hidden="true" />
                        {source.title} · {source.section}
                      </span>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        v{source.version}
                      </span>
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">
                      {source.text}
                    </p>
                  </details>
                ))}
              </Panel>

              {data.runs && data.runs.length > 0 && (
                <Panel
                  title="Ejecuciones del análisis automático"
                  subtitle="Trazabilidad técnica de modelos y herramientas utilizadas."
                  badge={
                    <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
                      {data.runs.length}
                    </span>
                  }
                >
                  {(() => {
                    const latest = data.runs[data.runs.length - 1]!;
                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-surface-studio/70 p-3.5 text-sm dark:border-slate-800">
                          <div className="space-y-0.5">
                            <p className="inline-flex items-center gap-1.5 font-semibold text-brand-navy dark:text-slate-100">
                              <Activity size={15} aria-hidden="true" /> Última ejecución:{" "}
                              {latest.status}
                            </p>
                            <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                              {latest.model} · skill {latest.skillVersion}
                            </p>
                          </div>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {dateLabel(latest.startedAt, data.device.timezone)}
                          </span>
                        </div>

                        {latest.errorCode && (
                          <p className="text-xs font-medium text-red-800 dark:text-red-300">
                            Código de error: {latest.errorCode}
                          </p>
                        )}

                        <details className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                          <summary className="cursor-pointer text-sm font-semibold text-brand-navy dark:text-slate-100">
                            Ver detalle de ejecuciones y herramientas ({data.runs.length})
                          </summary>
                          <div className="mt-3 space-y-3">
                            {data.runs
                              .slice()
                              .reverse()
                              .map((entry) => (
                                <div
                                  key={entry.id}
                                  className="rounded-lg border border-slate-200 bg-surface-studio/50 p-3 text-xs dark:border-slate-800"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-brand-navy dark:text-slate-100">
                                    <span>
                                      {entry.status} ·{" "}
                                      <span className="font-mono">{entry.model}</span>
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-400">
                                      {dateLabel(entry.startedAt, data.device.timezone)}
                                    </span>
                                  </div>
                                  {entry.tools.length > 0 && (
                                    <ul className="mt-2 space-y-1 text-slate-700 dark:text-slate-300">
                                      {entry.tools.map((tool, index) => (
                                        <li key={index} className="wrap-anywhere font-mono">
                                          {tool.name} · {tool.status} · {tool.durationMs} ms ·{" "}
                                          {tool.resultCount} res.
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              ))}
                          </div>
                        </details>
                      </div>
                    );
                  })()}
                </Panel>
              )}

              <Panel
                title="Bitácora"
                subtitle="Registro cronológico de cambios de estado y eventos."
              >
                {data.timeline.length ? (
                  <ol className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data.timeline
                      .slice()
                      .reverse()
                      .map((entry) => (
                        <li
                          key={entry.seq}
                          className="flex flex-wrap items-center justify-between gap-2 py-3"
                        >
                          <div className="space-y-1">
                            <p className="font-semibold text-brand-navy dark:text-slate-100">
                              {entry.type === "STATUS_CHANGED"
                                ? statusNames[entry.status]
                                : (timelineLabels[entry.type] ?? entry.type)}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusChip status={entry.status} />
                              <span className="rounded-md border border-slate-200 bg-surface-studio px-2 py-0.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
                                {actorTypeLabels[entry.actorType as keyof typeof actorTypeLabels] ??
                                  entry.actorType}
                              </span>
                            </div>
                          </div>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {dateLabel(entry.at, data.device.timezone)}
                          </span>
                        </li>
                      ))}
                  </ol>
                ) : (
                  <p className="text-slate-600 dark:text-slate-400">
                    Aún no hay eventos registrados.
                  </p>
                )}
              </Panel>
            </div>

            <CaseActions key={data.id} data={data} session={session} run={run} busy={busy} />
          </div>
        </div>
      )}
    </Workspace>
  );
}
