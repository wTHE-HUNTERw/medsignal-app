import { useState, type FormEvent, type ReactNode } from "react";
import { Download } from "lucide-react";
import {
  approvalPath,
  casePath,
  downloadPhoto,
  orderPath,
  saveFile,
  type Approval,
  type CaseDetail,
  type Technician,
} from "@/lib/api";
import type { Session } from "@/lib/session";
import { useResource } from "@/lib/useResource";
import {
  activeSafety,
  approvalStatusNames,
  dateLabel,
  Feedback,
  formatBytes,
  orderStatusNames,
  Panel,
  terminal,
} from "@/components/Workspace";

export type RunAction = (
  path: string,
  body: unknown,
  success: string,
  after?: (result: unknown) => void | Promise<void>,
) => Promise<void>;

export const approvalNames: Record<Approval["action"], string> = {
  SCHEDULE: "Programar visita",
  CUSTOMER_UPDATE: "Publicar actualización",
  CLOSE: "Cerrar caso",
};

function text(data: FormData, field: string) {
  return String(data.get(field) ?? "").trim();
}

function ActionForm({
  busy,
  label,
  onSubmit,
  children,
}: {
  busy: boolean;
  label: string;
  onSubmit: (data: FormData) => void;
  children: ReactNode;
}) {
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(new FormData(event.currentTarget));
      }}
    >
      {children}
      <button className="action" disabled={busy} type="submit">
        {label}
      </button>
    </form>
  );
}

function Reason() {
  return (
    <label className="field-label">
      Justificación
      <input name="reason" required maxLength={1000} className="field" />
    </label>
  );
}

function ApprovalDecision({
  approval,
  run,
  busy,
}: {
  approval: Approval;
  run: RunAction;
  busy: boolean;
}) {
  function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const reason = text(new FormData(event.currentTarget), "reason");
    if (!reason) return;
    const action = button?.value === "reject" ? "reject" : "approve";
    void run(
      `${approvalPath(approval.id)}/${action}`,
      { reason },
      action === "reject" ? "Solicitud rechazada." : "Aprobación registrada.",
    );
  }

  return (
    <form className="mt-3 space-y-3" onSubmit={decide}>
      <Reason />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="action" disabled={busy} value="approve">
          Aprobar solicitud
        </button>
        <button type="submit" className="action-danger" disabled={busy} value="reject">
          Rechazar solicitud
        </button>
      </div>
    </form>
  );
}

function localInput(value: string | number) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function DraftForm({
  data,
  session,
  busy,
  run,
}: {
  data: CaseDetail;
  session: Session;
  busy: boolean;
  run: RunAction;
}) {
  const { data: roster, error } = useResource<{ items: Technician[] }>("/technicians", session);
  const certification = data.order?.certification ?? data.assessment?.requiredCertification;
  const technicians =
    roster?.items.filter(
      (entry) => !certification || entry.certifications.includes(certification),
    ) ?? [];
  const [invalidWindow, setInvalidWindow] = useState(false);
  const proposedStart = data.order?.scheduledStart;
  const proposedEnd = data.order?.scheduledEnd;

  return (
    <details
      className="border-t border-slate-200 pt-4 dark:border-slate-800"
      open={!data.order || undefined}
    >
      <summary className="cursor-pointer font-semibold text-brand-navy dark:text-slate-100">
        {data.order ? "Editar propuesta" : "Preparar orden de trabajo"}
      </summary>
      <div className="mt-3">
        <Feedback message={error} />
        <ActionForm
          busy={busy || !technicians.length}
          label="Guardar borrador"
          onSubmit={(fields) => {
            const start = new Date(text(fields, "start"));
            const end = new Date(text(fields, "end"));
            const valid =
              Number.isFinite(start.getTime()) &&
              Number.isFinite(end.getTime()) &&
              end > start &&
              start.getTime() > Date.now();
            setInvalidWindow(!valid);
            if (valid) {
              void run(
                `${casePath(data.id)}/work-order/draft`,
                {
                  technicianId: text(fields, "technician"),
                  start: start.toISOString(),
                  end: end.toISOString(),
                },
                "Borrador guardado. La propuesta requiere aprobación.",
              );
            }
          }}
        >
          <label className="field-label">
            Técnico
            <select
              key={`${Boolean(roster)}:${data.order?.technicianId ?? ""}`}
              className="field"
              name="technician"
              defaultValue={data.order?.technicianId ?? ""}
              required
            >
              <option value="" disabled>
                {roster ? "Selecciona un técnico" : "Cargando técnicos…"}
              </option>
              {technicians.map((technician) => (
                <option key={technician.id} value={technician.id}>
                  {technician.name} · {technician.region}
                </option>
              ))}
            </select>
          </label>
          {roster && technicians.length === 0 && (
            <Feedback message="No hay técnicos con la certificación requerida." tone="neutral" />
          )}
          <label className="field-label">
            Inicio (hora local del navegador)
            <input
              className="field"
              type="datetime-local"
              name="start"
              min={localInput(Date.now() + 60000)}
              defaultValue={localInput(
                Math.max(
                  proposedStart ? Date.parse(proposedStart) : 0,
                  Math.ceil(Date.now() / 60000) * 60000 + 120000,
                ),
              )}
              required
            />
          </label>
          <label className="field-label">
            Fin (hora local del navegador)
            <input
              className="field"
              type="datetime-local"
              name="end"
              min={localInput(Date.now() + 120000)}
              defaultValue={localInput(
                Math.max(
                  proposedEnd ? Date.parse(proposedEnd) : 0,
                  Math.ceil(Date.now() / 60000) * 60000 + 3720000,
                ),
              )}
              required
            />
          </label>
          <Feedback
            message={
              invalidWindow
                ? "Elige una ventana futura con una hora de fin posterior al inicio."
                : undefined
            }
          />
        </ActionForm>
      </div>
    </details>
  );
}

export function CaseActions({
  data,
  session,
  run,
  busy,
}: {
  data: CaseDetail;
  session: Session;
  run: RunAction;
  busy: boolean;
}) {
  const [photoError, setPhotoError] = useState("");
  const path = casePath(data.id);
  const order = data.order;
  const coordinator = session.role === "COORDINATOR";
  const security = session.role === "SAFETY";
  const technician = session.role === "TECHNICIAN";
  const canClose = data.safetyEscalated ? security : coordinator;
  const held = activeSafety(data.status);
  const closed = terminal(data.status);
  const approvals = data.approvals ?? [];
  const closing = approvals.find(
    (item) => item.action === "CLOSE" && ["PENDING", "APPROVED"].includes(item.status),
  );
  const resolution = ["RESOLUTION_REVIEW", "RESOLVED"].includes(data.status);
  const pending = approvals.filter(
    (item) => item.status === "PENDING" && (item.action === "CLOSE" ? canClose : coordinator),
  );
  const decided = approvals.filter((item) => item.status !== "PENDING");
  const lastRun = data.runs?.at(-1);
  const scheduling =
    ["NEEDS_REVIEW", "APPROVED"].includes(data.status) && data.priority && coordinator && !held;

  return (
    <aside
      data-guide="case-actions"
      className="min-w-0 space-y-6"
      aria-label="Acciones del expediente"
    >
      {(order || scheduling) && (
        <Panel
          title="Orden de trabajo"
          badge={
            order && (
              <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
                {orderStatusNames[order.status]}
              </span>
            )
          }
        >
          <div className="space-y-4">
            {order && (
              <>
                <p className="font-semibold text-brand-navy dark:text-slate-100">{order.summary}</p>
                <p className="text-sm text-slate-700 dark:text-slate-300">{order.instructions}</p>

                <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-100 bg-surface-studio/70 p-2.5 dark:border-slate-800">
                    <dt className="text-slate-500 dark:text-slate-400">Certificación</dt>
                    <dd className="mt-0.5 wrap-anywhere font-mono font-semibold text-brand-navy dark:text-slate-100">
                      {order.certification}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-surface-studio/70 p-2.5 dark:border-slate-800">
                    <dt className="text-slate-500 dark:text-slate-400">Técnico asignado</dt>
                    <dd className="mt-0.5 wrap-anywhere font-mono font-semibold text-brand-navy dark:text-slate-100">
                      {order.technicianId}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-surface-studio/70 p-2.5 sm:col-span-2 dark:border-slate-800">
                    <dt className="text-slate-500 dark:text-slate-400">Ventana programada</dt>
                    <dd className="mt-0.5 font-semibold text-brand-navy dark:text-slate-100">
                      {dateLabel(order.scheduledStart, data.device.timezone)} a{" "}
                      {dateLabel(order.scheduledEnd, data.device.timezone)}
                    </dd>
                  </div>
                  {order.approvedBy && (
                    <div className="rounded-lg border border-slate-100 bg-surface-studio/70 p-2.5 sm:col-span-2 dark:border-slate-800">
                      <dt className="text-slate-500 dark:text-slate-400">Aprobada por</dt>
                      <dd className="mt-0.5 wrap-anywhere font-mono font-semibold text-brand-navy dark:text-slate-100">
                        {order.approvedBy}
                      </dd>
                    </div>
                  )}
                </dl>

                {order.partNumbers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">
                      Repuestos:
                    </span>
                    {order.partNumbers.map((part) => (
                      <span
                        key={part}
                        className="rounded-md border border-slate-200 bg-surface-studio px-2 py-0.5 font-mono text-brand-navy dark:border-slate-700 dark:text-slate-100"
                      >
                        {part}
                      </span>
                    ))}
                  </div>
                )}

                {order.tools.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">
                      Herramientas:
                    </span>
                    {order.tools.map((tool) => (
                      <span
                        key={tool}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {tool}
                      </span>
                    ))}
                  </div>
                )}

                {order.status === "APPROVED" && coordinator && !held && (
                  <>
                    {Date.parse(order.scheduledStart) <= Date.now() && (
                      <Feedback
                        tone="neutral"
                        message="La ventana propuesta venció. Edita el borrador y solicita una nueva aprobación antes de programar."
                      />
                    )}
                    <button
                      className="action"
                      disabled={busy || Date.parse(order.scheduledStart) <= Date.now()}
                      onClick={() =>
                        void run(`${orderPath(order.id)}/schedule`, undefined, "Visita programada.")
                      }
                    >
                      Programar visita
                    </button>
                  </>
                )}
                {order.status === "SCHEDULED" && technician && !held && (
                  <button
                    className="action"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        `${orderPath(order.id)}/start`,
                        undefined,
                        "Inicio de la visita registrado.",
                      )
                    }
                  >
                    Registrar inicio
                  </button>
                )}
                {order.status === "IN_PROGRESS" && technician && !held && (
                  <ActionForm
                    busy={busy}
                    label="Registrar trabajo realizado"
                    onSubmit={(fields) =>
                      void run(
                        `${orderPath(order.id)}/complete`,
                        {
                          findings: text(fields, "findings"),
                          actions: text(fields, "actions"),
                          usedParts: text(fields, "parts")
                            .split(",")
                            .map((value) => value.trim())
                            .filter(Boolean),
                        },
                        "Trabajo registrado. La orden está en revisión de cierre.",
                      )
                    }
                  >
                    <label className="field-label">
                      Hallazgos
                      <textarea className="field" name="findings" required maxLength={4000} />
                    </label>
                    <label className="field-label">
                      Acciones realizadas
                      <textarea className="field" name="actions" required maxLength={4000} />
                    </label>
                    <label className="field-label">
                      Repuestos utilizados, separados por comas
                      <input
                        className="field"
                        name="parts"
                        maxLength={2019}
                        pattern="[^,]{1,100}(,[^,]{1,100}){0,19}"
                        title="Hasta 20 repuestos, máximo 100 caracteres por elemento, separados por comas."
                      />
                    </label>
                  </ActionForm>
                )}
                {order.resolution && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-surface-studio/70 p-3.5 text-sm dark:border-slate-800">
                    <div>
                      <p className="font-semibold text-brand-navy dark:text-slate-100">Hallazgos</p>
                      <p className="whitespace-pre-wrap wrap-anywhere text-slate-700 dark:text-slate-300">
                        {order.resolution.findings}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-brand-navy dark:text-slate-100">
                        Acciones realizadas
                      </p>
                      <p className="whitespace-pre-wrap wrap-anywhere text-slate-700 dark:text-slate-300">
                        {order.resolution.actions}
                      </p>
                    </div>
                    {order.resolution.usedParts.length > 0 && (
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        <span className="font-semibold">Repuestos utilizados:</span>{" "}
                        {order.resolution.usedParts.join(", ")}
                      </p>
                    )}
                    {order.resolution.report &&
                      order.resolution.report !== order.resolution.findings &&
                      order.resolution.report !== order.resolution.actions && (
                        <div>
                          <p className="font-semibold text-brand-navy dark:text-slate-100">
                            Reporte técnico
                          </p>
                          <p className="whitespace-pre-wrap wrap-anywhere text-slate-700 dark:text-slate-300">
                            {order.resolution.report}
                          </p>
                        </div>
                      )}
                  </div>
                )}
              </>
            )}
            {scheduling && (
              <DraftForm
                key={order?.id ?? "new"}
                data={data}
                session={session}
                busy={busy}
                run={run}
              />
            )}
          </div>
        </Panel>
      )}

      {(pending.length > 0 || decided.length > 0 || (canClose && resolution && !held)) && (
        <Panel
          title="Aprobaciones"
          badge={
            pending.length > 0 && (
              <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-200">
                {pending.length} pendiente{pending.length === 1 ? "" : "s"}
              </span>
            )
          }
        >
          <div className="space-y-5">
            {pending.map((approval) => (
              <section
                key={approval.id}
                className="border-b border-slate-200 pb-4 last:border-0 last:pb-0 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-brand-navy dark:text-slate-100">
                    {approvalNames[approval.action]}
                  </h3>
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {dateLabel(approval.requestedAt, data.device.timezone)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Solicitado por <span className="font-mono">{approval.requestedBy}</span>
                </p>
                {approval.action === "CUSTOMER_UPDATE" &&
                  typeof approval.payload["message"] === "string" && (
                    <p className="mt-2 whitespace-pre-wrap wrap-anywhere rounded-lg bg-surface-studio p-2.5 text-sm text-slate-700 dark:text-slate-300">
                      {approval.payload["message"]}
                    </p>
                  )}
                {approval.action === "SCHEDULE" &&
                  typeof approval.payload["technicianId"] === "string" &&
                  typeof approval.payload["scheduledStart"] === "string" &&
                  typeof approval.payload["scheduledEnd"] === "string" && (
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                      Técnico {approval.payload["technicianId"]} ·{" "}
                      {dateLabel(approval.payload["scheduledStart"], data.device.timezone)} a{" "}
                      {dateLabel(approval.payload["scheduledEnd"], data.device.timezone)}
                    </p>
                  )}
                {!held && <ApprovalDecision approval={approval} run={run} busy={busy} />}
              </section>
            ))}

            {canClose &&
              resolution &&
              !held &&
              (closing?.status === "APPROVED" ? (
                <button
                  className="action"
                  disabled={busy}
                  onClick={() => void run(`${path}/close`, undefined, "Caso cerrado.")}
                >
                  Cerrar caso
                </button>
              ) : (
                !closing && (
                  <button
                    className="action-secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        `${path}/close-approval`,
                        undefined,
                        "Solicitud de cierre registrada.",
                      )
                    }
                  >
                    Solicitar aprobación de cierre
                  </button>
                )
              ))}

            {decided.length > 0 && (
              <details className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <summary className="cursor-pointer text-sm font-semibold text-brand-navy dark:text-slate-100">
                  Historial de aprobaciones ({decided.length})
                </summary>
                <ul className="mt-3 space-y-2.5">
                  {decided.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-slate-200 bg-surface-studio/60 p-3 text-xs dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-brand-navy dark:text-slate-100">
                          {approvalNames[item.action]}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                          {approvalStatusNames[item.status]}
                        </span>
                      </div>
                      {item.reviewerId && (
                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                          Revisó <span className="font-mono">{item.reviewerId}</span>
                          {item.decidedAt
                            ? ` · ${dateLabel(item.decidedAt, data.device.timezone)}`
                            : ""}
                        </p>
                      )}
                      {item.reason && (
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{item.reason}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </Panel>
      )}

      {security && held && (
        <Panel
          title="Revisión de seguridad"
          subtitle="Autoriza la reanudación o mantén la detención P1."
        >
          <ActionForm
            busy={busy}
            label="Registrar decisión"
            onSubmit={(fields) =>
              void run(
                `${path}/safety-review`,
                {
                  disposition: text(fields, "disposition"),
                  reason: text(fields, "reason"),
                },
                "Decisión de seguridad registrada.",
              )
            }
          >
            <label className="field-label">
              Decisión
              <select className="field" name="disposition">
                <option value="REVIEW">Mantener en revisión</option>
                <option value="RESUME">Autorizar continuación</option>
                <option value="CLOSE">Solicitar cierre de seguridad</option>
              </select>
            </label>
            <Reason />
          </ActionForm>
        </Panel>
      )}

      {coordinator && !closed && !held && (
        <Panel
          title="Gestión del caso"
          subtitle="Herramientas de coordinación para seguimiento y prioridad."
        >
          <div className="space-y-4 divide-y divide-slate-200 dark:divide-slate-800">
            {["INTAKE", "NEEDS_INFORMATION", "TRIAGED", "NEEDS_REVIEW"].includes(data.status) && (
              <details className="pb-3">
                <summary className="cursor-pointer font-semibold text-brand-navy dark:text-slate-100">
                  Pedir información
                </summary>
                <div className="mt-3">
                  <ActionForm
                    busy={busy}
                    label="Enviar pregunta"
                    onSubmit={(fields) =>
                      void run(
                        `${path}/request-information`,
                        { content: text(fields, "question") },
                        "Pregunta enviada.",
                      )
                    }
                  >
                    <label className="field-label">
                      Pregunta
                      <input className="field" name="question" required maxLength={4000} />
                    </label>
                  </ActionForm>
                </div>
              </details>
            )}

            <details className="pb-3">
              <summary className="cursor-pointer font-semibold text-brand-navy dark:text-slate-100">
                Ajustar prioridad o escalar
              </summary>
              <div className="mt-3">
                <ActionForm
                  busy={busy}
                  label="Registrar prioridad"
                  onSubmit={(fields) =>
                    void run(
                      `${path}/set-priority`,
                      { priority: text(fields, "priority"), reason: text(fields, "reason") },
                      "Prioridad actualizada.",
                    )
                  }
                >
                  <label className="field-label">
                    Nueva prioridad
                    <select className="field" name="priority" defaultValue={data.priority ?? "P3"}>
                      <option value="P1">P1 · Escalar a seguridad</option>
                      <option value="P2">P2 · Alta</option>
                      <option value="P3">P3 · Media</option>
                      <option value="P4">P4 · Baja</option>
                    </select>
                  </label>
                  <Reason />
                </ActionForm>
              </div>
            </details>

            <details className="pb-3">
              <summary className="cursor-pointer font-semibold text-brand-navy dark:text-slate-100">
                Actualización para el hospital
              </summary>
              <div className="mt-3 space-y-3">
                <ActionForm
                  busy={busy}
                  label="Proponer actualización"
                  onSubmit={(fields) =>
                    void run(
                      `${path}/updates/propose`,
                      { content: text(fields, "content") },
                      "Actualización enviada a aprobación.",
                    )
                  }
                >
                  <label className="field-label">
                    Mensaje
                    <textarea className="field" name="content" required maxLength={4000} />
                  </label>
                </ActionForm>
                {approvals
                  .filter((item) => item.action === "CUSTOMER_UPDATE" && item.status === "APPROVED")
                  .map((item) => (
                    <button
                      key={item.id}
                      className="action-secondary"
                      disabled={busy || typeof item.payload["message"] !== "string"}
                      onClick={() =>
                        void run(
                          `${path}/updates/send`,
                          { content: item.payload["message"] },
                          "Actualización publicada.",
                        )
                      }
                    >
                      Publicar mensaje aprobado
                    </button>
                  ))}
              </div>
            </details>

            {lastRun?.status === "FAILED" &&
              ["INTAKE", "NEEDS_INFORMATION", "TRIAGED", "NEEDS_REVIEW"].includes(data.status) && (
                <button
                  className="action-secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(`${path}/run-agent`, undefined, "Se solicitó un nuevo análisis.")
                  }
                >
                  Reintentar análisis
                </button>
              )}

            {[
              "DRAFT",
              "INTAKE",
              "NEEDS_INFORMATION",
              "TRIAGED",
              "NEEDS_REVIEW",
              "APPROVED",
              "SCHEDULED",
            ].includes(data.status) && (
              <details>
                <summary className="cursor-pointer font-semibold text-red-800 dark:text-red-400">
                  Cancelar caso
                </summary>
                <div className="mt-3">
                  <ActionForm
                    busy={busy}
                    label="Confirmar cancelación"
                    onSubmit={(fields) =>
                      void run(
                        `${path}/cancel`,
                        { reason: text(fields, "reason") },
                        "Caso cancelado.",
                      )
                    }
                  >
                    <Reason />
                  </ActionForm>
                </div>
              </details>
            )}
          </div>
        </Panel>
      )}

      {data.attachments.length > 0 && (
        <Panel
          title="Evidencia del caso"
          badge={
            <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
              {data.attachments.length}
            </span>
          }
        >
          <Feedback message={photoError} />
          <ul className="space-y-2">
            {data.attachments.map((file, index) => (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-surface-studio/70 px-3 py-2.5 text-sm dark:border-slate-800"
              >
                <button
                  type="button"
                  className="text-link inline-flex items-center gap-1.5"
                  onClick={() => {
                    setPhotoError("");
                    void downloadPhoto(data.id, file.id, session).catch(() =>
                      setPhotoError("No se pudo descargar la fotografía."),
                    );
                  }}
                >
                  <Download size={15} aria-hidden="true" />
                  Descargar fotografía {index + 1}
                </button>
                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                  {file.mimeType.replace("image/", "").toUpperCase()} · {formatBytes(file.size)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {security && (
        <Panel title="Exportar expediente">
          <button
            className="action-secondary"
            disabled={busy}
            onClick={() =>
              void run(`${path}/audit-export`, undefined, "Bitácora descargada.", (result) =>
                saveFile(
                  new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
                  `${data.ref}-auditoria.json`,
                ),
              )
            }
          >
            Descargar bitácora
          </button>
        </Panel>
      )}
    </aside>
  );
}
