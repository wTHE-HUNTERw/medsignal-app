import { Type, type TSchema } from "@sinclair/typebox";
import { impacts, priorities, statuses } from "./domain";

export const object = <T extends Record<string, TSchema>>(properties: T) =>
  Type.Object(properties, { additionalProperties: false });
export const text = (max = 4000) => Type.String({ minLength: 1, maxLength: max, pattern: "\\S" });
export const choice = <T extends string>(values: readonly T[]) =>
  Type.Union(values.map((value) => Type.Literal(value)));
export const nullable = <T extends TSchema>(schema: T) => Type.Union([schema, Type.Null()]);
export const uuid = Type.String({ format: "uuid" });
export const dateTime = Type.String({ format: "date-time" });
export const status = choice(statuses);
export const priority = choice(priorities);
export const strings = Type.Array(Type.String());
export const data = Type.Record(Type.String(), Type.Unknown());
export const idParams = object({ id: uuid });
export const error = object({
  error: object({
    code: Type.String(),
    message: Type.String(),
    requestId: Type.String(),
    details: Type.Unknown(),
  }),
});
export const device = object({
  id: Type.String(),
  hospitalName: Type.String(),
  manufacturer: Type.String(),
  model: Type.String(),
  serialNumber: Type.String(),
  location: Type.String(),
  timezone: Type.String(),
});
export const notification = object({
  id: uuid,
  at: dateTime,
  audience: choice(["HOSPITAL", "TECHNICIAN"]),
  message: Type.String(),
});
export const entry = object({
  id: uuid,
  at: dateTime,
  author: choice(["HOSPITAL", "AGENT", "COORDINATOR"]),
  content: Type.String(),
  research: Type.Optional(
    object({
      sources: Type.Array(object({ title: Type.String(), url: Type.String() })),
      searchSuggestions: Type.String(),
    }),
  ),
});
export const file = object({ id: uuid, mimeType: Type.String(), size: Type.Integer() });
export const portalFields = {
  id: uuid,
  ref: Type.String(),
  status,
  priority: nullable(priority),
  device,
  createdAt: dateTime,
  updatedAt: dateTime,
  question: nullable(Type.String()),
  safetyEscalated: Type.Boolean(),
  schedule: nullable(object({ start: dateTime, end: dateTime })),
  customerReceivedAt: nullable(dateTime),
  attachments: Type.Array(file),
  messages: Type.Array(entry),
  notifications: Type.Array(notification),
  agentActivity: Type.Optional(
    object({
      status: choice([
        "SAFETY_BLOCKED",
        "RUNNING",
        "FAILED",
        "WAITING_FOR_INFORMATION",
        "WAITING_FOR_APPROVAL",
        "WAITING_FOR_REVIEW",
        "COMPLETE",
        "IDLE",
      ]),
      runId: nullable(uuid),
      steps: Type.Array(
        object({
          id: Type.String(),
          label: Type.String(),
          status: choice(["RUNNING", "OK", "FAILED"]),
          detail: Type.String(),
        }),
      ),
    }),
  ),
};
export const portal = object(portalFields);
export const create = object({
  created: Type.Boolean(),
  caseToken: Type.String(),
  ...portalFields,
});
export const timeline = object({
  seq: Type.Integer(),
  at: dateTime,
  type: Type.String(),
  status,
  actorId: Type.Optional(Type.String()),
  actorType: choice(["USER", "AGENT", "SYSTEM"]),
  runId: Type.Optional(uuid),
  public: Type.Optional(Type.Boolean()),
  data,
});
export const approval = object({
  id: uuid,
  action: choice(["SCHEDULE", "CUSTOMER_UPDATE", "CLOSE"]),
  payload: data,
  payloadHash: Type.String(),
  status: choice(["PENDING", "APPROVED", "REJECTED", "EXECUTED", "SUPERSEDED"]),
  requestedBy: Type.String(),
  requestedAt: dateTime,
  agentRunId: Type.Optional(uuid),
  reviewerId: Type.Optional(Type.String()),
  decidedAt: Type.Optional(dateTime),
  reason: Type.Optional(Type.String()),
  caseId: Type.Optional(uuid),
});
export const order = object({
  id: uuid,
  status: choice(["DRAFT", "APPROVED", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  summary: Type.String(),
  certification: Type.String(),
  partNumbers: strings,
  tools: strings,
  instructions: Type.String(),
  technicianId: Type.String(),
  scheduledStart: dateTime,
  scheduledEnd: dateTime,
  approvedBy: Type.Optional(Type.String()),
  resolution: Type.Optional(
    object({
      findings: Type.String(),
      actions: Type.String(),
      usedParts: strings,
      report: Type.String(),
    }),
  ),
});
export const run = object({
  id: uuid,
  skillVersion: Type.String(),
  model: Type.String(),
  status: choice(["RUNNING", "SUCCEEDED", "FAILED", "STALE"]),
  startedAt: dateTime,
  completedAt: Type.Optional(dateTime),
  errorCode: Type.Optional(Type.String()),
  tools: Type.Array(
    object({
      name: Type.String(),
      status: choice(["RUNNING", "OK", "FAILED"]),
      durationMs: Type.Integer(),
      resultCount: Type.Integer(),
    }),
  ),
});
export const signals = Type.Array(object({ code: Type.String(), evidence: Type.String() }));
export const intake = object({
  deviceId: Type.String(),
  symptoms: strings,
  observedEvidence: strings,
  actionsAlreadyTaken: strings,
  operationalImpact: choice(impacts),
  backupAvailable: nullable(Type.Boolean()),
  safetySignals: signals,
  missingFields: strings,
});
export const assessment = object({
  nextQuestionField: Type.Optional(
    choice(["operationalImpact", "backupAvailable", "affectedTransducers"]),
  ),
  summary: Type.String(),
  hypotheses: Type.Array(
    object({
      label: Type.String(),
      confidence: choice(["LOW", "MEDIUM", "HIGH"]),
      evidenceFor: strings,
      evidenceAgainst: strings,
      sourceReferences: strings,
    }),
  ),
  nextBestQuestion: nullable(Type.String()),
  proposedAction: Type.String(),
  requiredCertification: Type.String(),
  possiblePartNumbers: strings,
  requiresHumanReview: Type.Boolean(),
  aiSummary: Type.Optional(
    object({
      source: choice(["GEMINI", "RULES"]),
      summary: Type.String(),
      symptoms: strings,
      facts: strings,
      fallbackReason: Type.Optional(
        choice(["NOT_CONFIGURED", "HTTP_ERROR", "INVALID_OUTPUT", "UNAVAILABLE", "SAFETY_BYPASS"]),
      ),
    }),
  ),
});
export const detail = object({
  ...portalFields,
  contract: nullable(
    object({
      type: Type.String(),
      start: Type.String(),
      end: Type.String(),
      warrantyEndsAt: Type.String(),
      slaHours: object({
        P1: Type.Number(),
        P2: Type.Number(),
        P3: Type.Number(),
        P4: Type.Number(),
      }),
    }),
  ),
  warrantyActive: nullable(Type.Boolean()),
  history: strings,
  sources: Type.Array(
    object({
      id: Type.String(),
      title: Type.String(),
      version: Type.String(),
      section: Type.String(),
      text: Type.String(),
    }),
  ),
  intake: nullable(intake),
  assessment: nullable(assessment),
  order: nullable(order),
  timeline: Type.Array(timeline),
  safetySignals: signals,
  crmCaseId: Type.Optional(nullable(Type.String())),
  approvals: Type.Optional(Type.Array(approval)),
  runs: Type.Optional(Type.Array(run)),
  safetyCleared: Type.Optional(Type.Boolean()),
});
export const orderResult = object({ caseId: uuid, status, order });
export const limits = {
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 25 })),
  offset: Type.Optional(Type.Integer({ minimum: 0, maximum: 100000, default: 0 })),
};
export const listItem = object({
  id: uuid,
  ref: Type.String(),
  status,
  priority: nullable(priority),
  device,
  orderId: nullable(uuid),
  updatedAt: dateTime,
});
export const page = <T extends TSchema>(item: T) =>
  object({ items: Type.Array(item), limit: Type.Integer(), offset: Type.Integer() });
export const state = object({ id: uuid, status });
export const reason = object({ reason: text(1000) });
