import { StrictMode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentActivity } from '@/components/AgentActivity';
import { Tracking } from '@/views/Hospital';
import type { PortalCase } from '@/lib/api';
import { useResource } from '@/lib/useResource';

vi.mock('@/lib/useResource', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/useResource')>(), useResource: vi.fn() }));
const caseId = '11111111-1111-4111-8111-111111111111';
const data: PortalCase = {
  id: caseId, ref: 'TEST-1', status: 'DRAFT', priority: null, createdAt: '2026-12-11T12:00:00Z', updatedAt: '2026-12-11T12:00:00Z', question: null, safetyEscalated: false, schedule: null, customerReceivedAt: null, attachments: [], notifications: [],
  device: { id: 'device_demo', hospitalName: 'Hospital Demo', manufacturer: 'Demo', model: 'UltraGo 200', serialNumber: 'UG2-001847', location: 'Biomédica', timezone: 'America/Mexico_City' },
  messages: [{ id: 'report', at: '2026-12-11T12:00:00Z', author: 'HOSPITAL', content: 'Hace ruido' }],
  agentActivity: { status: 'IDLE', runId: null, steps: [] },
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); sessionStorage.clear(); });

describe('Visible agent activity', () => {
  it('shows only recorded steps and explains the human approval boundary', () => {
    render(<AgentActivity activity={{ status: 'WAITING_FOR_APPROVAL', runId: caseId, steps: [{ id: '1', label: 'Consultar contrato y garantía', status: 'OK', detail: '1 resultado consultado' }] }} />);
    expect(screen.getByText('Propuesta lista para aprobar')).toBeTruthy();
    expect(screen.getByText(/Coordinación debe aprobar/)).toBeTruthy();
    expect(screen.queryByText('Buscar técnicos certificados')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('does not show fabricated completed tasks during execution', () => {
    render(<AgentActivity activity={{ status: 'RUNNING', runId: caseId, steps: [{ id: '1', label: 'Revisar historial', status: 'RUNNING', detail: 'En ejecución' }] }} />);
    expect(screen.getByText('Agente en ejecución')).toBeTruthy();
    expect(screen.queryByLabelText('Completado')).toBeNull();
  });

  it('starts a freshly submitted draft only once, with a stable idempotency key', async () => {
    sessionStorage.setItem(`medservice.auto-start.${caseId}`, '1');
    const refresh = vi.fn();
    vi.mocked(useResource).mockReturnValue({ data, loading: false, error: undefined, refresh });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: caseId, status: 'INTAKE' }));
    vi.stubGlobal('fetch', fetcher);
    render(<StrictMode><Tracking id={caseId} session={{ id: 'requester_demo', role: 'HOSPITAL', token: 'demo-hospital' }} onNavigate={vi.fn()} /></StrictMode>);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toContain(`/service-requests/${caseId}/submit`);
    expect(fetcher.mock.calls[0]![1]?.headers).toHaveProperty('Idempotency-Key', `start-agent:${caseId}`);
    expect(sessionStorage.getItem(`medservice.auto-start.${caseId}`)).toBeNull();
  });

  it('does not automatically submit an old or incomplete draft', () => {
    vi.mocked(useResource).mockReturnValue({ data, loading: false, error: undefined, refresh: vi.fn() });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<Tracking id={caseId} session={{ id: 'requester_demo', role: 'HOSPITAL', token: 'demo-hospital' }} onNavigate={vi.fn()} />);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
