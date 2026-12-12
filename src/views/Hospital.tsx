import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Camera, ClipboardList, QrCode } from 'lucide-react';
import {
  casePath, downloadPhoto, encode, lookupPath, uploadPhoto, validatePhoto, write,
  type CreatedCase, type Credentials, type Device, type PortalCase,
} from '@/lib/api';
import { trackCase, trackedCases, type Session } from '@/lib/session';
import { messageOf, useResource } from '@/lib/useResource';
import { dateLabel, DeviceFacts, Feedback, Loading, Panel, priorityName, StatusChip, terminal, Workspace } from '@/components/Workspace';
import { SafetyNotice } from '@/components/SafetyNotice';
import { ResearchSources } from '@/components/ResearchSources';

const demoQr = '/r/demo-ultrago-200-ug2-001847';
type Navigation = { onNavigate: (path: string) => void };

export function Identify({ onNavigate, demo }: Navigation & { demo: boolean }) {
  const tracked = trackedCases();
  function identify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const kind = data.get('kind');
    const raw = String(data.get('identifier')).trim();
    if (!raw) return;
    let identifier = raw;
    if (kind === 'qr') {
      try {
        const url = new URL(raw, location.origin);
        if (url.pathname.startsWith('/r/')) identifier = decodeURIComponent(url.pathname.slice(3));
      } catch { /* The API validates the token. */ }
    }
    onNavigate(`/${kind === 'qr' ? 'r' : 'serie'}/${encode(identifier)}`);
  }
  return <Workspace title="Identificar equipo" intro="Ingresa la serie del equipo o pega el enlace de su QR para abrir un reporte.">
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
      <Panel title="Buscar equipo">
        <form className="space-y-4" onSubmit={identify}>
          <label className="field-label">Método de búsqueda
            <select className="field" name="kind"><option value="serial">Número de serie</option><option value="qr">Código o enlace QR</option></select>
          </label>
          <label className="field-label">Serie o QR
            <input className="field" name="identifier" required maxLength={512} autoComplete="off" />
          </label>
          <div className="flex flex-wrap gap-3">
            <button className="action" type="submit">Buscar equipo <ArrowRight size={17} aria-hidden /></button>
            {demo && <button className="action-secondary" onClick={() => onNavigate(demoQr)} type="button">
              <QrCode size={17} aria-hidden /> Probar QR de demostración
            </button>}
          </div>
        </form>
      </Panel>
      <Panel title="Mis reportes">
        {tracked.length ? <ul className="divide-y divide-slate-200">{tracked.map(item => <li key={item.id} className="py-3">
          <button className="text-link font-mono" onClick={() => onNavigate(`/casos/${item.id}`)}>{item.ref}</button>
        </li>)}</ul> : <p className="text-slate-600">Los reportes que crees en esta pestaña aparecen aquí.</p>}
        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get('id')).trim();
          if (value) onNavigate(`/casos/${encode(value)}`);
        }}>
          <label className="field-label min-w-0 flex-1">ID del caso
            <input name="id" className="field" required maxLength={36} autoComplete="off" />
          </label>
          <button className="action-secondary" type="submit">Consultar</button>
        </form>
      </Panel>
    </div>
  </Workspace>;
}

function PhotoField({ onChange, onConfirm, reset }: {
  onChange: (file: File | null) => void; onConfirm: (value: boolean) => void; reset?: number;
}) {
  const [error, setError] = useState('');
  const [selected, select] = useState(false);
  return <div className="space-y-3">
    <label className="field-label"><span className="flex items-center gap-2"><Camera size={18} aria-hidden /> Fotografía del equipo (opcional)</span>
      <input key={reset} name="photo" className="field" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        onConfirm(false);
        if (file && !validatePhoto(file)) {
          input.value = '';
          setError('Selecciona un archivo JPEG, PNG o WebP de hasta 5 MiB.');
          select(false);
          onChange(null);
          return;
        }
        setError('');
        select(Boolean(file));
        onChange(file ?? null);
      }} />
    </label>
    <Feedback message={error} />
    <p className="text-sm text-slate-600">La fotografía queda disponible para el personal técnico. Describe también la falla por escrito: el análisis automático utiliza el texto del reporte.</p>
    {selected && <label className="flex items-start gap-2">
      <input type="checkbox" required className="mt-1 size-4 accent-brand-cobalt" onChange={event => onConfirm(event.target.checked)} />
      Confirmo que la foto muestra únicamente el equipo y no contiene datos de pacientes.
    </label>}
  </div>;
}

export function Report({ kind, value, session, demo, onNavigate }: Navigation & {
  kind: 'qr' | 'serial'; value: string; session: Session | null; demo: boolean;
}) {
  const token = session?.role === 'HOSPITAL' ? session.token : undefined;
  const path = lookupPath(kind, value);
  const { data: device, error, loading, refresh } = useResource<Device>(path, { token });
  const [description, describe] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, fail] = useState('');
  const createdRef = useRef<{ signature: string; key: string }>(null);

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = description.trim();
    if (busy || (!text && !photo) || (photo && !confirmed)) return;
    setBusy(true);
    fail('');
    const body = { ...(text && { description: text }), deferAnalysis: Boolean(photo) };
    const signature = JSON.stringify(body);
    if (createdRef.current?.signature !== signature) createdRef.current = { signature, key: crypto.randomUUID() };
    try {
      const created = await write<CreatedCase>(`${path}/service-requests`, body, { token }, createdRef.current.key);
      trackCase({ id: created.id, ref: created.ref, token: created.caseToken });
      if (photo) {
        const credentials = { caseToken: created.caseToken };
        try {
          await uploadPhoto(created.id, photo, credentials);
          if (created.status === 'DRAFT') await write(`${casePath(created.id)}/submit`, undefined, credentials);
        } catch (error) {
          sessionStorage.setItem(`medservice.upload-error.${created.id}`, messageOf(error));
        }
      }
      onNavigate(`/casos/${created.id}`);
    } catch (error) { fail(messageOf(error)); }
    finally { setBusy(false); }
  }

  return <Workspace title="Reportar una falla" actions={<button className="action-secondary" onClick={() => onNavigate('/equipo')}>Cambiar equipo</button>}>
    {loading && <Loading label="Buscando el equipo…" />}
    {error && <div className="space-y-3"><Feedback message={error} />
      {kind === 'serial' && !demo && !token
        ? <button className="action" onClick={() => onNavigate('/panel')}>Ingresar con acceso de hospital</button>
        : <button className="action-secondary" onClick={refresh}>Reintentar búsqueda</button>}
    </div>}
    {device && <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.58fr)]">
      <p className="rounded-lg border border-slate-200 bg-white p-3 text-brand-navy lg:hidden">
        <span className="font-semibold">{device.model}</span> · <span className="font-mono text-sm">{device.serialNumber}</span>
      </p>
      <Panel title="Descripción de la incidencia">
        <form className="space-y-5" onSubmit={report}>
          <label className="field-label">¿Qué ocurrió?
            <textarea className="field min-h-32" value={description} onChange={event => describe(event.target.value)}
              maxLength={4000} placeholder="Describe el síntoma, desde cuándo ocurre y qué acciones ya se tomaron." required={!photo} />
          </label>
          <PhotoField onChange={setPhoto} onConfirm={confirm} />
          <Feedback message="Evita incluir datos de pacientes. Si hubo humo, calor inesperado o chispas, menciónalo en el reporte." tone="neutral" />
          <Feedback message={failure} />
          <button type="submit" className="action" disabled={busy || (!description.trim() && !photo) || Boolean(photo && !confirmed)}>
            {busy ? 'Enviando…' : 'Enviar reporte'} <ArrowRight size={17} aria-hidden />
          </button>
        </form>
      </Panel>
      <Panel title="Equipo identificado"><DeviceFacts device={device} /></Panel>
    </div>}
  </Workspace>;
}

export function Tracking({ id, session, onNavigate }: Navigation & { id: string; session: Session | null }) {
  const [savedToken, setToken] = useState(() => trackedCases().find(item => item.id === id)?.token ?? '');
  const access: Credentials = savedToken ? { caseToken: savedToken } : { token: session?.role === 'HOSPITAL' ? session.token : undefined };
  const path = casePath(id);
  const authorized = Boolean(access.caseToken || access.token);
  const { data, error, loading, refresh } = useResource<PortalCase>(authorized ? `${path}/status` : null, access, 3000);
  const [reply, setReply] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [warning, warn] = useState(() => sessionStorage.getItem(`medservice.upload-error.${id}`) || '');
  const [success, setSuccess] = useState('');

  async function perform(operation: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    warn('');
    setSuccess('');
    try {
      await operation();
      sessionStorage.removeItem(`medservice.upload-error.${id}`);
      setSuccess(message);
      refresh();
    } catch (error) { warn(messageOf(error)); }
    finally { setBusy(false); }
  }

  return <Workspace title={data ? `Caso ${data.ref}` : 'Seguimiento del caso'}
    actions={<button className="action-secondary" onClick={() => onNavigate('/equipo')}><ClipboardList size={18} aria-hidden /> Mis reportes</button>}>
    {(!authorized || (error && !data)) && <Panel title="Acceso al caso">
      <Feedback message={error} />
      <form className="mt-3 max-w-xl space-y-3" onSubmit={event => {
        event.preventDefault();
        setToken(String(new FormData(event.currentTarget).get('trackingToken')).trim());
        refresh();
      }}>
        <label className="field-label">Código de seguimiento
          <input name="trackingToken" type="password" required autoComplete="off" className="field" />
        </label>
        <button className="action" type="submit">Abrir caso</button>
      </form>
    </Panel>}
    {loading && <Loading />}
    {data && <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.58fr)]">
      <div className="min-w-0 space-y-6">
        {(warning || success || error) && <div className="space-y-3">
          <Feedback message={warning || error} /><Feedback tone="success" message={success} />
        </div>}
        <SafetyNotice data={data} />
        <Panel title="Estado del servicio">
          <div className="flex flex-wrap items-center gap-3"><StatusChip status={data.status} /><span className="font-semibold">{priorityName(data.priority)}</span></div>
          {data.schedule && <p className="mt-4">Visita programada de {dateLabel(data.schedule.start, data.device.timezone)} a {dateLabel(data.schedule.end, data.device.timezone)}.</p>}
          {data.customerReceivedAt && <p className="mt-4">Recepción confirmada el {dateLabel(data.customerReceivedAt)}.</p>}
          {!data.customerReceivedAt && ['RESOLUTION_REVIEW', 'RESOLVED', 'CLOSED'].includes(data.status) && data.schedule &&
            <button className="action-secondary mt-4" disabled={busy} onClick={() => void perform(() => write(`${path}/received`, undefined, access), 'Recepción confirmada.')}>Confirmar recepción</button>}
          {data.notifications.map(item => <p key={item.id} className="mt-4 rounded-lg bg-blue-50 p-3 text-blue-950">{item.message}</p>)}
        </Panel>
        <Panel title="Conversación">
          <ol aria-live="polite" className="mb-5 space-y-4">{data.messages.map(message => <li key={message.id} className="rounded-lg bg-slate-100 p-3">
            <p className="text-sm font-semibold">{ { HOSPITAL: 'Hospital', AGENT: 'Agente de servicio', COORDINATOR: 'Coordinación' }[message.author]} · {dateLabel(message.at)}</p>
            <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{message.content}</p>
            <ResearchSources research={message.research} />
          </li>)}</ol>
          {data.question && !data.messages.some(message => message.content === data.question) && <Feedback message={data.question} tone="neutral" />}
          {!terminal(data.status) && data.status !== 'DRAFT' && <form className="space-y-3" onSubmit={event => {
            event.preventDefault();
            void perform(async () => { await write(`${path}/messages`, { content: reply.trim() }, access); setReply(''); }, 'Respuesta enviada.');
          }}>
            <label className="field-label">{data.question ? 'Respuesta a la pregunta' : 'Información adicional'}
              <textarea className="field" required maxLength={4000} value={reply} onChange={event => setReply(event.target.value)} />
            </label>
            <button className="action" disabled={busy || !reply.trim()} type="submit">Enviar respuesta</button>
          </form>}
        </Panel>
      </div>
      <div className="min-w-0 space-y-6">
        <Panel title="Equipo"><DeviceFacts device={data.device} /></Panel>
        {(data.attachments.length > 0 || data.status === 'DRAFT') && <Panel title="Evidencia">
          <ul className="mb-3 space-y-2">{data.attachments.map((file, index) => <li key={file.id}>
            <button className="text-link" disabled={busy} onClick={() => void perform(() => downloadPhoto(id, file.id, access), 'Fotografía descargada.')}>Descargar fotografía {index + 1}</button>
          </li>)}</ul>
          {data.status === 'DRAFT' && <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            void perform(async () => {
              if (photo && confirmed) { await uploadPhoto(id, photo, access); setPhoto(null); }
              await write(`${path}/submit`, undefined, access);
            }, 'Reporte enviado.');
          }}>
            <PhotoField onChange={setPhoto} onConfirm={confirm} />
            <button className="action" disabled={busy || Boolean(photo && !confirmed)} type="submit">Enviar borrador</button>
          </form>}
        </Panel>}
        {savedToken && <details className="rounded-xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer font-semibold">Datos de seguimiento</summary>
          <p className="mt-3 break-all text-sm">ID del caso {id}</p>
          <label className="field-label mt-2">Código de seguimiento
            <input className="field font-mono" value={savedToken} readOnly onFocus={event => event.target.select()} />
          </label>
        </details>}
      </div>
    </div>}
  </Workspace>;
}
