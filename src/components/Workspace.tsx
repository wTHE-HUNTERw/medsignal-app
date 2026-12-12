import { AlertCircle, Check, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Device, Priority, Status } from '@/lib/api';

export const statusNames: Record<Status, string> = {
  DRAFT: 'Borrador', INTAKE: 'En análisis', NEEDS_INFORMATION: 'Espera información', TRIAGED: 'Evaluado',
  NEEDS_REVIEW: 'Por revisar', APPROVED: 'Aprobado', SCHEDULED: 'Programado', IN_PROGRESS: 'En atención',
  RESOLUTION_REVIEW: 'En revisión de cierre', RESOLVED: 'Resuelto', CLOSED: 'Cerrado',
  CANCELLED: 'Cancelado', SAFETY_ESCALATED: 'Escalado a seguridad', SAFETY_REVIEW: 'En revisión de seguridad',
};
export const priorityName = (priority: Priority | null) => priority ? ({
  P1: 'P1 · Crítica', P2: 'P2 · Alta', P3: 'P3 · Media', P4: 'P4 · Baja',
})[priority] : 'Prioridad por definir';

export const activeSafety = (status: Status) => status === 'SAFETY_ESCALATED' || status === 'SAFETY_REVIEW';
export const terminal = (status: Status) => status === 'CLOSED' || status === 'CANCELLED';
export function dateLabel(value: string, timezone?: string) {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: timezone || undefined,
  }).format(new Date(value));
}

export function Workspace({ title, intro, actions, children }: {
  title: string; intro?: string; actions?: ReactNode; children: ReactNode;
}) {
  return <div className="bg-surface-studio">
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl leading-none font-bold text-brand-navy sm:text-5xl">{title}</h1>
          {intro && <p className="mt-3 max-w-[70ch] text-base text-slate-600">{intro}</p>}
        </div>
        {actions}
      </header>
      {children}
    </div>
  </div>;
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
    <h2 className="mb-4 font-display text-2xl leading-tight font-bold text-brand-navy">{title}</h2>
    {children}
  </section>;
}

export function Feedback({ message, tone = 'error' }: { message?: string; tone?: 'error' | 'success' | 'neutral' }) {
  if (!message) return null;
  const Icon = tone === 'success' ? Check : AlertCircle;
  return <p role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-lg border p-3 text-base ${{
    error: 'border-red-200 bg-red-50 text-red-900', success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    neutral: 'border-blue-200 bg-blue-50 text-blue-950',
  }[tone]}`}><Icon size={18} className="mt-0.5 shrink-0" aria-hidden /> <span className="wrap-anywhere">{message}</span></p>;
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <p role="status" className="flex items-center gap-2 py-6 text-slate-700">
    <LoaderCircle size={18} className="animate-spin" aria-hidden /> {label}
  </p>;
}

export function StatusChip({ status }: { status: Status }) {
  const color = activeSafety(status) ? 'bg-red-100 text-red-900' : terminal(status) ? 'bg-slate-100 text-slate-700' : 'bg-blue-100 text-blue-950';
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${color}`}>{statusNames[status]}</span>;
}

export function DeviceFacts({ device }: { device: Device }) {
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-base">
    {Object.entries({ Equipo: device.model, Fabricante: device.manufacturer, Serie: device.serialNumber,
      Hospital: device.hospitalName, Ubicación: device.location }).map(([name, value]) => <div key={name}>
      <dt className="text-sm text-slate-600">{name}</dt>
      <dd className="wrap-anywhere font-semibold text-brand-navy">{value}</dd>
    </div>)}
  </dl>;
}
