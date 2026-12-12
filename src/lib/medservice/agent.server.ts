import type { Config } from "./config.server";
import {
  cleanText,
  ensure,
  findCaseDevice,
  normalize,
  resolveDeviceModel,
  safetySignals,
  type ApprovedDocument,
  type Assessment,
  type Device,
  type Intake,
  type ServiceCase,
  type ToolTrace,
  type QuestionField,
} from "./domain";
import { MODEL, rulesSummary, summarizeReports } from "./gemini.server";
import skillInstructions from "../../../skills/medical-device-service/SKILL.md?raw";
import { chooseReadTool, readTools, type ReadTool } from "./planner.server";

export type Skill = {
  name: "medical-device-service";
  version: string;
  instructions: string;
  external: boolean;
  references?: { name: string; content: string }[];
};
const skillName = "medical-device-service";
const bundledSkill: Skill = {
  name: skillName,
  version: "1.2.0",
  external: false,
  instructions: skillInstructions,
};

export function loadSkill(): Skill {
  return bundledSkill;
}

type Extraction = Omit<Intake, "deviceId" | "missingFields">;

const impactQuestion = "¿El equipo quedó completamente fuera de servicio?";
const backupQuestion = "¿Tienen disponible otro equipo para continuar la operación?";
const transducerQuestion = "¿La falla afecta a todos los transductores?";

function contextualReports(history: ServiceCase["messages"]) {
  let pending: QuestionField | undefined;
  return history.flatMap(({ author, content, questionField }, index) => {
    if (author !== "HOSPITAL") {
      if (questionField) pending = questionField;
      return [];
    }
    const field = pending;
    pending = undefined;
    const previous = history[index - 1];
    const answer = normalize(content)
      .trim()
      .match(/^(si|no)[.! ]*$/);
    if (!answer) return [content];
    const yes = answer[1] === "si";
    if (field === "operationalImpact")
      return [yes ? "Quedó fuera de servicio." : "No quedó totalmente inoperativo."];
    if (field === "backupAvailable")
      return [yes ? "Hay equipo de respaldo." : "Sin equipo de respaldo."];
    if (field === "affectedTransducers")
      return [yes ? "Afecta a todos los transductores." : "No afecta a todos los transductores."];
    if (previous?.author !== "AGENT") return [content];
    switch (previous.content) {
      case impactQuestion:
        return [yes ? "Quedó fuera de servicio." : "No quedó totalmente inoperativo."];
      case backupQuestion:
        return [yes ? "Hay equipo de respaldo." : "Sin equipo de respaldo."];
      case transducerQuestion:
        return [yes ? "Afecta a todos los transductores." : "No afecta a todos los transductores."];
      default:
        return [`Pregunta previa: ${previous.content}\nRespuesta: ${content}`];
    }
  });
}

function demoExtraction(messages: string[]): Extraction {
  const text = normalize(messages.join(" "));
  const answers = messages.map(normalize);
  const backupAnswer = answers
    .flatMap((value) => value.split(/[.!?;\n,]|\bpero\b/))
    .findLast((value) =>
      /\b(respaldo|equipo alternativo|otro equipo|sin alternativa)\b/.test(value),
    );
  const backupAvailable =
    backupAnswer && !/\b(no se|no sabemos|desconoc\w*)\b/.test(backupAnswer)
      ? !/\b(no (?:hay|tenemos|contamos|esta disponible|disponemos|funciona)|sin|falta|danad\w*|averiad\w*|descompuest\w*|no disponible|ningun\w*)\b/.test(
          backupAnswer,
        )
      : null;
  const impactStatements = answers.flatMap((value) => value.split(/[.!?;\n]|\bpero\b/));
  const lastImpact =
    impactStatements.findLast((value) =>
      /\b(no muestra imagen|sin imagen|no enciende|no prende|no arranca|no funciona|fuera de servicio|inoperante|no podemos (?:usar|operar)|no quedo totalmente inoperativo|intermitente|parcial|degradad\w*|lent[oa]|va y viene|puede utilizarse)\b/.test(
        value,
      ),
    ) ?? text;
  const operationalImpact =
    /\b(no quedo totalmente inoperativo|intermitente|parcial|degradad\w*|lent[oa]|va y viene)\b/.test(
      lastImpact,
    )
      ? "DEGRADED"
      : /\b(no muestra imagen|sin imagen|no enciende|no prende|no arranca|no funciona|fuera de servicio|inoperante|no podemos (?:usar|operar))\b/.test(
            lastImpact,
          )
        ? "UNAVAILABLE"
        : /\b(intermitente|parcial|degradad\w*|lent[oa])\b/.test(text)
          ? "DEGRADED"
          : /\b(preventivo|cosmetico|consulta|estado del (caso|servicio|reporte)|estatus del (caso|servicio|reporte)|puede utilizarse)\b/.test(
                text,
              )
            ? "NONE"
            : "UNKNOWN";
  return {
    symptoms: messages.slice(0, 6),
    observedEvidence: messages.slice(0, 6),
    actionsAlreadyTaken: /\b(reinici\w*|reinicio)\b/.test(text) ? ["Reinicio reportado."] : [],
    operationalImpact,
    backupAvailable,
    safetySignals: safetySignals(messages),
  };
}

export class Agent {
  readonly model: string;
  constructor(readonly skill: Skill) {
    this.model = process.env["GEMINI_API_KEY"] ? MODEL : "rules";
  }

  async run(
    item: ServiceCase,
    config: Config,
    traces: ToolTrace[],
    checkpoint: () => Promise<void> = async () => {},
    deadlineAt = Date.now() + 22000,
  ) {
    const messages = contextualReports(item.messages);
    const trace = async <T>(
      name: string,
      read: () => T | Promise<T>,
      count?: (result: T) => number,
    ): Promise<T> => {
      const start = performance.now();
      const step: ToolTrace = { name, status: "RUNNING", durationMs: 0, resultCount: 0 };
      traces.push(step);
      await checkpoint();
      try {
        const result = await read();
        Object.assign(step, {
          status: "OK",
          durationMs: Math.round(performance.now() - start),
          resultCount: count
            ? count(result)
            : Array.isArray(result)
              ? result.length
              : Number(Boolean(result)),
        });
        await checkpoint();
        return result;
      } catch (error) {
        Object.assign(step, {
          status: "FAILED",
          durationMs: Math.round(performance.now() - start),
          resultCount: 0,
        });
        throw error;
      }
    };
    const catalog = config.catalog;
    const device = await trace("get_device", () => findCaseDevice(catalog, item));
    ensure(device, 409, "DEVICE_NOT_FOUND", "El equipo del caso no está disponible.");
    const deviceModel = resolveDeviceModel(device);
    const alreadyReviewed = (signal: Intake["safetySignals"][number]) =>
      item.safetyCleared &&
      item.safetySignals?.some(
        (previous) =>
          previous.code === signal.code &&
          normalize(previous.evidence) === normalize(signal.evidence),
      );
    const deterministicSignals = safetySignals(messages).filter(
      (signal) => !alreadyReviewed(signal),
    );
    const extracted = demoExtraction(messages);
    // Use one redacted request. Never wait for a model before handling a known danger.
    const safetyBypass = deterministicSignals.length > 0 || extracted.safetySignals.length > 0;
    const { context, details, ...aiSummary } = await trace(
      "interpret_report",
      () =>
        deviceModel && !safetyBypass
          ? summarizeReports(messages, fetch, this.skill.instructions, deviceModel, deadlineAt)
          : rulesSummary(messages, safetyBypass ? "SAFETY_BYPASS" : undefined),
      (result) => Number(result.source === "GEMINI"),
    );
    if (context) {
      if (context.danger !== "NONE")
        extracted.safetySignals.push({
          code: context.danger,
          evidence: "Posible riesgo identificado por Gemini. Requiere verificación humana.",
        });
      if (context.impact !== "UNKNOWN") extracted.operationalImpact = context.impact;
      if (context.backup !== "UNKNOWN") extracted.backupAvailable = context.backup === "YES";
    }
    if (aiSummary.source === "GEMINI") {
      if (aiSummary.symptoms.length) extracted.symptoms = aiSummary.symptoms;
      if (aiSummary.facts.length) extracted.observedEvidence = aiSummary.facts;
      if (details) extracted.actionsAlreadyTaken = details.actionsAlreadyTaken;
    }
    const sanitize = (values: string[]) =>
      values
        .slice(0, 12)
        .map((value) => cleanText(value).slice(0, 500))
        .filter(Boolean);
    const signals = [...deterministicSignals, ...extracted.safetySignals]
      .filter((signal) => !alreadyReviewed(signal))
      .slice(0, 16);
    const uniqueSignals = [
      ...new Map(
        signals.map((signal) => [
          signal.code,
          {
            code: cleanText(signal.code).slice(0, 80),
            evidence: cleanText(signal.evidence).slice(0, 500),
          },
        ]),
      ).values(),
    ];
    const triageText = normalize(messages.join(" "));
    const backupAvailable = extracted.backupAvailable;
    const operationalImpact = extracted.operationalImpact;
    const mentionsTransducer =
      deviceModel?.category === "ULTRASOUND" && /\b(transductor(?:es)?|sondas?)\b/.test(triageText);
    const needsTransducer =
      mentionsTransducer &&
      (!details || details.affectedTransducers === "UNKNOWN") &&
      !/\b(tod[oa]s|un[oa] sol[oa]|solo un[oa]|solo con un[oa]|un solo transductor|una sola sonda|el mismo transductor|la misma sonda)\b/.test(
        triageText,
      );
    const askedImpact = item.messages.some(
      (m) =>
        m.author === "AGENT" &&
        (m.questionField === "operationalImpact" || m.content === impactQuestion),
    );
    const askedBackup = item.messages.some(
      (m) => m.author === "AGENT" && m.questionField === "backupAvailable",
    );
    // Establish operational impact and backup before technical detail. Missing
    // priority inputs must not be pushed out by lower-value diagnostic questions.
    let questionField: QuestionField | undefined;
    if (deviceModel) {
      if (operationalImpact === "UNKNOWN") questionField = "operationalImpact";
      else if (operationalImpact === "UNAVAILABLE" && backupAvailable === null) {
        questionField = "backupAvailable";
      } else if (needsTransducer) questionField = "affectedTransducers";
    }
    // Questions retain a typed meaning so short answers don't depend on matching prose.
    const focus = mentionsTransducer
      ? "la falla del transductor"
      : /\b(ruido|sonido|vibra\w*)\b/.test(triageText)
        ? "el ruido reportado"
        : /\b(imagen|pantalla)\b/.test(triageText)
          ? "el problema de imagen"
          : "la falla reportada";
    const question =
      questionField === "operationalImpact"
        ? askedImpact
          ? "Necesito precisar la función afectada: ¿qué debería hacer o detectar el equipo y qué observan en su lugar? Describe solo lo que ya vieron, sin hacer nuevas pruebas."
          : `Para priorizar ${focus}, necesito conocer el impacto. ¿El equipo quedó completamente fuera de servicio?`
        : questionField === "backupAvailable"
          ? askedBackup
            ? "¿Pueden confirmar con el responsable del área si cuentan con otro equipo utilizable para continuar la operación? Si no lo saben, pueden indicarlo y coordinación ayudará a verificarlo."
            : "El equipo está fuera de servicio; voy a preparar la atención según la continuidad del hospital. ¿Tienen disponible otro equipo para continuar la operación?"
          : questionField === "affectedTransducers"
            ? "Para que el técnico reciba un alcance preciso, describe solo lo que ya observaron, sin hacer nuevas pruebas. ¿La falla afecta a todos los transductores?"
            : null;
    const intake: Intake = {
      deviceId: device.id,
      symptoms: sanitize(extracted.symptoms),
      observedEvidence: sanitize(extracted.observedEvidence),
      actionsAlreadyTaken: sanitize(extracted.actionsAlreadyTaken),
      operationalImpact,
      backupAvailable,
      safetySignals: uniqueSignals,
      missingFields: [
        ...(deviceModel ? [] : ["deviceModel"]),
        ...(operationalImpact === "UNKNOWN" ? ["operationalImpact"] : []),
        ...(operationalImpact === "UNAVAILABLE" && backupAvailable === null
          ? ["backupAvailable"]
          : []),
        ...(needsTransducer ? ["affectedTransducers"] : []),
      ],
    };
    const critical = uniqueSignals.length > 0;
    let contract: Config["catalog"]["contracts"][string] | null = null;
    let history: string[] = [];
    let matchingDocuments: ApprovedDocument[] = [];
    let parts: Config["catalog"]["parts"] = [];
    let technicians: Config["catalog"]["technicians"] = [];
    const remaining = new Set<ReadTool>(critical ? [] : readTools);
    let plannerEnabled = aiSummary.source === "GEMINI";
    let decisions = 0;
    while (deviceModel && remaining.size) {
      // Inventory depends on approved document matches. No unrestricted tools,
      // model-supplied IDs, or repeated calls; at most three model decisions.
      const available = [...remaining].filter(
        (name) => name !== "check_parts_inventory" || !remaining.has("search_approved_documents"),
      );
      let selected: ReadTool | null = null;
      if (plannerEnabled && decisions < 3) {
        decisions++;
        selected = await trace("plan_next_action", () =>
          chooseReadTool(
            available,
            {
              summary: aiSummary.summary,
              missingFields: intake.missingFields,
              completed: traces
                .filter((t) => t.status === "OK")
                .map((t) => ({ name: t.name, resultCount: t.resultCount })),
            },
            fetch,
            deadlineAt,
          ),
        );
        if (!selected) plannerEnabled = false;
      }
      const name = selected ?? available[0]!;
      remaining.delete(name);
      switch (name) {
        case "get_contract_and_warranty":
          contract = await trace(name, () => catalog.contracts[device.id] ?? null);
          break;
        case "get_service_history":
          history = await trace(name, () => catalog.history[device.id] ?? []);
          break;
        case "search_approved_documents":
          matchingDocuments = await trace(name, () =>
            catalog.documents
              .filter(
                (doc) =>
                  doc.orgId === item.orgId &&
                  doc.manufacturer.trim() === deviceModel.manufacturer &&
                  doc.model.trim() === deviceModel.model &&
                  matchesDocument(doc, triageText),
              )
              .slice(0, 5),
          );
          break;
        case "check_parts_inventory":
          parts = await trace(name, () =>
            catalog.parts.filter(
              (part) =>
                part.orgId === item.orgId &&
                matchingDocuments.some((doc) => doc.text.includes(part.number)) &&
                part.available > 0,
            ),
          );
          break;
        case "list_available_technicians":
          technicians = await trace(name, () =>
            catalog.technicians.filter(
              (tech) =>
                tech.orgId === item.orgId &&
                tech.region === device.region &&
                tech.certifications.includes(device.certification) &&
                tech.availability.some((window) => Date.parse(window.end) > Date.now()),
            ),
          );
          break;
      }
    }
    const compatible =
      mentionsTransducer &&
      matchingDocuments.length > 0 &&
      /\b(sin imagen|no muestra imagen)\b/.test(triageText);
    const assessment: Assessment = {
      summary: (
        aiSummary.summary ||
        intake.symptoms[0] ||
        messages[0] ||
        "Solicitud de servicio"
      ).slice(0, 500),
      hypotheses: compatible
        ? [
            {
              label: "Posible falla en el transductor o en su conexión",
              confidence: "LOW",
              evidenceFor: intake.observedEvidence.slice(0, 2),
              evidenceAgainst: [],
              sourceReferences: matchingDocuments.map((doc) => doc.id),
            },
          ]
        : [],
      nextBestQuestion: critical ? null : question,
      nextQuestionField:
        critical ||
        (questionField === "operationalImpact" && askedImpact) ||
        (questionField === "backupAvailable" && askedBackup)
          ? undefined
          : questionField,
      proposedAction: critical
        ? "Derivar al responsable de seguridad para revisión."
        : deviceModel
          ? "Preparar revisión presencial por un técnico certificado."
          : "Solicitar a coordinación la verificación del fabricante y el modelo.",
      requiredCertification: device.certification,
      possiblePartNumbers: parts.map((part) => part.number),
      requiresHumanReview: true,
      aiSummary,
    };
    return {
      intake,
      assessment,
      contract,
      history,
      documents: matchingDocuments,
      technicians,
      parts,
    };
  }
}

function matchesDocument(doc: ApprovedDocument, query: string) {
  const words = new Set(query.match(/[a-z0-9]{4,}/g));
  const source = normalize(`${doc.title} ${doc.text}`);
  return [...words].some((word) => source.includes(word));
}

export function deviceView(device: Device) {
  const { id, hospitalName, manufacturer, model, serialNumber, location, timezone } = device;
  return { id, hospitalName, manufacturer, model, serialNumber, location, timezone };
}
