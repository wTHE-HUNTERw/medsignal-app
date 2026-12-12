import { useState, type FormEvent, type ReactNode } from 'react';
import {
  approvalPath, casePath, downloadPhoto, orderPath, saveFile,
  type Approval, type CaseDetail, type Technician,
} from '@/lib/api';
import type { Session } from '@/lib/session';
import { useResource } from '@/lib/useResource';
import { activeSafety, dateLabel, Feedback, Panel, terminal } from '@/components/Workspace';

export type RunAction = (
  path: string, body: unknown, success: string, after?: (result: unknown) => void | Promise<void>,
) => Promise<void>;
export const approvalNames: Record<Approval['action'], string> = {
  SCHEDULE: 'Programar visita', CUSTOMER_UPDATE: 'Publicar actualización', CLOSE: 'Cerrar caso',
};

function text(data: FormData, field: string) { return String(data.get(field) ?? '').trim(); }

function ActionForm({ busy, label, onSubmit, children }: {
  busy: boolean; label: string; onSubmit: (data: FormData) => void; children: ReactNode;
}) {
  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); onSubmit(new FormData(event.currentTarget)); }}>
    {children}<button className="action" disabled={busy} type="submit">{label}</button>
  </form>;
}

function Reason() {
  return <label className="field-label">Justificación
    <input name="reason" required maxLength={1000} className="field" />
  </label>;
}

function ApprovalDecision({ approval, run, busy }: { approval: Approval; run: RunAction; busy: boolean }) {
  function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const reason = text(new FormData(event.currentTarget), 'reason');
    if (!reason) return;
    const action = button?.value === 'reject' ? 'reject' : 'approve';
    void run(`${approvalPath(approval.id)}/${action}`, { reason }, action === 'reject' ? 'Solicitud rechazada.' : 'Aprobación registrada.');
  }
  return <form className="mt-3 space-y-3" onSubmit={decide}>
    <Reason />
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="action" disabled={busy} value="approve">Aprobar solicitud</button>
      <button type="submit" className="action-danger" disabled={busy} value="reject">Rechazar solicitud</button>
    </div>
  </form>;
}

function localInput(value: string | number) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function DraftForm({ data, session, busy, run }: { data: CaseDetail; session: Session; busy: boolean; run: RunAction }) {
  const { data: roster, error } = useResource<{ items: Technician[] }>('/technicians', session);
  const certification = data.order?.certification ?? data.assessment?.requiredCertification;
  const technicians = roster?.items.filter(entry => !certification || entry.certifications.includes(certification)) ?? [];
  const [invalidWindow, setInvalidWindow] = useState(false);
  const proposedStart = data.order?.scheduledStart;
  const proposedEnd = data.order?.scheduledEnd;
  return <details className="border-t border-slate-200 pt-4" open={!data.order || undefined}>
    <summary className="cursor-pointer font-semibold">{data.order ? 'Editar propuesta' : 'Preparar orden de trabajo'}</summary>
    <div className="mt-3">
      <Feedback message={error} />
      <ActionForm busy={busy || !technicians.length} label="Guardar borrador" onSubmit={fields => {
        const start = new Date(text(fields, 'start'));
        const end = new Date(text(fields, 'end'));
        const valid = Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && end > start && start.getTime() > Date.now();
        setInvalidWindow(!valid);
        if (valid) void run(`${casePath(data.id)}/work-order/draft`, {
          technicianId: text(fields, 'technician'), start: start.toISOString(), end: end.toISOString(),
        }, 'Borrador guardado. La propuesta requiere aprobación.');
      }}>
        <label className="field-label">Técnico
          <select className="field" name="technician" defaultValue={data.order?.technicianId ?? ''} required>
            <option value="" disabled>{roster ? 'Selecciona un técnico' : 'Cargando técnicos…'}</option>
            {technicians.map(technician => <option key={technician.id} value={technician.id}>{technician.name} · {technician.region}</option>)}
          </select>
        </label>
        {roster && technicians.length === 0 && <Feedback message="No hay técnicos con la certificación requerida." tone="neutral" />}
        <label className="field-label">Inicio (hora local del navegador)
          <input className="field" type="datetime-local" name="start" min={localInput(Date.now())} defaultValue={proposedStart ? localInput(proposedStart) : undefined} required />
        </label>
        <label className="field-label">Fin (hora local del navegador)
          <input className="field" type="datetime-local" name="end" min={localInput(Date.now())} defaultValue={proposedEnd ? localInput(proposedEnd) : undefined} required />
        </label>
        <Feedback message={invalidWindow ? 'Elige una ventana futura con una hora de fin posterior al inicio.' : undefined} />
      </ActionForm>
    </div>
  </details>;
}

export function CaseActions({ data, session, run, busy }: {
  data: CaseDetail; session: Session; run: RunAction; busy: boolean;
}) {
  const [photoError, setPhotoError] = useState('');
  const path = casePath(data.id);
  const order = data.order;
  const coordinator = session.role === 'COORDINATOR';
  const security = session.role === 'SAFETY';
  const technician = session.role === 'TECHNICIAN';
  const canClose = data.safetyEscalated ? security : coordinator;
  const held = activeSafety(data.status);
  const closed = terminal(data.status);
  const approvals = data.approvals ?? [];
  const closing = approvals.find(item => item.action === 'CLOSE' && ['PENDING', 'APPROVED'].includes(item.status));
  const resolution = ['RESOLUTION_REVIEW', 'RESOLVED'].includes(data.status);
  const pending = approvals.filter(item => item.status === 'PENDING' &&
    (item.action === 'CLOSE' ? canClose : coordinator));
  const lastRun = data.runs?.at(-1);
  const scheduling = ['NEEDS_REVIEW', 'APPROVED'].includes(data.status) && data.priority && coordinator && !held;
  return <aside className="min-w-0 space-y-6" aria-label="Acciones del expediente">
    {(order || scheduling) && <Panel title="Orden de trabajo">
      <div className="space-y-4">
        {order && <>
          <p className="font-semibold">{order.summary}</p>
          <p>{order.instructions}</p>
          <p className="text-sm text-slate-700">Certificación {order.certification} · Técnico {order.technicianId}</p>
          <p className="text-sm text-slate-700">{dateLabel(order.scheduledStart, data.device.timezone)} a {dateLabel(order.scheduledEnd, data.device.timezone)}</p>
          {order.partNumbers.length > 0 && <p className="text-sm">Repuestos posibles · {order.partNumbers.join(', ')}</p>}
          {order.status === 'APPROVED' && coordinator && !held && <button className="action" disabled={busy}
            onClick={() => void run(`${orderPath(order.id)}/schedule`, undefined, 'Visita programada.')}>Programar visita</button>}
          {order.status === 'SCHEDULED' && technician && !held && <button className="action" disabled={busy}
            onClick={() => void run(`${orderPath(order.id)}/start`, undefined, 'Inicio de la visita registrado.')}>Registrar inicio</button>}
          {order.status === 'IN_PROGRESS' && technician && !held &&
            <ActionForm busy={busy} label="Registrar trabajo realizado" onSubmit={fields => void run(`${orderPath(order.id)}/complete`, {
              findings: text(fields, 'findings'), actions: text(fields, 'actions'),
              usedParts: text(fields, 'parts').split(',').map(value => value.trim()).filter(Boolean),
            }, 'Trabajo registrado. La orden está en revisión de cierre.')}>
              <label className="field-label">Hallazgos<textarea className="field" name="findings" required maxLength={4000} /></label>
              <label className="field-label">Acciones realizadas<textarea className="field" name="actions" required maxLength={4000} /></label>
              <label className="field-label">Repuestos utilizados, separados por comas<input className="field" name="parts" maxLength={2000} /></label>
            </ActionForm>}
          {order.resolution && <div className="rounded-lg bg-slate-100 p-3">
            <p className="font-semibold">Hallazgos</p><p className="whitespace-pre-wrap wrap-anywhere">{order.resolution.findings}</p>
            <p className="mt-2 font-semibold">Acciones realizadas</p><p className="whitespace-pre-wrap wrap-anywhere">{order.resolution.actions}</p>
            {order.resolution.usedParts.length > 0 && <p className="mt-2 text-sm">Repuestos · {order.resolution.usedParts.join(', ')}</p>}
          </div>}
        </>}
        {scheduling && <DraftForm key={order?.id ?? 'new'} data={data} session={session} busy={busy} run={run} />}
      </div>
    </Panel>}
    {(pending.length > 0 || (canClose && resolution && !held)) && <Panel title="Aprobaciones">
      <div className="space-y-5">
        {pending.map(approval => <section key={approval.id} className="border-b border-slate-200 pb-4 last:border-0 last:pb-0">
          <h3 className="font-semibold">{approvalNames[approval.action]}</h3>
          {approval.action === 'CUSTOMER_UPDATE' && typeof approval.payload['message'] === 'string' &&
            <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-slate-700">{approval.payload['message']}</p>}
          {approval.action === 'SCHEDULE' && typeof approval.payload['technicianId'] === 'string' &&
           typeof approval.payload['scheduledStart'] === 'string' && typeof approval.payload['scheduledEnd'] === 'string' &&
            <p className="mt-2 text-sm text-slate-700">Técnico {approval.payload['technicianId']} · {dateLabel(approval.payload['scheduledStart'], data.device.timezone)}
              {' '}a {dateLabel(approval.payload['scheduledEnd'], data.device.timezone)}</p>}
          {!held && <ApprovalDecision approval={approval} run={run} busy={busy} />}
        </section>)}
        {canClose && resolution && !held && (closing?.status === 'APPROVED'
          ? <button className="action" disabled={busy} onClick={() => void run(`${path}/close`, undefined, 'Caso cerrado.')}>Cerrar caso</button>
          : !closing && <button className="action-secondary" disabled={busy} onClick={() => void run(
            `${path}/close-approval`, undefined, 'Solicitud de cierre registrada.')}>Solicitar aprobación de cierre</button>)}
      </div>
    </Panel>}
    {security && held && <Panel title="Revisión de seguridad">
      <ActionForm busy={busy} label="Registrar decisión" onSubmit={fields => void run(`${path}/safety-review`, {
        disposition: text(fields, 'disposition'), reason: text(fields, 'reason'),
      }, 'Decisión de seguridad registrada.')}>
        <label className="field-label">Decisión<select className="field" name="disposition">
          <option value="REVIEW">Mantener en revisión</option><option value="RESUME">Autorizar continuación</option>
          <option value="CLOSE">Solicitar cierre de seguridad</option>
        </select></label>
        <Reason />
      </ActionForm>
    </Panel>}
    {coordinator && !closed && !held && <Panel title="Gestión del caso">
      <div className="space-y-4 divide-y divide-slate-200">
        {['INTAKE', 'NEEDS_INFORMATION', 'TRIAGED', 'NEEDS_REVIEW'].includes(data.status) &&
          <details className="pb-3"><summary className="cursor-pointer font-semibold">Pedir información</summary>
            <div className="mt-3"><ActionForm busy={busy} label="Enviar pregunta" onSubmit={fields => void run(
              `${path}/request-information`, { content: text(fields, 'question') }, 'Pregunta enviada.')}>
              <label className="field-label">Pregunta<input className="field" name="question" required maxLength={4000} /></label>
            </ActionForm></div>
          </details>}
        <details className="pb-3"><summary className="cursor-pointer font-semibold">Ajustar prioridad o escalar</summary>
          <div className="mt-3"><ActionForm busy={busy} label="Registrar prioridad" onSubmit={fields => void run(
            `${path}/set-priority`, { priority: text(fields, 'priority'), reason: text(fields, 'reason') }, 'Prioridad actualizada.')}>
            <label className="field-label">Nueva prioridad<select className="field" name="priority" defaultValue={data.priority ?? 'P3'}>
              <option value="P1">P1 · Escalar a seguridad</option><option value="P2">P2 · Alta</option>
              <option value="P3">P3 · Media</option><option value="P4">P4 · Baja</option>
            </select></label><Reason />
          </ActionForm></div>
        </details>
        <details className="pb-3"><summary className="cursor-pointer font-semibold">Actualización para el hospital</summary>
          <div className="mt-3 space-y-3">
            <ActionForm busy={busy} label="Proponer actualización" onSubmit={fields => void run(
              `${path}/updates/propose`, { content: text(fields, 'content') }, 'Actualización enviada a aprobación.')}>
              <label className="field-label">Mensaje<textarea className="field" name="content" required maxLength={4000} /></label>
            </ActionForm>
            {approvals.filter(item => item.action === 'CUSTOMER_UPDATE' && item.status === 'APPROVED').map(item =>
              <button key={item.id} className="action-secondary" disabled={busy || typeof item.payload['message'] !== 'string'}
                onClick={() => void run(`${path}/updates/send`, { content: item.payload['message'] }, 'Actualización publicada.')}>
                Publicar mensaje aprobado
              </button>)}
          </div>
        </details>
        {lastRun?.status === 'FAILED' && ['INTAKE', 'NEEDS_INFORMATION', 'TRIAGED', 'NEEDS_REVIEW'].includes(data.status) &&
          <button className="action-secondary" disabled={busy} onClick={() => void run(
            `${path}/run-agent`, undefined, 'Se solicitó un nuevo análisis.')}>Reintentar análisis</button>}
        {['DRAFT', 'INTAKE', 'NEEDS_INFORMATION', 'TRIAGED', 'NEEDS_REVIEW', 'APPROVED', 'SCHEDULED'].includes(data.status) &&
          <details><summary className="cursor-pointer font-semibold text-red-800">Cancelar caso</summary>
            <div className="mt-3"><ActionForm busy={busy} label="Confirmar cancelación" onSubmit={fields => void run(
              `${path}/cancel`, { reason: text(fields, 'reason') }, 'Caso cancelado.')}><Reason /></ActionForm></div>
          </details>}
      </div>
    </Panel>}
    {data.attachments.length > 0 && <Panel title="Evidencia del caso">
      <Feedback message={photoError} />
      <ul className="space-y-2">{data.attachments.map((file, index) => <li key={file.id}>
        <button className="text-link" onClick={() => {
          setPhotoError('');
          void downloadPhoto(data.id, file.id, session).catch(() => setPhotoError('No se pudo descargar la fotografía.'));
        }}>Descargar fotografía {index + 1}</button>
      </li>)}</ul>
    </Panel>}
    {security && <Panel title="Exportar expediente"><button className="action-secondary" disabled={busy} onClick={() => void run(
      `${path}/audit-export`, undefined, 'Bitácora descargada.',
      result => saveFile(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }), `${data.ref}-auditoria.json`),
    )}>Descargar bitácora</button></Panel>}
  </aside>;
}
