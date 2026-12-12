import { afterEach, describe, expect, it, vi } from 'vitest';
import { Agent, loadSkill } from '@/lib/medservice/agent.server';
import type { Attachments } from '@/lib/medservice/attachments.server';
import { demoCatalog } from '@/lib/medservice/config.server';
import { safetySignals, type ServiceCase } from '@/lib/medservice/domain';
import { Service } from '@/lib/medservice/service.server';
import type { Store } from '@/lib/medservice/store.server';

async function report(description: string) {
  let stored: ServiceCase;
  const store = {
    create(item: ServiceCase) {
      stored = item;
      return { item, created: true };
    },
    get: () => stored,
    mutate: (_id: string, _org: string, fn: (item: ServiceCase, free: () => Promise<boolean>) => unknown) =>
      Promise.resolve(fn(stored, async () => true)),
  };
  const service = new Service({
    demo: true, catalog: demoCatalog, credentials: new Map(), signingSecret: 'unit-test-only',
  }, store as unknown as Store, new Agent(loadSkill()), {} as Attachments);
  const { id, caseToken } = await service.createBySerial('UG2-001847', {}, { description });
  await service.drain();
  const send = async (text: string) => {
    await service.message(id, { caseToken }, text);
    await service.drain();
  };
  return { item: store.get(), send };
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Conversación de servicio', () => {
  it('detiene las preguntas, responde al seguimiento y conserva P1 sin consultar a Gemini', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const { item, send } = await report('Exploto y nos morimos todos');
    expect(item.messages.at(-1)?.content).toMatch(/posible explosión.*911/);
    expect(item.question).toBeUndefined();
    await send('Si');
    expect(item.priority).toBe('P1');
    expect(item.status).toBe('SAFETY_ESCALATED');
    expect(item.messages.at(-1)?.content).toMatch(/Registré tu mensaje.*P1/);
    expect(item.messages.at(-1)?.content).not.toMatch(/desconect|falla parcial|¿/i);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('prioriza peligro nuevo y distingue negaciones locales', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    expect(safetySignals(['No hubo una explosión ni heridos. No explotó. Nadie salió lesionado.'])).toEqual([]);
    const { item, send } = await report('Hace ruido al arrancar.');
    expect(item.question).toMatch(/completamente/);
    await send('No hay humo pero estalló');
    expect(item.priority).toBe('P1');
    expect(item.question).toBeUndefined();
    expect(item.messages.at(-1)?.content).toContain('911');
  });

  it('recupera una alerta omitida en el historial cuando llega otra respuesta', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const { item, send } = await report('Hace ruido.');
    item.messages[0]!.content = 'Explotó el monitor';
    await send('Sí');
    expect(item.priority).toBe('P1');
    expect(item.messages.at(-1)?.content).toContain('posible explosión');
  });

  it('interpreta sí y no según la pregunta y confirma el siguiente paso', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const { item, send } = await report('Hace ruido.');
    await send('Sí');
    expect(item.question).toContain('otro equipo');
    await send('No');
    expect(item.priority).toBe('P2');
    expect(item.messages.at(-1)?.content).toMatch(/P2.*coordinación/);
  });

  it('usa los hechos validados del modelo para evitar preguntas innecesarias', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test');
    const text = JSON.stringify({ summary: 'Imagen irregular', symptoms: [], facts: [],
      impact: 'DEGRADED', backup: 'UNKNOWN', danger: 'NONE' });
    vi.stubGlobal('fetch', async () => Response.json({ candidates: [{ content: { parts: [{ text }] } }] }));
    const { item } = await report('La imagen va y viene.');
    expect(item.priority).toBe('P3');
    expect(item.assessment?.aiSummary?.source).toBe('GEMINI');
    expect(item.messages.at(-1)?.content).toContain('falla parcial');
  });
});
