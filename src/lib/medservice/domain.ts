export const roles = ["HOSPITAL", "COORDINATOR", "TECHNICIAN", "SAFETY", "ADMIN"] as const;
export type Role = (typeof roles)[number];
export const priorities = ["P1", "P2", "P3", "P4"] as const;
export type Priority = (typeof priorities)[number];
export const statuses = [
  "DRAFT",
  "INTAKE",
  "NEEDS_INFORMATION",
  "TRIAGED",
  "NEEDS_REVIEW",
  "APPROVED",
  "SCHEDULED",
  "IN_PROGRESS",
  "RESOLUTION_REVIEW",
  "RESOLVED",
  "CLOSED",
  "SAFETY_ESCALATED",
  "SAFETY_REVIEW",
  "CANCELLED",
] as const;
export type Status = (typeof statuses)[number];
export const impacts = ["NONE", "DEGRADED", "UNAVAILABLE", "UNKNOWN"] as const;
export type Impact = (typeof impacts)[number];
export type Actor = {
  id: string;
  role: Role;
  orgId: string;
  hospitalId?: string;
  technicianId?: string;
};
export type DeviceCategory = "ULTRASOUND" | "PATIENT_MONITOR" | "VENTILATOR";
export type Device = {
  id: string;
  orgId: string;
  hospitalId: string;
  hospitalName: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  location: string;
  timezone: string;
  qrHash: string;
  qrExpiresAt?: string;
  certification: string;
  region: string;
  category: DeviceCategory;
  documentationHost?: string;
};
export type DeviceModel = Pick<Device, "manufacturer" | "model" | "category">;
export type EquipmentIssue =
  "SENSOR" | "TRANSDUCER" | "POWER" | "BATTERY" | "DISPLAY" | "CONNECTIVITY" | "ALARM" | "MANUAL";
export type Technician = {
  id: string;
  orgId: string;
  name: string;
  region: string;
  certifications: string[];
  availability: { start: string; end: string }[];
};
export type ApprovedDocument = {
  id: string;
  orgId: string;
  manufacturer: string;
  model: string;
  title: string;
  version: string;
  section: string;
  text: string;
  guidance?: { issue: EquipmentIssue; section: string; explanation: string }[];
};
export type Contract = {
  type: string;
  start: string;
  end: string;
  slaHours: Record<Priority, number>;
  warrantyEndsAt: string;
};
export type Catalog = {
  devices: Device[];
  technicians: Technician[];
  documents: ApprovedDocument[];
  contracts: Record<string, Contract>;
  history: Record<string, string[]>;
  parts: { orgId: string; number: string; description: string; available: number }[];
};
export type EvidenceSignal = { code: string; evidence: string };
export type Intake = {
  deviceId: string;
  symptoms: string[];
  observedEvidence: string[];
  actionsAlreadyTaken: string[];
  operationalImpact: Impact;
  backupAvailable: boolean | null;
  safetySignals: EvidenceSignal[];
  missingFields: string[];
};
export type Assessment = {
  summary: string;
  hypotheses: {
    label: string;
    confidence: "LOW" | "MEDIUM" | "HIGH";
    evidenceFor: string[];
    evidenceAgainst: string[];
    sourceReferences: string[];
  }[];
  nextBestQuestion: string | null;
  proposedAction: string;
  requiredCertification: string;
  possiblePartNumbers: string[];
  requiresHumanReview: boolean;
  aiSummary?: {
    source: "GEMINI" | "RULES";
    summary: string;
    symptoms: string[];
    facts: string[];
    fallbackReason?:
      "NOT_CONFIGURED" | "HTTP_ERROR" | "INVALID_OUTPUT" | "UNAVAILABLE" | "SAFETY_BYPASS";
  };
  nextQuestionField?: QuestionField;
};
export type QuestionField = "operationalImpact" | "backupAvailable" | "affectedTransducers";
export type Attachment = {
  id: string;
  mimeType: string;
  size: number;
  uploadedBy: string;
  hospitalVisible: boolean;
  state: "PENDING" | "READY";
  reservedAt?: string;
  expiresAt?: string;
  sha256?: string;
  storageKey?: string;
};
export type TimelineEvent = {
  seq: number;
  at: string;
  actorId: string;
  actorType: "USER" | "AGENT" | "SYSTEM";
  type: string;
  status: Status;
  runId?: string;
  public: boolean;
  data: Record<string, unknown>;
};
export type ToolTrace = {
  name: string;
  status: "RUNNING" | "OK" | "FAILED";
  durationMs: number;
  resultCount: number;
};
export type AgentRun = {
  id: string;
  skillVersion: string;
  model: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "STALE";
  startedAt: string;
  completedAt?: string;
  errorCode?: string;
  tools: ToolTrace[];
};
export type WorkOrder = {
  id: string;
  status: "DRAFT" | "APPROVED" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  summary: string;
  certification: string;
  partNumbers: string[];
  tools: string[];
  instructions: string;
  technicianId: string;
  scheduledStart: string;
  scheduledEnd: string;
  approvedBy?: string;
  resolution?: { findings: string; actions: string; usedParts: string[]; report: string };
};
export type ApprovalAction = "SCHEDULE" | "CUSTOMER_UPDATE" | "CLOSE";
export type Approval = {
  id: string;
  action: ApprovalAction;
  payload: Record<string, unknown>;
  payloadHash: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXECUTED" | "SUPERSEDED";
  requestedBy: string;
  requestedAt: string;
  agentRunId?: string;
  reviewerId?: string;
  decidedAt?: string;
  reason?: string;
};
export type ServiceCase = {
  id: string;
  orgId: string;
  hospitalId: string;
  deviceId: string;
  requesterId: string;
  ref: string;
  createdAt: string;
  updatedAt: string;
  status: Status;
  priority: Priority | null;
  safetyEscalated: boolean;
  safetyCleared: boolean;
  safetySignals?: EvidenceSignal[];
  revision: number;
  creationHash: string;
  analysisPending?: boolean;
  priorityOverride?: Priority;
  crmCaseId?: string;
  contract?: Contract | null;
  history?: string[];
  intake?: Intake;
  assessment?: Assessment;
  order?: WorkOrder;
  question?: string;
  questionsAsked: number;
  customerReceivedAt?: string;
  customerSatisfiedAt?: string;
  remoteResolution?: { report: string; confirmedAt: string };
  messages: {
    id: string;
    at: string;
    author: "HOSPITAL" | "AGENT" | "COORDINATOR";
    content: string;
    questionField?: QuestionField;
    research?: { sources: { title: string; url: string }[]; searchSuggestions: string };
  }[];
  attachments: Attachment[];
  approvals: Approval[];
  timeline: TimelineEvent[];
  runs: AgentRun[];
  notifications: { id: string; at: string; audience: "HOSPITAL" | "TECHNICIAN"; message: string }[];
  commands: { scope: string; key: string; hash: string; response: unknown }[];
};

export function findCaseDevice(
  catalog: Catalog,
  { deviceId, orgId, hospitalId }: Pick<ServiceCase, "deviceId" | "orgId" | "hospitalId">,
): Device | undefined {
  const matches = catalog.devices.filter(
    (device) =>
      device.id === deviceId && device.orgId === orgId && device.hospitalId === hospitalId,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function resolveDeviceModel(device: Device): DeviceModel | null {
  const manufacturer = device.manufacturer.trim();
  const model = device.model.trim();
  return manufacturer && model ? { manufacturer, model, category: device.category } : null;
}

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: object = {},
  ) {
    super(message);
  }
}

export function ensure(
  condition: unknown,
  status: number,
  code: string,
  message: string,
): asserts condition {
  if (!condition) throw new AppError(status, code, message);
}

export const now = () => new Date().toISOString();

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
    return `{${entries
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

// Only synthetically generated or authorized equipment data belong in this API.
export function cleanText(value: string): string {
  return value
    .trim()
    .replace(/\b(correo|email)\s*[:=]?\s*[\w.+-]+@[\w.-]+\.\w{2,}\b/giu, "$1 [dato omitido]")
    .replace(/\b[\w.+-]+@[\w.-]+\.\w{2,}\b/gu, "[dato omitido]")
    .replace(/\b[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z\d]\d\b/giu, "[dato de paciente omitido]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[dato omitido]")
    .replace(
      /\b(?:nombre del paciente|paciente)\s+(?!sin\b|con\b|en\b|despues\b|después\b|no\b|que\b)[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3}/gu,
      "[dato de paciente omitido]",
    )
    .replace(
      /\b(?:nombre\s+del\s+paciente|paciente|expediente(?:\s+cl[ií]nico)?|curp)\s*(?::|=|n[uú]mero|#)\s*[^\n,;.!?]+/giu,
      "[dato de paciente omitido]",
    )
    .replace(/\b(?:sk|ghp|xoxb)[_-][a-z0-9_-]{12,}\b/giu, "[secreto omitido]");
}

const criticalPatterns: [string, RegExp][] = [
  [
    "SMOKE_OR_FIRE",
    /\b(humo|humea\w*|smoke|fuego|fire|llamas|flamazo|incendi\w*|se quemo|se esta quemando)\b/,
  ],
  ["EXPLOSION", /\b(explot\w*|explosion\w*|estall\w*|explod\w*|trono|revent\w*)\b/],
  [
    "PERSON_AT_RISK",
    /\b(nos (?:vamos a )?mor\w*|nos muri\w*|se (?:esta|estan|va|van) (?:a )?mori\w*|vamos a morir|personas? (?:herid|lesionad|atrapad|inconscient)\w*|herid[oa]s|lesionad[oa]s?|lastimad[oa]s?|quemaduras?|inconscient\w*|no respira|sin signos vitales|desmay\w*|emergencia|auxilio|ayuda urgente)\b/,
  ],
  ["BURNING_SMELL", /\b(quemad[oa]|burning (?:odor|odour|smell)|olor a quemado)\b/],
  [
    "ELECTRICAL_SHOCK",
    /\b(descargas? electricas?|(?:dio|recibi|recibio) (?:una )?descarga|dio (?:un )?toques?(?: electricos?)?|arco electrico|electrocut\w*|electric shock|chispas?|chispe\w*|sparks|corto ?circuito)\b/,
  ],
  [
    "DAMAGE_OR_INJURY",
    /\b(dano fisico|carcasa rota|cable expuesto|lesion\w*|injur\w*|herid[oa]|incidente grave)\b/,
  ],
  [
    "UNEXPECTED_HEAT",
    /\b(se calento|sobrecalent\w*|calentamiento|recalent\w*|componentes derretidos|overheat\w*|unexpected heat)\b/,
  ],
  [
    "EXPOSED_CONDUCTOR",
    /\b(conductor(?:es)? expuest[oa]s?|cables? pelad[oa]s?|exposed (?:conductors?|wires?))\b/,
  ],
  [
    "FLUID_INGRESS",
    /\b((?:entro|ingreso) (?:agua|liquido)|(?:entrada|ingreso|filtracion) de (?:agua|liquido)|fluid ingress|liquid ingress)\b/,
  ],
  [
    "DEATH_OR_SERIOUS_DETERIORATION",
    /\b(falleci\w*|muerte|muert[oa]s?|murio|murieron|morimos|morir\w*|death|deterioro grave|serious deterioration)\b/,
  ],
  [
    "DANGEROUS_BEHAVIOR",
    /\b(comportamiento peligroso|se movio sol[oa]|alarmas? inesperadas?|activacion inesperada|dangerous behavior|unexpected alarm)\b/,
  ],
  [
    "SAFETY_CRITICAL_FUNCTION",
    /\b(?:fall[oa]|perdida) de (?:una |la )?funcion critica de seguridad\b/,
  ],
  [
    "SAFE_USE_QUERY",
    /\b(es seguro (?:seguir )?(?:usando|usar|utilizar)|seguro para seguir usando|seguimos usando|can (?:we|i) keep using)\b/,
  ],
];

function isNegated(prefix: string, match: string) {
  if (
    /\b(?:no|no se|nunca|nunca se)\s+$/.test(prefix) &&
    /^(?:se quemo|entro (?:agua|liquido)|ingreso (?:agua|liquido))$/.test(match)
  )
    return true;
  if (match === "emergencia" && /\b(?:boton|sala|servicio|puerta|luz|equipo) de $/.test(prefix))
    return true;
  if (
    /\b(?:no|nadie|no se|ni)\s+$/.test(prefix) &&
    /^(?:exploto|estallo|revento|incendio|murio|murieron|morimos|fallecio|fallecieron)$/.test(match)
  )
    return true;
  if (/\b(?:no hay|no hubo|sin) (?:una?|ninguna?|personas?)\s+$/.test(prefix)) return true;
  // Match local denials, including comma/"ni" enumerations. A contrast or
  // sentence boundary is already split by safetySignals, so later hazards survive.
  if (
    /\b(?:no se|no|nunca se|nunca|jamas se)\s+$/.test(prefix) &&
    /^(?:se calento|sobrecalent\w*|recalent\w*|humea\w*|chispe\w*|explot\w*|estall\w*|revent\w*)$/.test(
      match,
    )
  )
    return true;
  const absent =
    /\b(?:sin|no hay|no hubo|no tiene|no presenta|no presento|no observamos|no sale|no huele a|ausencia de|nadie(?: esta| salio| resulto| quedo)?|ningun\w*(?: persona)?(?: esta| salio| resulto| quedo)?|no se (?:vio|observo|detecta|detecto|detectaron))\s+(?:(?:una?|ninguna?)\s+)?(.*)$/.exec(
      prefix,
    );
  // A direct denial may enumerate several symptoms with a comma or "ni".
  return (
    absent &&
    /^(?:(?:olor(?: a quemado)?|olores|humo|fuego|llamas|chispas|descarga electrica|calentamiento|calor|lesiones?|liquido|agua|danos?|explosion|heridos?|lesionados?|lastimados?|muertos?|fallecidos?|personas? heridas?)\s*(?:,\s*)?(?:(?:ni|y|o)\s+)?(?:tampoco\s+)?)*$/.test(
      absent[1]!.trimStart(),
    )
  );
}

export function safetySignals(messages: string[]): EvidenceSignal[] {
  const parts = messages
    .flatMap((message) => normalize(message).split(/[.!?;\n]|\b(?:pero|aunque|sin embargo)\b/))
    .map((part) => part.replace(/\s+/g, " "));
  return criticalPatterns.flatMap(([code, pattern]) => {
    const match = parts
      .flatMap((part) => [...part.matchAll(new RegExp(pattern.source, "g"))])
      .find((result) => {
        if (
          code === "DEATH_OR_SERIOUS_DETERIORATION" &&
          /\b(?:bateria|pila|pantalla|monitor|equipo|motor|componente)\b/.test(
            result.input.slice(
              result.index + result[0].length,
              result.index + result[0].length + 35,
            ),
          ) &&
          !/\b(?:paciente|persona|alguien|nos|ellos)\b/.test(result.input)
        )
          return false;
        return !isNegated(result.input.slice(0, result.index), result[0]);
      });
    return match ? [{ code, evidence: match[0] }] : [];
  });
}

export function calculatePriority(intake: Intake): Priority | null {
  if (intake.safetySignals.length) return "P1";
  if (intake.operationalImpact === "UNAVAILABLE") {
    return intake.backupAvailable === null ? null : intake.backupAvailable ? "P3" : "P2";
  }
  if (intake.operationalImpact === "DEGRADED") return "P3";
  return intake.operationalImpact === "NONE" ? "P4" : null;
}

export function validateServiceReport(value: string) {
  const report = normalize(value);
  ensure(
    !/\b(?:expediente(?: clinico)?|curp)\s*(?:[:=#-]\s*|numero\s+|n\.?\s*)?[a-z]*\d+\b/.test(
      report,
    ) && !/\bnombre del paciente\s*[:=]\s*\S/.test(report),
    400,
    "PATIENT_DATA_DETECTED",
    "Retira los datos de identificación del paciente y vuelve a enviar el reporte del equipo.",
  );
  ensure(
    !/\b(?:diagnostico|tratamiento|diagnosis|treatment)\b[^.!?\n]{0,100}\b(?:paciente|patient)\b/.test(
      report,
    ),
    400,
    "OUT_OF_SCOPE",
    "Este portal recibe reportes de servicio del equipo.",
  );
}

export function event(
  item: ServiceCase,
  type: string,
  actor: Actor | "SYSTEM" | { runId: string },
  data: Record<string, unknown> = {},
  visible = false,
) {
  const at = now();
  item.updatedAt = at;
  item.timeline.push({
    seq: item.timeline.length + 1,
    at,
    type,
    status: item.status,
    public: visible,
    data,
    actorType: actor === "SYSTEM" ? "SYSTEM" : "runId" in actor ? "AGENT" : "USER",
    actorId: actor === "SYSTEM" ? "system" : "runId" in actor ? "agent" : actor.id,
    ...(actor !== "SYSTEM" && "runId" in actor ? { runId: actor.runId } : {}),
  });
}

const transitions: Record<Status, Status[]> = {
  DRAFT: ["INTAKE"],
  INTAKE: ["NEEDS_INFORMATION", "TRIAGED", "SAFETY_ESCALATED"],
  NEEDS_INFORMATION: ["INTAKE", "TRIAGED", "SAFETY_ESCALATED"],
  TRIAGED: ["NEEDS_REVIEW", "INTAKE", "SAFETY_ESCALATED"],
  NEEDS_REVIEW: ["APPROVED", "INTAKE", "RESOLUTION_REVIEW", "SAFETY_ESCALATED"],
  APPROVED: ["SCHEDULED", "NEEDS_REVIEW", "INTAKE", "SAFETY_ESCALATED"],
  SCHEDULED: ["IN_PROGRESS", "SAFETY_ESCALATED"],
  IN_PROGRESS: ["RESOLUTION_REVIEW", "SAFETY_ESCALATED"],
  RESOLUTION_REVIEW: ["RESOLVED", "NEEDS_REVIEW", "SAFETY_ESCALATED"],
  RESOLVED: ["CLOSED", "NEEDS_REVIEW", "SAFETY_ESCALATED"],
  CLOSED: [],
  SAFETY_ESCALATED: ["SAFETY_REVIEW"],
  SAFETY_REVIEW: [
    "INTAKE",
    "NEEDS_REVIEW",
    "SCHEDULED",
    "IN_PROGRESS",
    "RESOLUTION_REVIEW",
    "RESOLVED",
  ],
  CANCELLED: [],
};

export function transition(
  item: ServiceCase,
  status: Status,
  actor: Parameters<typeof event>[2],
  reason?: string,
) {
  if (item.status === status) return;
  const cancellable = [
    "DRAFT",
    "INTAKE",
    "NEEDS_INFORMATION",
    "TRIAGED",
    "NEEDS_REVIEW",
    "APPROVED",
    "SCHEDULED",
  ];
  ensure(
    transitions[item.status].includes(status) ||
      (status === "CANCELLED" && cancellable.includes(item.status)),
    409,
    "INVALID_TRANSITION",
    `No se permite pasar de ${item.status} a ${status}.`,
  );
  const previous = item.status;
  item.status = status;
  event(item, "STATUS_CHANGED", actor, { previous, status }, true);
  if (reason) event(item, "TRANSITION_REASON", actor, { reason });
}

export const terminal = (item: ServiceCase) =>
  item.status === "CLOSED" || item.status === "CANCELLED";
export const hold = (item: ServiceCase) => item.safetyEscalated && !item.safetyCleared;

export function invalidateApprovals(item: ServiceCase, actions: ApprovalAction[]) {
  for (const approval of item.approvals) {
    if (actions.includes(approval.action) && ["PENDING", "APPROVED"].includes(approval.status)) {
      approval.status = "SUPERSEDED";
      event(item, "APPROVAL_SUPERSEDED", "SYSTEM", {
        approvalId: approval.id,
        action: approval.action,
      });
    }
  }
}

export function escalate(
  item: ServiceCase,
  actor: Parameters<typeof event>[2],
  signals: EvidenceSignal[],
) {
  item.safetyEscalated = true;
  item.safetyCleared = false;
  item.priority = "P1";
  item.question = undefined;
  if (item.assessment) item.assessment.nextBestQuestion = null;
  item.analysisPending = false;
  item.safetySignals = [
    ...new Map(
      [...(item.safetySignals ?? []), ...signals].map((signal) => [signal.code, signal]),
    ).values(),
  ];
  // Retain scheduled work and its reservation while the safety reviewer decides how to resume.
  if (item.order?.status === "APPROVED") {
    item.order.status = "DRAFT";
    item.order.approvedBy = undefined;
  }
  invalidateApprovals(item, ["SCHEDULE", "CLOSE", "CUSTOMER_UPDATE"]);
  if (item.status !== "SAFETY_REVIEW") transition(item, "SAFETY_ESCALATED", actor);
  event(item, "SAFETY_ESCALATED", actor, { signals });
}
