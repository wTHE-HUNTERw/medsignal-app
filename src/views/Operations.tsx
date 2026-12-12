import { useState } from 'react';
import { ArrowRight, ClipboardCheck, List, LogOut, Wrench } from 'lucide-react';
import { casePath, orderPath, read, write, type Approval, type CaseDetail, type CaseRow, type Page, type Profile, type Role } from '@/lib/api';
import { roleNames, type Session } from '@/lib/session';
import { messageOf, useResource } from '@/lib/useResource';
import { dateLabel, DeviceFacts, Feedback, Loading, Panel, priorityName, StatusChip, statusNames, Workspace } from '@/components/Workspace';
import { SafetyNotice } from '@/components/SafetyNotice';
import { ResearchSources } from '@/components/ResearchSources';
import { approvalNames, CaseActions, type RunAction } from './CaseActions';

type Navigation = { onNavigate: (path: string) => void };
type Section = 'queue' | 'approvals' | 'orders';
const sectionNames: Record<Section, string> = { queue: 'Cola de casos', approvals: 'Aprobaciones', orders: 'Órdenes de trabajo' };
const demoTokens: [Role, string][] = [
  ['COORDINATOR', 'demo-coordinador'], ['TECHNICIAN', 'demo-tecnico'], ['SAFETY', 'demo-seguridad'],
  ['HOSPITAL', 'demo-hospital'], ['ADMIN', 'demo-admin'],
];
const pageSize = 25;

export function SignIn({ demo, onSession }: { demo: boolean; onSession: (session: Session) => void }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function authenticate(value: string) {
    if (busy || !value.trim()) return;
    setBusy(true);
    setError('');
    try {
      const credential = value.trim();
      const profile = await read<Profile>('/session', { token: credential });
      onSession({ ...profile, token: credential });
    } catch (error) { setError(messageOf(error)); }
    finally { setBusy(false); }
  }
  return <Workspace title="Acceso al panel" intro="Ingresa el token de la cuenta autorizada por tu organización.">
    <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <Panel title="Iniciar sesión">
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); void authenticate(token); }}>
          <label className="field-label">Token de acceso
            <input type="password" autoComplete="off" className="field" required value={token} onChange={event => setToken(event.target.value)} />
          </label>
          <Feedback message={error} />
          <button className="action" disabled={busy || !token.trim()} type="submit">{busy ? 'Verificando…' : 'Ingresar'}</button>
        </form>
      </Panel>
      {demo && <Panel title="Perfiles de demostración">
        <div className="flex flex-wrap gap-3">{demoTokens.map(([role, demoToken]) =>
          <button className="action-secondary" key={role} disabled={busy} onClick={() => void authenticate(demoToken)}>
            Entrar como {roleNames[role].toLowerCase()}
          </button>)}</div>
      </Panel>}
    </div>
  </Workspace>;
}

const navItems = [
  { id: 'queue', href: '/panel', Icon: List },
  { id: 'approvals', href: '/panel/aprobaciones', Icon: ClipboardCheck },
  { id: 'orders', href: '/panel/ordenes', Icon: Wrench },
] as const;

function PanelNav({ section, role, onNavigate }: Navigation & { section: Section; role: Role }) {
  return <nav aria-label="Operación" className="mb-6 flex flex-wrap gap-2 border-b border-slate-300 pb-3">
    {navItems.filter(item => (role !== 'TECHNICIAN' || item.id === 'orders') &&
      (role !== 'ADMIN' || item.id !== 'approvals')).map(({ id, href, Icon }) =>
      <button key={id} className={section === id ? 'action' : 'action-secondary'} aria-current={section === id ? 'page' : undefined}
        onClick={() => onNavigate(href)}><Icon size={17} aria-hidden /> {sectionNames[id]}</button>)}
  </nav>;
}

function Rows({ rows, section, onNavigate }: Navigation & { rows: CaseRow[]; section: Section }) {
  if (!rows.length) return <p className="py-6 text-slate-600">No se encontraron registros en esta vista.</p>;
  return <ul className="divide-y divide-slate-200">{rows.map(row => <li key={row.id}>
    <button className="group grid w-full gap-3 px-2 py-4 text-left hover:bg-blue-50 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_auto] sm:items-center"
      onClick={() => onNavigate(section === 'orders' && row.orderId ? `/panel/ordenes/${row.orderId}` : `/panel/casos/${row.id}`)}>
      <span className="min-w-0">
        <span className="block font-mono text-sm font-semibold text-brand-cobalt">{row.ref}</span>
        <span className="block wrap-anywhere font-semibold">{row.device.model} · {row.device.hospitalName}</span>
        <span className="text-sm text-slate-600">{row.device.serialNumber}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2 sm:block"><StatusChip status={row.status} />
        <span className="text-sm text-slate-700 sm:mt-1 sm:block">{priorityName(row.priority)}</span>
      </span>
      <span className="flex items-center gap-3 text-sm text-slate-600">
        {dateLabel(row.updatedAt)} <ArrowRight className="group-hover:text-brand-cobalt" size={18} aria-hidden />
      </span>
    </button>
  </li>)}</ul>;
}

function Approvals({ approvals, onNavigate }: Navigation & { approvals: Approval[] }) {
  if (!approvals.length) return <p className="py-6 text-slate-600">No hay aprobaciones pendientes.</p>;
  return <ul className="divide-y divide-slate-200">{approvals.map(approval => <li key={approval.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
    <div><p className="font-semibold">{approvalNames[approval.action]}</p>
      <p className="text-sm text-slate-600">{dateLabel(approval.requestedAt)}</p></div>
    {approval.caseId && <button className="action-secondary" onClick={() => onNavigate(`/panel/casos/${approval.caseId}`)}>
      Revisar solicitud <ArrowRight size={16} aria-hidden />
    </button>}
  </li>)}</ul>;
}

export function Operations({ section, session, onNavigate, onLogout }: Navigation & {
  section: Section; session: Session; onLogout: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState('');
  const approvals = section === 'approvals';
  const path = section === 'orders' ? '/work-orders' : approvals ? '/approvals' : '/service-requests';
  const query = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if (section === 'queue' && status) query.set('status', status);
  const { data, refresh, loading, error } = useResource<Page<CaseRow | Approval>>(
    session.role === 'HOSPITAL' ? null : `${path}?${query}`, session, 6000,
  );
  const logout = <button className="action-secondary" onClick={onLogout}><LogOut size={16} aria-hidden /> Cerrar sesión</button>;
  if (session.role === 'HOSPITAL') return <Workspace title="Acceso del hospital" actions={logout}>
    <button className="action" onClick={() => onNavigate('/equipo')}>Buscar equipo o consultar reportes</button>
  </Workspace>;
  return <Workspace title={sectionNames[section]} intro={`Perfil de ${roleNames[session.role].toLowerCase()}`} actions={logout}>
    <PanelNav section={section} role={session.role} onNavigate={onNavigate} />
    <Panel title={approvals ? 'Solicitudes pendientes' : section === 'orders' ? 'Visitas y órdenes' : 'Reportes recibidos'}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        {section === 'queue' && <label className="field-label w-full max-w-60">Filtrar por estado
          <select className="field" value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }}>
            <option value="">Todos los estados</option>
            {Object.entries(statusNames).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select>
        </label>}
        <button className="action-secondary" onClick={refresh}>Actualizar</button>
      </div>
      <Feedback message={error} />
      {loading && <Loading />}
      {data && (approvals ? <Approvals approvals={data.items as Approval[]} onNavigate={onNavigate} />
        : <Rows rows={data.items as CaseRow[]} section={section} onNavigate={onNavigate} />)}
      {Boolean(offset || data?.items.length === pageSize) && <div className="mt-5 flex gap-2">
        <button className="action-secondary" disabled={!offset || loading} onClick={() => setOffset(value => value - pageSize)}>Anterior</button>
        <button className="action-secondary" disabled={data?.items.length !== pageSize || loading} onClick={() => setOffset(value => value + pageSize)}>Siguiente</button>
      </div>}
    </Panel>
  </Workspace>;
}

export function CaseWorkspace({ session, id, order, onNavigate }: Navigation & { session: Session; id: string; order: boolean }) {
  const { data, error, loading, refresh } = useResource<CaseDetail>(order ? orderPath(id) : casePath(id), session, 4500);
  const [busy, setBusy] = useState(false);
  const [failure, fail] = useState('');
  const [notice, note] = useState('');
  const run: RunAction = async (path, body, success, after) => {
    if (busy) return;
    setBusy(true);
    fail('');
    note('');
    try {
      const result = await write(path, body, session);
      await after?.(result);
      note(success);
    } catch (error) { fail(messageOf(error)); }
    finally { setBusy(false); refresh(); }
  };
  const section = order || session.role === 'TECHNICIAN' ? 'orders' : 'queue';
  return <Workspace title={data ? `Caso ${data.ref}` : order ? 'Detalle de orden' : 'Detalle de caso'}
    actions={<button className="action-secondary" onClick={() => onNavigate(section === 'orders' ? '/panel/ordenes' : '/panel')}>Volver a {section === 'orders' ? 'órdenes' : 'casos'}</button>}>
    <PanelNav section={section} role={session.role} onNavigate={onNavigate} />
    {loading && <Loading />}
    {(error || failure || notice) && <div className="mb-5 space-y-3"><Feedback message={failure || error} /><Feedback tone="success" message={notice} /></div>}
    {error && !data && <button className="action-secondary" onClick={refresh}>Reintentar</button>}
    {data && <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.76fr)]">
      <div className="min-w-0 space-y-6">
        <SafetyNotice data={data} />
        <Panel title="Estado y equipo">
          <div className="mb-5 flex flex-wrap items-center gap-3"><StatusChip status={data.status} /><span className="font-semibold">{priorityName(data.priority)}</span></div>
          <DeviceFacts device={data.device} />
          {data.contract && <p className="mt-4 text-slate-700">Contrato {data.contract.type} · {data.warrantyActive ? 'Garantía vigente' : 'Garantía no vigente'}</p>}
        </Panel>
        <Panel title="Reporte y análisis">
          {data.assessment && <>
            <p className="mb-3 font-semibold">{data.assessment.summary}</p>
            {data.assessment.aiSummary && <div className="mb-3 rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Resumen {data.assessment.aiSummary.source === 'GEMINI' ? 'generado con Gemini' : 'por reglas'}
              </p>
              <p className="mb-2">{data.assessment.aiSummary.summary}</p>
              {data.assessment.aiSummary.fallbackReason && data.assessment.aiSummary.fallbackReason !== 'SAFETY_BYPASS' &&
                <p role="status" className="mb-2 text-sm text-amber-800">Análisis limitado: se aplicaron reglas locales porque el análisis de IA no estuvo disponible o no pasó la validación. Revisa los datos antes de aprobar la orden.</p>}
              {data.assessment.aiSummary.symptoms.length > 0 && <ul className="list-disc pl-5 text-sm">
                {data.assessment.aiSummary.symptoms.map((symptom, index) => <li key={index}>{symptom}</li>)}</ul>}
              {data.assessment.aiSummary.facts.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">
                {data.assessment.aiSummary.facts.map((fact, index) => <li key={index}>{fact}</li>)}</ul>}
            </div>}
            <p className="mb-3 text-slate-700">{data.assessment.proposedAction}</p>
            <ul className="mb-3 list-disc space-y-2 pl-5">{data.assessment.hypotheses.map(hypothesis =>
              <li key={hypothesis.label}>{hypothesis.label}
                {hypothesis.evidenceFor.length > 0 && <span className="block text-sm text-slate-600">{hypothesis.evidenceFor.join(' · ')}</span>}
              </li>)}</ul>
          </>}
          {data.safetySignals.length > 0 && <ul className="mb-4 list-disc space-y-1 pl-5 text-red-900">
            {data.safetySignals.map(signal => <li key={`${signal.code}:${signal.evidence}`}>{signal.evidence}</li>)}
          </ul>}
          {data.messages.length ? <ol className="space-y-3">{data.messages.map(message => <li key={message.id} className="rounded-lg bg-slate-100 p-3">
            <p className="text-sm text-slate-600">{ { HOSPITAL: 'Hospital', AGENT: 'Agente de servicio', COORDINATOR: 'Coordinación' }[message.author]} · {dateLabel(message.at)}</p>
            <p className="whitespace-pre-wrap wrap-anywhere">{message.content}</p>
            <ResearchSources research={message.research} />
          </li>)}</ol> : <p className="text-slate-600">El reporte no incluye mensajes.</p>}
          {data.sources.map(source => <details className="mt-4 border-t border-slate-200 pt-3" key={source.id}>
            <summary className="cursor-pointer font-semibold">{source.title} · {source.section}</summary>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{source.text}</p>
          </details>)}
        </Panel>
        <Panel title="Bitácora">
          {data.timeline.length ? <ol className="divide-y divide-slate-200">
            {data.timeline.slice().reverse().map(entry => <li key={entry.seq} className="py-2">
              <span className="font-semibold">{entry.type === 'STATUS_CHANGED' ? statusNames[entry.status]
                : ({ CASE_CREATED: 'Caso creado', AGENT_STARTED: 'Análisis iniciado', AGENT_SUCCEEDED: 'Análisis completado', AGENT_FAILED: 'Error en el análisis',
                  APPROVAL_REQUESTED: 'Aprobación solicitada', APPROVAL_APPROVED: 'Aprobación registrada', APPROVAL_REJECTED: 'Solicitud rechazada',
                  SAFETY_ESCALATED: 'Alerta de seguridad', ORDER_DRAFTED: 'Borrador preparado', ATTACHMENT_ADDED: 'Fotografía recibida',
                } as Record<string, string>)[entry.type] ?? entry.type}</span>
              <span className="ml-2 text-sm text-slate-600">{dateLabel(entry.at)}</span>
            </li>)}
          </ol> : <p className="text-slate-600">Aún no hay eventos registrados.</p>}
        </Panel>
      </div>
      <CaseActions key={data.id} data={data} session={session} run={run} busy={busy} />
    </div>}
  </Workspace>;
}
