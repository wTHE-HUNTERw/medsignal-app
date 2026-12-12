import type { Config } from './config.server';
import {
  cleanText, ensure, normalize, safetySignals,
  type ApprovedDocument, type Assessment, type Device, type Intake, type ServiceCase, type ToolTrace,
} from './domain';
import { MODEL, rulesSummary, summarizeReports } from './gemini.server';
import skillInstructions from '../../../skills/medical-device-service/SKILL.md?raw';

export type Skill = {
  name: 'medical-device-service'; version: string; instructions: string; external: boolean;
  references?: { name: string; content: string }[];
};
const skillName = 'medical-device-service';
const bundledSkill: Skill = { name: skillName, version: '1.1.0', external: false, instructions: skillInstructions };

export function loadSkill(): Skill { return bundledSkill; }

type Extraction = Omit<Intake, 'deviceId' | 'missingFields'>;

const impactQuestion = '¿El equipo quedó completamente fuera de servicio?';
const backupQuestion = '¿Tienen disponible otro equipo para continuar la operación?';
const transducerQuestion = '¿La falla afecta a todos los transductores?';

function contextualReports(history: ServiceCase['messages']) {
  return history.flatMap(({ author, content }, index) => {
    if (author !== 'HOSPITAL') return [];
    const previous = history[index - 1];
    const answer = normalize(content).trim().match(/^(si|no)[.! ]*$/);
    if (previous?.author !== 'AGENT' || !answer) return [content];
    const yes = answer[1] === 'si';
    switch (previous.content) {
      case impactQuestion: return [yes ? 'Quedó fuera de servicio.' : 'No quedó totalmente inoperativo.'];
      case backupQuestion: return [yes ? 'Hay equipo de respaldo.' : 'Sin equipo de respaldo.'];
      case transducerQuestion: return [yes ? 'Afecta a todos los transductores.' : 'No afecta a todos los transductores.'];
      default: return [`Pregunta previa: ${previous.content}\nRespuesta: ${content}`];
    }
  });
}

function demoExtraction(messages: string[]): Extraction {
  const text = normalize(messages.join(' '));
  const answers = messages.map(normalize);
  const backupAnswer = answers.flatMap(value => value.split(/[.!?;\n,]|\bpero\b/))
    .findLast(value => /\b(respaldo|equipo alternativo|otro equipo|sin alternativa)\b/.test(value));
  const backupAvailable = backupAnswer && !/\b(no se|no sabemos|desconoc\w*)\b/.test(backupAnswer)
    ? !/\b(no (?:hay|tenemos|contamos|esta disponible|disponemos|funciona)|sin|ningun\w*)\b/.test(backupAnswer) : null;
  const impactStatements = answers.flatMap(value => value.split(/[.!?;\n]|\bpero\b/));
  const lastImpact = impactStatements.findLast(value =>
    /\b(no muestra imagen|sin imagen|no enciende|no prende|no arranca|no funciona|fuera de servicio|inoperante|no podemos (?:usar|operar)|no quedo totalmente inoperativo|intermitente|parcial|degradad\w*|lent[oa]|va y viene|puede utilizarse)\b/.test(value)) ?? text;
  const operationalImpact = /\b(no quedo totalmente inoperativo|intermitente|parcial|degradad\w*|lent[oa]|va y viene)\b/.test(lastImpact)
    ? 'DEGRADED' : /\b(no muestra imagen|sin imagen|no enciende|no prende|no arranca|no funciona|fuera de servicio|inoperante|no podemos (?:usar|operar))\b/.test(lastImpact)
    ? 'UNAVAILABLE' : /\b(intermitente|parcial|degradad\w*|lent[oa])\b/.test(text) ? 'DEGRADED'
      : /\b(preventivo|cosmetico|consulta|estado del (caso|servicio|reporte)|estatus del (caso|servicio|reporte)|puede utilizarse)\b/.test(text)
        ? 'NONE' : 'UNKNOWN';
  return {
    symptoms: messages.slice(0, 6),
    observedEvidence: messages.slice(0, 6),
    actionsAlreadyTaken: /\b(reinici\w*|reinicio)\b/.test(text) ? ['Reinicio reportado.'] : [],
    operationalImpact, backupAvailable, safetySignals: safetySignals(messages),
  };
}

export class Agent {
  readonly model: string;
  constructor(readonly skill: Skill) {
    this.model = process.env['GEMINI_API_KEY'] ? MODEL : 'rules';
  }

  async run(item: ServiceCase, config: Config, traces: ToolTrace[]) {
    const messages = contextualReports(item.messages);
    const trace = <T>(name: string, read: () => T): T => {
      const start = performance.now();
      try {
        const result = read();
        traces.push({ name, status: 'OK', durationMs: Math.round(performance.now() - start),
          resultCount: Array.isArray(result) ? result.length : Number(Boolean(result)) });
        return result;
      } catch (error) {
        traces.push({ name, status: 'FAILED', durationMs: Math.round(performance.now() - start), resultCount: 0 });
        throw error;
      }
    };
    const catalog = config.catalog;
    const device = trace('get_device', () => catalog.devices.find(candidate =>
      candidate.id === item.deviceId && candidate.orgId === item.orgId));
    ensure(device, 409, 'DEVICE_NOT_FOUND', 'El equipo del caso no está disponible.');
    const contract = trace('get_contract_and_warranty', () => catalog.contracts[device.id] ?? null);
    const history = trace('get_service_history', () => catalog.history[device.id] ?? []);
    const alreadyReviewed = (signal: Intake['safetySignals'][number]) => item.safetyCleared &&
      item.safetySignals?.some(previous => previous.code === signal.code && normalize(previous.evidence) === normalize(signal.evidence));
    const deterministicSignals = safetySignals(messages).filter(signal => !alreadyReviewed(signal));
    const extracted = demoExtraction(messages);
    // Use one redacted request. Never wait for a model before handling a known danger.
    const { context, details, ...aiSummary } = deterministicSignals.length || extracted.safetySignals.length
      ? rulesSummary(messages) : await summarizeReports(messages, fetch, this.skill.instructions);
    if (context) {
      if (context.danger !== 'NONE') extracted.safetySignals.push({
        code: context.danger, evidence: 'Posible riesgo identificado por Gemini. Requiere verificación humana.',
      });
      if (context.impact !== 'UNKNOWN') extracted.operationalImpact = context.impact;
      if (context.backup !== 'UNKNOWN') extracted.backupAvailable = context.backup === 'YES';
    }
    if (aiSummary.source === 'GEMINI') {
      if (aiSummary.symptoms.length) extracted.symptoms = aiSummary.symptoms;
      if (aiSummary.facts.length) extracted.observedEvidence = aiSummary.facts;
      if (details) extracted.actionsAlreadyTaken = details.actionsAlreadyTaken;
    }
    const sanitize = (values: string[]) => values.slice(0, 12).map(value => cleanText(value).slice(0, 500)).filter(Boolean);
    const signals = [...deterministicSignals, ...extracted.safetySignals].filter(signal => !alreadyReviewed(signal)).slice(0, 16);
    const uniqueSignals = [...new Map(signals.map(signal => [signal.code, {
      code: cleanText(signal.code).slice(0, 80), evidence: cleanText(signal.evidence).slice(0, 500),
    }])).values()];
    const triageText = normalize(messages.join(' '));
    const matchingDocuments = trace('search_approved_documents', () => catalog.documents.filter(doc =>
      doc.orgId === item.orgId && doc.model === device.model && matchesDocument(doc, triageText)).slice(0, 5));
    const backupAvailable = extracted.backupAvailable;
    const operationalImpact = extracted.operationalImpact;
    const needsTransducer = /\b(transductor|sonda)\b/.test(triageText) &&
      (!details || details.affectedTransducers === 'UNKNOWN') &&
      !/\b(todos|uno solo|solo uno|solo con uno|un solo transductor|el mismo transductor)\b/.test(triageText);
    const askedImpact = item.messages.some(m => m.author === 'AGENT' && m.content === impactQuestion);
    // Establish operational impact and backup before technical detail. Missing
    // priority inputs must not be pushed out by lower-value diagnostic questions.
    const question = operationalImpact === 'UNKNOWN'
      ? askedImpact ? '¿Qué función del equipo está afectada?' : impactQuestion
      : operationalImpact === 'UNAVAILABLE' && backupAvailable === null ? backupQuestion
        : needsTransducer ? transducerQuestion : null;
    const intake: Intake = {
      deviceId: device.id, symptoms: sanitize(extracted.symptoms), observedEvidence: sanitize(extracted.observedEvidence),
      actionsAlreadyTaken: sanitize(extracted.actionsAlreadyTaken), operationalImpact, backupAvailable,
      safetySignals: uniqueSignals, missingFields: [
        ...(operationalImpact === 'UNKNOWN' ? ['operationalImpact'] : []),
        ...(operationalImpact === 'UNAVAILABLE' && backupAvailable === null ? ['backupAvailable'] : []),
        ...(needsTransducer ? ['affectedTransducers'] : []),
      ],
    };
    const critical = uniqueSignals.length > 0;
    const compatible = !critical && matchingDocuments.length > 0 && /\b(sin imagen|no muestra imagen)\b/.test(triageText)
      && /\b(transductor|sonda)\b/.test(triageText);
    const parts = trace('check_parts_inventory', () => critical ? [] : catalog.parts.filter(part =>
      part.orgId === item.orgId && matchingDocuments.some(doc => doc.text.includes(part.number))));
    const technicians = trace('list_available_technicians', () => critical ? [] : catalog.technicians.filter(tech =>
      tech.orgId === item.orgId && tech.region === device.region && tech.certifications.includes(device.certification)));
    const assessment: Assessment = {
      summary: (aiSummary.summary || intake.symptoms[0] || messages[0] || 'Solicitud de servicio').slice(0, 500),
      hypotheses: compatible ? [{
        label: 'Posible falla en el transductor o en su conexión',
        confidence: 'LOW', evidenceFor: intake.observedEvidence.slice(0, 2), evidenceAgainst: [],
        sourceReferences: matchingDocuments.map(doc => doc.id),
      }] : [],
      nextBestQuestion: critical ? null : question,
      proposedAction: critical ? 'Derivar al responsable de seguridad para revisión.'
        : 'Preparar revisión presencial por un técnico certificado.',
      requiredCertification: device.certification, possiblePartNumbers: parts.map(part => part.number),
      requiresHumanReview: true,
      aiSummary,
    };
    return { intake, assessment, contract, history, documents: matchingDocuments, technicians, parts };
  }
}

function matchesDocument(doc: ApprovedDocument, query: string) {
  const words = new Set(query.match(/[a-z0-9]{4,}/g));
  const source = normalize(`${doc.title} ${doc.text}`);
  return [...words].some(word => source.includes(word));
}

export function deviceView(device: Device) {
  const { id, hospitalName, manufacturer, model, serialNumber, location, timezone } = device;
  return { id, hospitalName, manufacturer, model, serialNumber, location, timezone };
}
