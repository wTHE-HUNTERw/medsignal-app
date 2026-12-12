import { randomUUID } from "node:crypto";
import { Agent, deviceView } from "./agent.server";
import { Attachments } from "./attachments.server";
import type { Config } from "./config.server";
import { hash, safeEqual, sign } from "./crypto.server";
import { demoEquipment, demoHospital } from "./demo-equipment";
import {
  AppError,
  calculatePriority,
  canonical,
  cleanText,
  ensure,
  escalate,
  event,
  findCaseDevice,
  hold,
  invalidateApprovals,
  now,
  resolveDeviceModel,
  safetySignals,
  terminal,
  transition,
  validateServiceReport,
  type Actor,
  type Approval,
  type ApprovalAction,
  type Device,
  type Priority,
  type Role,
  type ServiceCase,
  type WorkOrder,
  type QuestionField,
} from "./domain";
import { Store } from "./store.server";
import { safetyFollowUp } from "./gemini.server";
import {
  mayNeedResearch,
  researchEquipment,
  researchQuestion,
  type WebResearch,
} from "./research.server";
import {
  approvedEquipmentGuidance,
  equipmentInquiry,
  type EquipmentInquiry,
} from "./equipment-help.server";
import { agentActivity } from "./activity";
import { resolutionActions, unresolvedFeedback } from "../resolution-actions";

export type Access = { actor?: Actor; caseToken?: string };
type Command = { key?: string; name: string; body?: unknown };
type Change<T> = (
  item: ServiceCase,
  actor: Actor,
  slotFree: (order: WorkOrder) => Promise<boolean>,
) => T | Promise<T>;
type ApprovalDecision = "APPROVED" | "REJECTED";
type Report = { description?: string; deferAnalysis?: boolean };
function safetyReply(item: ServiceCase, followUp = false) {
  const codes = new Set(item.safetySignals?.map((signal) => signal.code));
  const danger = codes.has("EXPLOSION")
    ? "una posible explosión"
    : codes.has("SMOKE_OR_FIRE")
      ? "posible humo o fuego"
      : codes.has("ELECTRICAL_SHOCK")
        ? "un posible riesgo eléctrico"
        : codes.has("PERSON_AT_RISK") || codes.has("DEATH_OR_SERIOUS_DETERIORATION")
          ? "posible peligro para las personas"
          : null;
  const notice = followUp
    ? "Registré tu mensaje. El caso sigue en P1 para revisión de seguridad."
    : "Lamento lo ocurrido. El caso se escaló a seguridad con prioridad P1.";
  const advice = danger
    ? "Hay indicios de " +
      danger +
      ". Aléjense del área si es seguro y no manipulen el equipo. Activen el protocolo de emergencia del hospital y llamen desde un lugar seguro al 911 en México o al número local de emergencias. No esperen al chat."
    : "No manipulen el equipo. Avisen al responsable de seguridad del hospital. Si hay peligro inmediato, activen el protocolo de emergencia y llamen al número local de emergencias desde un lugar seguro.";
  agentReply(item, notice + " " + advice);
}

function agentReply(item: ServiceCase, content: string) {
  const last = item.messages.at(-1);
  if (last?.author === "AGENT" && last.content === content) return;
  item.messages.push({ id: randomUUID(), at: now(), author: "AGENT", content });
}

const agentStates = ["INTAKE", "NEEDS_INFORMATION", "TRIAGED", "NEEDS_REVIEW"];
const coordinators: Role[] = ["COORDINATOR"];
const operations: Role[] = ["COORDINATOR", "SAFETY"];
const internal: Role[] = [...operations, "ADMIN", "TECHNICIAN"];

function publicTimeline(item: ServiceCase, after = 0) {
  return item.timeline
    .filter((entry) => entry.public && entry.seq > after)
    .map(({ seq, at, type, status, actorType, data }) => ({
      seq,
      at,
      type,
      status,
      actorType,
      data,
    }));
}

export class Service {
  private jobs = new Map<string, Promise<unknown>>();
  private readonly deadlineAt = Date.now() + 22000;
  constructor(
    readonly config: Config,
    readonly store: Store,
    readonly agent: Agent,
    readonly attachments: Attachments,
  ) {}

  requireActor(access: Access, allowed: Role[]) {
    ensure(access.actor, 401, "AUTH_REQUIRED", "Se requiere autenticación.");
    ensure(
      allowed.includes(access.actor.role),
      403,
      "FORBIDDEN",
      "Este rol no puede realizar la acción.",
    );
    return access.actor;
  }

  private trackingToken(item: ServiceCase) {
    return sign(`case:${item.id}`, this.config.signingSecret);
  }

  private checkAccess(item: ServiceCase, access: Access, allowed?: Role[]): Actor {
    if (access.actor) {
      const actor = access.actor;
      ensure(
        actor.orgId === item.orgId &&
          (actor.role !== "HOSPITAL" || actor.hospitalId === item.hospitalId) &&
          (actor.role !== "TECHNICIAN" ||
            (item.order?.technicianId === actor.technicianId && this.published(item.order))),
        404,
        "CASE_NOT_FOUND",
        "No se encontró el caso.",
      );
      ensure(
        !allowed || allowed.includes(actor.role),
        403,
        "FORBIDDEN",
        "Este rol no puede realizar la acción.",
      );
      return actor;
    }
    ensure(access.caseToken, 401, "AUTH_REQUIRED", "Se requiere autenticación o token del caso.");
    ensure(
      safeEqual(access.caseToken, this.trackingToken(item)),
      404,
      "CASE_NOT_FOUND",
      "No se encontró el caso.",
    );
    ensure(
      !allowed || allowed.includes("HOSPITAL"),
      403,
      "FORBIDDEN",
      "Este token no permite la acción.",
    );
    return {
      id: item.requesterId,
      role: "HOSPITAL",
      orgId: item.orgId,
      hospitalId: item.hospitalId,
    };
  }

  private published(order?: WorkOrder) {
    return order && ["SCHEDULED", "IN_PROGRESS", "COMPLETED"].includes(order.status);
  }

  private device(item: ServiceCase): Device {
    const device = findCaseDevice(this.config.catalog, item);
    ensure(device, 409, "DEVICE_NOT_FOUND", "El equipo asociado no está disponible.");
    return device;
  }

  listedDevice(item: ServiceCase) {
    const device = findCaseDevice(this.config.catalog, item);
    return device
      ? deviceView(device)
      : {
          id: item.deviceId,
          hospitalName: "Hospital del caso (equipo no disponible)",
          manufacturer: "No disponible",
          model: "Equipo retirado del catálogo",
          serialNumber: "No disponible",
          location: "No disponible",
          timezone: "America/Mexico_City",
        };
  }

  private expireUploads(item: ServiceCase) {
    const before = item.attachments.length;
    item.attachments = item.attachments.filter(
      (entry) =>
        entry.state === "READY" ||
        (entry.expiresAt
          ? Date.parse(entry.expiresAt) > Date.now()
          : Date.parse(item.createdAt) + 300000 > Date.now()),
    );
    if (before !== item.attachments.length)
      event(item, "UPLOAD_RESERVATIONS_EXPIRED", "SYSTEM", {
        count: before - item.attachments.length,
      });
  }

  lookup(qrToken: string) {
    const digest = hash(qrToken);
    const matches = this.config.catalog.devices.filter((candidate) => candidate.qrHash === digest);
    const device = matches.length === 1 ? matches[0] : undefined;
    ensure(
      device,
      404,
      "QR_NOT_FOUND",
      "Escanea el código QR del equipo exacto para identificarlo.",
    );
    ensure(
      !device.qrExpiresAt || Date.parse(device.qrExpiresAt) > Date.now(),
      410,
      "QR_EXPIRED",
      "El código QR expiró.",
    );
    return device;
  }

  lookupSerial(serial: string, access: Access) {
    const actor =
      access.actor || !this.config.demo ? this.requireActor(access, ["HOSPITAL"]) : undefined;
    const normalized = serial.trim().toUpperCase();
    const matches = this.config.catalog.devices.filter(
      (device) =>
        device.serialNumber.toUpperCase() === normalized &&
        (actor
          ? device.orgId === actor.orgId && device.hospitalId === actor.hospitalId
          : device.orgId === demoHospital.orgId &&
            device.hospitalId === demoHospital.hospitalId &&
            demoEquipment.some(
              (example) => example.id === device.id && example.serialNumber === normalized,
            )),
    );
    ensure(
      matches.length === 1,
      404,
      "SERIAL_NOT_FOUND",
      "No se encontró un equipo con esa serie para este hospital.",
    );
    return matches[0]!;
  }

  async read(id: string, access: Access, allowed?: Role[]) {
    ensure(
      access.actor || access.caseToken,
      401,
      "AUTH_REQUIRED",
      "Se requiere autenticación o token del caso.",
    );
    const item = await this.store.get(id, access.actor?.orgId);
    const actor = this.checkAccess(item, access, allowed);
    return { item, actor };
  }

  private command<T>(
    id: string,
    access: Access,
    allowed: Role[],
    command: Command,
    change: Change<T>,
  ) {
    ensure(
      access.actor || access.caseToken,
      401,
      "AUTH_REQUIRED",
      "Se requiere autenticación o token del caso.",
    );
    return this.store.mutate(id, access.actor?.orgId, async (item, slotFree) => {
      const actor = this.checkAccess(item, access, allowed);
      const scope = `${actor.id}:${command.name}`;
      const digest = hash(canonical(command.body));
      if (command.key) {
        const prior = item.commands.find(
          (entry) => entry.key === command.key && entry.scope === scope,
        );
        if (prior) {
          ensure(
            prior.hash === digest,
            409,
            "IDEMPOTENCY_CONFLICT",
            "La clave ya se usó con otros datos.",
          );
          return prior.response as T;
        }
      }
      const result = await change(item, actor, slotFree);
      if (command.key)
        item.commands.push({ scope, key: command.key, hash: digest, response: result });
      return result;
    });
  }

  create(qrToken: string, access: Access, body: Report, key?: string) {
    return this.createForDevice(this.lookup(qrToken), access, body, key);
  }

  createBySerial(serial: string, access: Access, body: Report, key?: string) {
    return this.createForDevice(this.lookupSerial(serial, access), access, body, key);
  }

  private async createForDevice(device: Device, access: Access, body: Report, key?: string) {
    ensure(
      body.description || body.deferAnalysis,
      400,
      "REPORT_REQUIRED",
      "Describe la falla o prepara un borrador para adjuntar una foto.",
    );
    if (access.actor) {
      ensure(
        access.actor.role === "HOSPITAL" &&
          access.actor.orgId === device.orgId &&
          access.actor.hospitalId === device.hospitalId,
        403,
        "FORBIDDEN",
        "El equipo no pertenece al hospital de la sesión.",
      );
    }
    const report = body.description ? prepareReport(body.description) : undefined;
    const identity = access.actor?.id ?? "qr";
    const id = key
      ? deterministicId(sign(`${device.id}:${identity}:${key}`, this.config.signingSecret))
      : randomUUID();
    const actor: Actor = access.actor ?? {
      id: `portal_${id}`,
      role: "HOSPITAL",
      orgId: device.orgId,
      hospitalId: device.hospitalId,
    };
    const at = now();
    const item: ServiceCase = {
      id,
      orgId: device.orgId,
      hospitalId: device.hospitalId,
      deviceId: device.id,
      requesterId: actor.id,
      ref: `MS-${id.replaceAll("-", "").slice(0, 12).toUpperCase()}`,
      status: "DRAFT",
      priority: null,
      createdAt: at,
      updatedAt: at,
      safetyEscalated: false,
      safetyCleared: false,
      revision: 0,
      creationHash: hash(
        canonical(
          report?.withheld
            ? { ...body, description: report.content, signals: report.signals }
            : body,
        ),
      ),
      questionsAsked: 0,
      analysisPending: !body.deferAnalysis,
      crmCaseId: `mock_crm_${id}`,
      attachments: [],
      timeline: [],
      runs: [],
      approvals: [],
      notifications: [],
      commands: [],
      messages: report
        ? [{ id: randomUUID(), at, content: report.content, author: "HOSPITAL" }]
        : [],
    };
    event(item, "CASE_CREATED", actor, { ref: item.ref }, true);
    const signals = report?.signals ?? [];
    if (!body.deferAnalysis || signals.length) transition(item, "INTAKE", actor);
    if (signals.length) {
      escalate(item, actor, signals);
      safetyReply(item);
    }
    const stored = await this.store.create(item);
    if (stored.item.status === "INTAKE") this.enqueue(id, device.orgId);
    return {
      created: stored.created,
      caseToken: this.trackingToken(stored.item),
      ...this.portal(stored.item),
    };
  }

  portal(item: ServiceCase, includeInternalFiles = false) {
    const device = this.device(item);
    const schedule =
      this.published(item.order) && !hold(item)
        ? {
            start: item.order!.scheduledStart,
            end: item.order!.scheduledEnd,
          }
        : null;
    return {
      id: item.id,
      ref: item.ref,
      status: item.status,
      device: deviceView(device),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      priority: item.priority,
      question: item.question ?? null,
      safetyEscalated: item.safetyEscalated,
      schedule,
      agentActivity: agentActivity(item, resolveDeviceModel(device)),
      customerReceivedAt: item.customerReceivedAt ?? null,
      notifications: item.notifications.filter((entry) => entry.audience === "HOSPITAL"),
      attachments: item.attachments
        .filter(
          (attachment) =>
            attachment.state === "READY" &&
            (includeInternalFiles || attachment.hospitalVisible !== false),
        )
        .map(({ id, mimeType, size }) => ({ id, mimeType, size })),
      messages: item.messages.map(({ id, at, author, content, research }) => ({
        id,
        at,
        author,
        content,
        ...(research ? { research } : {}),
      })),
    };
  }

  detail(item: ServiceCase, actor: Actor) {
    if (actor.role === "HOSPITAL") return this.portal(item);
    const citations = new Set(
      item.assessment?.hypotheses.flatMap((hypothesis) => hypothesis.sourceReferences),
    );
    const sources = this.config.catalog.documents
      .filter((doc) => doc.orgId === item.orgId && citations.has(doc.id))
      .map(({ id, title, version, section, text }) => ({ id, title, version, section, text }));
    const contract = item.contract ?? null;
    const technician = actor.role === "TECHNICIAN";
    return {
      ...this.portal(item, true),
      notifications: item.notifications.filter(
        (entry) => !technician || entry.audience === "TECHNICIAN",
      ),
      contract,
      warrantyActive: contract ? contract.warrantyEndsAt >= now().slice(0, 10) : null,
      history: item.history ?? [],
      sources,
      intake: item.intake ?? null,
      assessment: item.assessment ?? null,
      order: item.order ?? null,
      timeline: technician ? publicTimeline(item) : item.timeline,
      safetySignals: item.safetySignals ?? [],
      ...(technician
        ? {}
        : {
            crmCaseId: item.crmCaseId ?? null,
            approvals: item.approvals,
            runs: item.runs,
            safetyCleared: item.safetyCleared,
          }),
    };
  }

  async list(access: Access, limit: number, offset: number, status?: string) {
    const actor = this.requireActor(access, internal);
    const entries = await this.store.list(
      actor.orgId,
      limit,
      offset,
      actor.technicianId,
      undefined,
      status,
    );
    return {
      items: entries
        .filter((item) => actor.role !== "TECHNICIAN" || this.published(item.order))
        .map((item) => ({
          id: item.id,
          ref: item.ref,
          status: item.status,
          priority: item.priority,
          device: this.listedDevice(item),
          orderId: item.order?.id ?? null,
          updatedAt: item.updatedAt,
        })),
      limit,
      offset,
    };
  }

  async events(id: string, access: Access, after: number) {
    const { item, actor } = await this.read(id, access);
    const events = operations.includes(actor.role)
      ? item.timeline.filter((entry) => entry.seq > after)
      : publicTimeline(item, after);
    return { status: item.status, terminal: terminal(item), events };
  }

  async message(id: string, access: Access, content: string, key?: string) {
    const report = prepareReport(content);
    const result = await this.command(
      id,
      access,
      ["HOSPITAL"],
      { name: "message", body: report.withheld ? report : content, key },
      (item, actor) => {
        ensure(!terminal(item), 409, "CASE_TERMINAL", "El caso ya terminó.");
        const wasHeld = hold(item);
        const knownSignals = new Set(item.safetySignals?.map((s) => s.code));
        item.messages.push({
          id: randomUUID(),
          at: now(),
          content: report.content,
          author: "HOSPITAL",
        });
        item.revision++;
        event(item, "REPORT_UPDATED", actor, {}, true);
        // Revisit older reports missed by previous rules, without reopening cleared incidents.
        const signals =
          report.signals.length || hold(item) || item.safetyCleared
            ? report.signals
            : safetySignals(
                item.messages.filter((m) => m.author === "HOSPITAL").map((m) => m.content),
              );
        const newHazard = signals.some((s) => !knownSignals.has(s.code));
        if (signals.length || wasHeld) {
          item.customerSatisfiedAt = undefined;
          invalidateApprovals(item, ["CLOSE"]);
        }
        if (
          !signals.length &&
          !wasHeld &&
          !report.withheld &&
          this.resolutionFeedback(item, actor, content)
        ) {
          return {
            id: item.id,
            status: item.status,
            orgId: item.orgId,
            revision: item.revision,
            followUp: false,
            equipmentHelp: undefined,
            research: false,
          };
        }
        const equipmentHelp =
          !signals.length && !report.withheld && !wasHeld
            ? equipmentInquiry(item.messages)
            : undefined;
        if (newHazard || (!wasHeld && !equipmentHelp?.followUpOnly)) {
          this.onNewEvidence(item, actor, signals);
        }
        if (
          !equipmentHelp &&
          !signals.length &&
          !hold(item) &&
          !item.analysisPending &&
          item.status !== "DRAFT"
        ) {
          agentReply(
            item,
            "Añadí tu mensaje al caso para que el equipo de servicio lo tenga en cuenta.",
          );
        }
        return {
          id: item.id,
          status: item.status,
          orgId: item.orgId,
          revision: item.revision,
          followUp: wasHeld && !newHazard,
          equipmentHelp,
          research:
            !equipmentHelp && !newHazard && !report.withheld && mayNeedResearch(report.content),
        };
      },
    );
    if (result.status === "INTAKE") this.enqueue(id, result.orgId);
    if (result.equipmentHelp) {
      await this.drain();
      await this.appendEquipmentHelp(id, result.orgId, result.revision, result.equipmentHelp);
    }
    let researched = false;
    if (result.research) {
      // Finish ordinary triage before adding explanatory research; no operational
      // decision ever depends on a web result.
      await this.drain();
      const current = await this.store.get(id, result.orgId);
      if (result.followUp || !hold(current))
        researched = await this.appendResearch(id, result.orgId, result.revision, report.content);
    }
    if (result.followUp && !researched) {
      const snapshot = await this.store.get(id, result.orgId);
      const completed = () =>
        snapshot.timeline.some(
          (e) => e.type === "SAFETY_CONVERSATION" && e.data?.["revision"] === result.revision,
        );
      if (snapshot.revision === result.revision && hold(snapshot) && !completed()) {
        // Network work stays outside optimistic transaction retries. Stale replies never overwrite new evidence.
        const reply = await safetyFollowUp(snapshot.messages);
        await this.store.mutate(id, result.orgId, (item) => {
          if (
            item.revision !== result.revision ||
            !hold(item) ||
            item.timeline.some(
              (e) => e.type === "SAFETY_CONVERSATION" && e.data?.["revision"] === result.revision,
            )
          )
            return;
          agentReply(item, reply.content);
          event(
            item,
            "SAFETY_CONVERSATION",
            "SYSTEM",
            { revision: result.revision, source: reply.source },
            true,
          );
        });
      }
    }
    return { id, status: result.status };
  }

  private async appendResearch(id: string, orgId: string, revision: number, question: string) {
    const snapshot = await this.store.get(id, orgId);
    const done = (item: ServiceCase) =>
      item.timeline.some((e) => e.type === "WEB_RESEARCH" && e.data["revision"] === revision);
    if (done(snapshot)) return true;
    if (snapshot.revision !== revision || terminal(snapshot)) return false;
    const device = findCaseDevice(this.config.catalog, snapshot);
    if (!device || !resolveDeviceModel(device)) return false;
    const attempts = this.webAttempts(snapshot);
    const answer = await researchQuestion(question, fetch, attempts < 3, this.deadlineAt);
    if (!answer) return false;
    await this.store.mutate(id, orgId, (item) => {
      if (item.revision !== revision || terminal(item) || done(item)) return;
      item.messages.push({
        id: randomUUID(),
        at: now(),
        author: "AGENT",
        content: answer.content,
        ...(answer.research ? { research: answer.research } : {}),
      });
      event(item, "WEB_RESEARCH", "SYSTEM", { revision, outcome: answer.outcome }, true);
    });
    return true;
  }

  private webAttempts(item: ServiceCase) {
    return item.timeline.reduce((count, entry) => {
      if (entry.type === "WEB_RESEARCH") return count + 1;
      const attempts = entry.data["webRequests"];
      return entry.type === "EQUIPMENT_GUIDANCE" && typeof attempts === "number"
        ? count + attempts
        : count;
    }, 0);
  }

  private resolutionFeedback(item: ServiceCase, actor: Actor, content: string) {
    if (
      unresolvedFeedback(content) &&
      !Object.values(resolutionActions).some((action) => action === content) &&
      item.timeline.some((entry) => entry.type === "EQUIPMENT_GUIDANCE")
    ) {
      content = resolutionActions.continue;
    }
    if (!Object.values(resolutionActions).some((action) => action === content)) {
      // Additional evidence after a proposed resolution revokes prior consent.
      if (item.customerSatisfiedAt) {
        item.customerSatisfiedAt = undefined;
        invalidateApprovals(item, ["CLOSE"]);
      }
      return false;
    }
    if (content === resolutionActions.satisfied) {
      const completed = item.order?.status === "COMPLETED";
      const guidance = item.timeline.findLast((entry) => entry.type === "EQUIPMENT_GUIDANCE");
      ensure(
        completed ||
          (guidance &&
            guidance.data["source"] !== "UNAVAILABLE" &&
            (item.status === "NEEDS_REVIEW" ||
              (item.status === "RESOLUTION_REVIEW" && item.remoteResolution)) &&
            !item.intake?.missingFields.length &&
            (!item.order || item.order.status === "DRAFT")),
        409,
        "RESOLUTION_NOT_READY",
        "Primero necesitamos una orientación verificada o el reporte del técnico; no basta con que la respuesta haya quedado clara.",
      );
      item.customerSatisfiedAt = now();
      if (!completed) {
        item.remoteResolution = { report: this.maintenanceReport(item), confirmedAt: now() };
        item.order = undefined;
        invalidateApprovals(item, ["SCHEDULE", "CLOSE"]);
        if (item.status !== "RESOLUTION_REVIEW") transition(item, "RESOLUTION_REVIEW", actor);
      } else invalidateApprovals(item, ["CLOSE"]);
      this.addApproval(item, "CLOSE", actor, this.closePayload(item));
      event(item, "CUSTOMER_SATISFIED", actor, {}, true);
      agentReply(
        item,
        "Registré que la falla quedó resuelta y tu conformidad. El reporte está listo para la validación de cierre por coordinación; esto no autoriza por sí solo el uso clínico del equipo.",
      );
      return true;
    }
    item.customerSatisfiedAt = undefined;
    item.remoteResolution = undefined;
    invalidateApprovals(item, ["CLOSE"]);
    event(item, "REMOTE_SOLUTION_UNSUCCESSFUL", actor, {}, true);
    if (["RESOLUTION_REVIEW", "RESOLVED"].includes(item.status)) {
      transition(item, "NEEDS_REVIEW", actor);
      if (item.order) item.order.status = "DRAFT";
    }
    if (content === resolutionActions.continue && this.webAttempts(item) < 3) {
      // Reuse the latest symptom and the existing grounded-research pipeline.
      const inquiry = equipmentInquiry(item.messages);
      if (inquiry) {
        // The caller appends verified research outside the transaction.
        return false;
      }
    }
    if (item.order && ["SCHEDULED", "IN_PROGRESS"].includes(item.order.status)) {
      this.notify(
        item,
        "TECHNICIAN",
        `El hospital reporta que la falla persiste en ${item.ref}. Revisar la actualización del caso antes de la visita.`,
        actor,
      );
      agentReply(
        item,
        "El caso sigue abierto. Registré que la solución remota no funcionó y conservé la visita de mantenimiento ya programada; el equipo encontrará la actualización en el reporte.",
      );
      return true;
    }
    // Re-run intake and nearest-slot selection; it creates a real approval for
    // coordination, never an invented external contact or an unapproved booking.
    const report = this.maintenanceReport(item);
    this.onNewEvidence(item, actor, []);
    event(item, "MAINTENANCE_REQUESTED", actor, { report }, true);
    agentReply(
      item,
      "Solicité la revisión de mantenimiento en el sistema. Prepararé el reporte y buscaré la ventana disponible más próxima. La cita requiere aprobación de coordinación; todavía no está confirmada.",
    );
    return true;
  }

  private maintenanceReport(item: ServiceCase) {
    return [
      `Caso: ${item.ref}`,
      `Equipo: ${this.device(item).model} · Serie: ${this.device(item).serialNumber}`,
      `Prioridad: ${item.priority ?? "por determinar"}`,
      `Resumen: ${item.assessment?.summary ?? "Pendiente de completar"}`,
      ...(item.order?.resolution ? [`Reporte técnico: ${item.order.resolution.report}`] : []),
      "Reportes, orientación y resultado:",
      ...item.messages.flatMap((message) => [
        `${message.author}: ${message.content}`,
        ...(message.research?.sources.map((source) => `Fuente: ${source.title} ${source.url}`) ??
          []),
      ]),
    ]
      .join("\n")
      .slice(0, 24000);
  }

  private async appendEquipmentHelp(
    id: string,
    orgId: string,
    revision: number,
    inquiry: EquipmentInquiry,
  ) {
    const done = (item: ServiceCase) =>
      item.timeline.some((e) => e.type === "EQUIPMENT_GUIDANCE" && e.data["revision"] === revision);
    const canAnswer = (item: ServiceCase) =>
      item.revision === revision &&
      !item.analysisPending &&
      item.status !== "DRAFT" &&
      !terminal(item) &&
      !hold(item) &&
      !done(item);
    const snapshot = await this.store.get(id, orgId);
    if (!canAnswer(snapshot)) return;
    const device = findCaseDevice(this.config.catalog, snapshot);
    const model = device && resolveDeviceModel(device);
    if (!device || !model) return;

    const { issue, compareSources } = inquiry;
    const guidance = approvedEquipmentGuidance(this.config.catalog, device, model, issue);
    const remaining = 3 - this.webAttempts(snapshot);
    const canSearch =
      Boolean(process.env["GEMINI_API_KEY"]) &&
      process.env["MEDSIGNAL_WEB_SEARCH_ENABLED"] !== "false" &&
      remaining > 0;
    let content =
      guidance?.content ??
      "Para el " +
        model.model +
        " no encontré una referencia verificada para ese síntoma. " +
        "Comparte el texto o código que ya viste para que ingeniería biomédica pueda revisar el caso.";
    let research: WebResearch | undefined;
    let webRequests = 0;
    if ((!guidance || compareSources) && canSearch) {
      let answer = await researchEquipment(
        model,
        issue,
        device.documentationHost,
        fetch,
        this.deadlineAt,
      );
      webRequests++;
      if (answer.outcome !== "GROUNDED" && device.documentationHost && remaining > 1) {
        answer = await researchEquipment(model, issue, undefined, fetch, this.deadlineAt);
        webRequests++;
      }
      if (answer.outcome === "GROUNDED") {
        content = guidance ? guidance.content + "\n\n" + answer.content : answer.content;
        research = answer.research;
      }
    }
    if (guidance && compareSources && !research) {
      content += "\n\nNo pude confirmar opciones adicionales en una fuente web oficial.";
    }

    await this.store.mutate(id, orgId, (item) => {
      if (!canAnswer(item)) return;
      item.messages.push({
        id: randomUUID(),
        at: now(),
        author: "AGENT",
        content:
          content +
          "\n\n¿La falla quedó resuelta y estás satisfecho, necesitas otra alternativa o prefieres solicitar mantenimiento? Que una explicación sea clara no significa que el equipo esté reparado. El caso seguirá abierto hasta validar el resultado.",
        ...(research ? { research } : {}),
      });
      event(
        item,
        "EQUIPMENT_GUIDANCE",
        "SYSTEM",
        {
          revision,
          source: research
            ? guidance
              ? "MANUAL_AND_WEB"
              : "WEB"
            : guidance
              ? "MANUAL"
              : "UNAVAILABLE",
          webRequests,
        },
        true,
      );
      if ((!guidance || compareSources) && !research) {
        event(
          item,
          "MAINTENANCE_REQUESTED",
          "SYSTEM",
          { report: this.maintenanceReport(item) },
          true,
        );
        agentReply(
          item,
          "No encontré una solución remota verificada. El reporte queda disponible para coordinación y mantenimiento. Conservé la propuesta de visita si existe; requiere aprobación antes de confirmar la cita. No realicen reparaciones no autorizadas.",
        );
      }
    });
  }

  private onNewEvidence(
    item: ServiceCase,
    actor: Actor,
    signals: ReturnType<typeof safetySignals>,
  ) {
    if (signals.length) {
      if (item.status === "DRAFT") transition(item, "INTAKE", actor);
      escalate(item, actor, signals);
      safetyReply(item);
      return;
    }
    if (hold(item) || item.status === "DRAFT") return;
    if (agentStates.includes(item.status) || item.status === "APPROVED") {
      if (item.order) item.order = undefined;
      invalidateApprovals(item, ["SCHEDULE", "CUSTOMER_UPDATE"]);
      item.question = undefined;
      item.analysisPending = true;
      transition(item, "INTAKE", actor);
    }
  }

  async submit(id: string, access: Access, key?: string) {
    const result = await this.command(
      id,
      access,
      ["HOSPITAL"],
      { name: "submit", key },
      (item, actor) => {
        ensure(
          item.status === "DRAFT",
          409,
          "INVALID_TRANSITION",
          "Solo se puede enviar un borrador.",
        );
        this.expireUploads(item);
        ensure(
          item.attachments.every((attachment) => attachment.state === "READY"),
          409,
          "UPLOAD_INCOMPLETE",
          "Todavía hay archivos pendientes de carga.",
        );
        ensure(
          item.messages.length || item.attachments.length,
          400,
          "REPORT_REQUIRED",
          "Incluye una descripción o una foto.",
        );
        item.analysisPending = true;
        transition(item, "INTAKE", actor);
        return { id, orgId: item.orgId, status: item.status };
      },
    );
    this.enqueue(id, result.orgId);
    return { id, status: result.status };
  }

  enqueue(id: string, orgId: string): void {
    if (this.jobs.has(id) || this.jobs.size >= 8) return;
    const job = this.run(id, orgId)
      .catch(async () => {
        console.error("[agent] execution or persistence failed");
        await this.store
          .mutate(id, orgId, (current) => {
            const run = current.runs.at(-1);
            if (run?.status !== "RUNNING") return;
            run.status = "FAILED";
            run.completedAt = now();
            run.errorCode = "AGENT_PERSISTENCE_ERROR";
            current.analysisPending = false;
            event(current, "AGENT_FAILED", { runId: run.id }, {}, true);
          })
          .catch(() => {
            console.error("[agent] unable to persist failure; storage recovery required");
          });
      })
      .finally(async () => {
        this.jobs.delete(id);
        const current = await this.store.get(id, orgId).catch(() => undefined);
        const latest = current?.runs.at(-1);
        if (current?.status === "INTAKE" && latest?.status === "STALE") this.enqueue(id, orgId);
      });
    this.jobs.set(id, job);
  }

  async recoverPending() {
    if (this.jobs.size >= 8) return;
    const pending = await this.store.pendingRuns(8);
    for (const entry of pending) this.enqueue(entry.id, entry.organization_id);
  }

  async drain() {
    while (this.jobs.size) await Promise.allSettled([...this.jobs.values()]);
  }

  async retry(id: string, access: Access) {
    const orgId = await this.command(id, access, coordinators, { name: "run-agent" }, (item) => {
      ensure(
        agentStates.includes(item.status) && !hold(item),
        409,
        "RUN_BLOCKED",
        "El estado actual no permite ejecutar el agente.",
      );
      ensure(
        !item.order,
        409,
        "ORDER_ALREADY_DRAFTED",
        "Ya hay una orden preparada para este caso.",
      );
      item.analysisPending = true;
      return item.orgId;
    });
    this.enqueue(id, orgId);
    return { id, status: "QUEUED" };
  }

  private async run(id: string, orgId: string) {
    const snapshot = await this.store.mutate(id, orgId, (item) => {
      if (!agentStates.includes(item.status) || hold(item) || item.order) return undefined;
      const previous = item.runs.at(-1);
      if (previous?.status === "RUNNING") {
        if (Date.now() - Date.parse(previous.startedAt) < 90_000) return undefined;
        previous.status = "STALE";
        previous.completedAt = now();
        event(item, "AGENT_STALE", { runId: previous.id });
      }
      const run = {
        id: randomUUID(),
        skillVersion: this.agent.skill.version,
        model: this.agent.model,
        status: "RUNNING" as const,
        startedAt: now(),
        tools: [],
      };
      item.analysisPending = true;
      item.runs.push(run);
      event(item, "AGENT_STARTED", { runId: run.id }, {}, true);
      return { item, runId: run.id, revision: item.revision };
    });
    if (!snapshot) return;
    const { item, runId } = snapshot;
    const traces: ServiceCase["runs"][number]["tools"] = [];
    try {
      // Existing Gemini integration is text-only. Photos remain evidence for
      // authorized staff and are never silently sent to another provider.
      const output = await this.agent.run(
        item,
        this.config,
        traces,
        async () => {
          const active = await this.store.mutate(id, orgId, (current) => {
            const run = current.runs.find((r) => r.id === runId);
            if (
              run?.status !== "RUNNING" ||
              current.revision !== snapshot.revision ||
              hold(current) ||
              !agentStates.includes(current.status)
            )
              return false;
            run.tools = traces.map((trace) => ({ ...trace }));
            current.updatedAt = now();
            return true;
          });
          ensure(active, 409, "AGENT_STALE", "El caso cambió durante la ejecución.");
        },
        this.deadlineAt,
      );
      const applied = await this.store.mutate(id, orgId, (current, slotFree) =>
        this.applyRun(current, snapshot, output, traces, slotFree),
      );
      if (applied) {
        const inquiry = equipmentInquiry(item.messages);
        if (inquiry) await this.appendEquipmentHelp(id, orgId, snapshot.revision, inquiry);
      }
    } catch (error) {
      await this.store.mutate(id, orgId, (current) => {
        const run = current.runs.find((candidate) => candidate.id === runId);
        if (run?.status !== "RUNNING") return;
        run.status = current.revision === snapshot.revision && !hold(current) ? "FAILED" : "STALE";
        if (run.status === "FAILED") {
          current.analysisPending = false;
          if (!hold(current) && current.messages.at(-1)?.author === "HOSPITAL") {
            agentReply(
              current,
              "Tu mensaje quedó registrado. No pude completar el análisis automático. Contacta a coordinación para el seguimiento.",
            );
          }
        }
        run.completedAt = now();
        run.errorCode = error instanceof AppError ? error.code : "AGENT_ERROR";
        run.tools = traces;
        event(current, `AGENT_${run.status}`, { runId }, {}, true);
      });
    }
  }

  private async applyRun(
    current: ServiceCase,
    snapshot: { item: ServiceCase; runId: string; revision: number },
    output: Awaited<ReturnType<Agent["run"]>>,
    traces: ServiceCase["runs"][number]["tools"],
    slotFree: (order: WorkOrder) => Promise<boolean>,
  ) {
    const { runId } = snapshot;
    const run = current.runs.find((candidate) => candidate.id === runId);
    if (run?.status !== "RUNNING") return;
    run.completedAt = now();
    // Keep committed write traces separate from read traces. If the transaction
    // fails/retries, a draft that was not saved must not appear as completed.
    run.tools = traces.map((trace) => ({ ...trace }));
    if (
      current.revision !== snapshot.revision ||
      !agentStates.includes(current.status) ||
      hold(current) ||
      current.order
    ) {
      run.status = "STALE";
      event(current, "AGENT_STALE", { runId }, {}, true);
      return;
    }
    run.status = "SUCCEEDED";
    current.analysisPending = false;
    current.intake = output.intake;
    current.assessment = output.assessment;
    run.model = output.assessment.aiSummary?.source === "GEMINI" ? this.agent.model : "rules";
    current.contract = output.contract;
    current.history = output.history;
    current.priority =
      current.priorityOverride ??
      (current.safetyEscalated ? "P1" : calculatePriority(output.intake));
    if (output.intake.safetySignals.length) {
      escalate(current, { runId }, output.intake.safetySignals);
      safetyReply(current);
    } else {
      const question = output.assessment.nextBestQuestion;
      const field = output.assessment.nextQuestionField;
      const alreadyAsked = current.messages.some(
        (entry) =>
          entry.author === "AGENT" &&
          (entry.content === question || Boolean(field && entry.questionField === field)),
      );
      if (
        question &&
        !alreadyAsked &&
        current.questionsAsked < 6 &&
        ["INTAKE", "NEEDS_INFORMATION"].includes(current.status)
      ) {
        this.ask(current, { runId }, question, field);
      } else if (output.intake.missingFields.length) {
        // No order while required information remains unresolved. Repeated or
        // exhausted questions go to a coordinator instead of pretending intake
        // is complete or trapping the hospital in an endless questionnaire.
        if (["INTAKE", "NEEDS_INFORMATION"].includes(current.status))
          transition(current, "TRIAGED", { runId });
        if (current.status === "TRIAGED") transition(current, "NEEDS_REVIEW", { runId });
        current.question = undefined;
        const message = output.intake.missingFields.includes("deviceModel")
          ? "Registré el reporte. Coordinación verificará el fabricante y el modelo antes de consultar los manuales del equipo."
          : "Registré la información disponible. Aún faltan datos para preparar una orden completa; coordinación revisará el caso sin repetir las mismas preguntas.";
        agentReply(current, message);
        event(
          current,
          "INTAKE_REVIEW_REQUIRED",
          { runId },
          { missingFields: output.intake.missingFields },
        );
      } else {
        const wasWaiting = ["INTAKE", "NEEDS_INFORMATION"].includes(current.status);
        if (wasWaiting) transition(current, "TRIAGED", { runId });
        if (current.status === "TRIAGED") transition(current, "NEEDS_REVIEW", { runId });
        current.question = undefined;
        const impactDetail =
          output.intake.operationalImpact === "DEGRADED" ? "Registré una falla parcial. " : "";
        const confirmation =
          impactDetail +
          (current.priority
            ? `El caso queda en ${current.priority} para revisión de coordinación. `
            : "");
        const order = current.priority
          ? await this.proposeOrder(current, output.technicians, slotFree)
          : undefined;
        if (order) {
          this.setDraft(current, { runId }, order);
          agentReply(
            current,
            confirmation +
              `Preparé el reporte y un borrador con un técnico compatible. La ventana más próxima encontrada comienza el ${new Date(order.scheduledStart).toLocaleString("es-MX", { timeZone: this.device(current).timezone })}. Solicité aprobación a coordinación; todavía no hay una visita confirmada. El caso sigue abierto.`,
          );
        } else {
          agentReply(
            current,
            confirmation +
              "Completé la revisión, pero no encontré un técnico con una ventana disponible para el borrador. El caso queda pendiente de revisión de coordinación; no se programó ninguna visita.",
          );
          event(current, "NO_AVAILABLE_SERVICE_SLOT", { runId }, {}, true);
        }
        run.tools.push({
          name: "prepare_work_order",
          status: "OK",
          durationMs: 0,
          resultCount: Number(Boolean(order)),
        });
      }
    }
    event(current, "AGENT_SUCCEEDED", { runId }, {}, true);
    return true;
  }

  private async proposeOrder(
    item: ServiceCase,
    technicians: Config["catalog"]["technicians"],
    slotFree: (order: WorkOrder) => Promise<boolean>,
  ) {
    const hour = 3_600_000;
    const earliest = Date.now() + 5 * 60_000;
    const slots = technicians
      .flatMap((technician) =>
        technician.availability.flatMap((window) => {
          const start = Math.max(earliest, Date.parse(window.start));
          const end = Date.parse(window.end);
          return Array.from({ length: 168 }, (_, offset) => start + offset * hour)
            .filter((time) => time + hour <= end)
            .map((time) => ({ technicianId: technician.id, time }));
        }),
      )
      .sort((left, right) => left.time - right.time);
    for (const slot of slots.slice(0, 168)) {
      const order = this.buildOrder(
        item,
        slot.technicianId,
        new Date(slot.time).toISOString(),
        new Date(slot.time + hour).toISOString(),
      );
      if (await slotFree(order)) return order;
    }
    return undefined;
  }

  private ask(
    item: ServiceCase,
    actor: Actor | { runId: string },
    question: string,
    questionField?: QuestionField,
  ) {
    item.questionsAsked++;
    item.question = question;
    item.analysisPending = false;
    item.messages.push({
      id: randomUUID(),
      at: now(),
      author: "runId" in actor ? "AGENT" : "COORDINATOR",
      content: question,
      ...(questionField ? { questionField } : {}),
    });
    transition(item, "NEEDS_INFORMATION", actor);
    event(item, "QUESTION_ASKED", actor, { question }, true);
  }

  requestInformation(id: string, access: Access, question: string, key?: string) {
    return this.command(
      id,
      access,
      coordinators,
      { name: "request-information", body: question, key },
      (item, actor) => {
        ensure(
          agentStates.includes(item.status) && !hold(item),
          409,
          "INVALID_TRANSITION",
          "El caso no admite esta solicitud.",
        );
        if (["TRIAGED", "NEEDS_REVIEW"].includes(item.status)) transition(item, "INTAKE", actor);
        item.order = undefined;
        item.revision++;
        invalidateApprovals(item, ["SCHEDULE", "CUSTOMER_UPDATE"]);
        this.ask(item, actor, cleanText(question));
        return { id, status: item.status };
      },
    );
  }

  setPriority(id: string, access: Access, priority: Priority, reason: string, key?: string) {
    return this.command(
      id,
      access,
      operations,
      { name: "set-priority", body: { priority, reason }, key },
      (item, actor) => {
        ensure(!terminal(item), 409, "CASE_TERMINAL", "El caso ya terminó.");
        ensure(
          !hold(item) || priority === "P1",
          409,
          "SAFETY_REVIEW_REQUIRED",
          "El caso requiere revisión de seguridad.",
        );
        const previous = item.priority;
        if (priority === "P1" && !hold(item)) {
          if (item.status === "DRAFT") transition(item, "INTAKE", actor);
          escalate(item, actor, [{ code: "MANUAL_ESCALATION", evidence: cleanText(reason) }]);
        }
        item.priority = priority;
        item.priorityOverride = priority;
        item.revision++;
        event(item, "PRIORITY_CHANGED", actor, { previous, priority, reason: cleanText(reason) });
        return { id, priority };
      },
    );
  }

  reviewSafety(
    id: string,
    access: Access,
    disposition: "REVIEW" | "RESUME" | "CLOSE",
    reason: string,
    key?: string,
  ) {
    return this.command(
      id,
      access,
      ["SAFETY"],
      { name: "safety-review", body: { disposition, reason }, key },
      (item, actor) => {
        ensure(
          hold(item),
          409,
          "NO_SAFETY_HOLD",
          "El caso no tiene una revisión de seguridad pendiente.",
        );
        if (item.status === "SAFETY_ESCALATED")
          transition(item, "SAFETY_REVIEW", actor, cleanText(reason));
        let approval: Approval | undefined;
        if (disposition !== "REVIEW") {
          item.safetyCleared = true;
          item.revision++;
          if (disposition === "CLOSE" && item.order && item.order.status !== "COMPLETED")
            item.order.status = "CANCELLED";
          const next =
            disposition === "CLOSE"
              ? "RESOLVED"
              : item.order?.status === "COMPLETED"
                ? "RESOLUTION_REVIEW"
                : item.order?.status === "IN_PROGRESS"
                  ? "IN_PROGRESS"
                  : item.order?.status === "SCHEDULED"
                    ? "SCHEDULED"
                    : item.order
                      ? "NEEDS_REVIEW"
                      : "INTAKE";
          transition(item, next, actor, cleanText(reason));
          if (next === "INTAKE") item.analysisPending = true;
          if (disposition === "CLOSE")
            approval = this.addApproval(item, "CLOSE", actor, this.closePayload(item));
          event(item, "SAFETY_DECISION", actor, { disposition, reason: cleanText(reason) });
        }
        if (item.status === "NEEDS_REVIEW" && item.order)
          this.addApproval(item, "SCHEDULE", actor, orderPayload(item.order));
        return { id, status: item.status, orgId: item.orgId, approvalId: approval?.id ?? null };
      },
    ).then((result) => {
      if (result.status === "INTAKE") this.enqueue(id, result.orgId);
      return { id, status: result.status, approvalId: result.approvalId };
    });
  }

  private buildOrder(
    item: ServiceCase,
    technicianId: string,
    start: string,
    end: string,
  ): WorkOrder {
    const device = this.device(item);
    return {
      id: item.order?.id ?? randomUUID(),
      status: "DRAFT",
      summary: item.assessment?.summary ?? item.messages[0]?.content ?? "Solicitud de servicio",
      certification: device.certification,
      partNumbers: item.assessment?.possiblePartNumbers ?? [],
      tools: [],
      instructions:
        (item.assessment?.proposedAction ?? "Revisar el equipo y registrar hallazgos.") +
        "\n\n" +
        this.maintenanceReport(item),
      technicianId,
      scheduledStart: start,
      scheduledEnd: end,
    };
  }

  private setDraft(item: ServiceCase, actor: Actor | { runId: string }, order: WorkOrder) {
    invalidateApprovals(item, ["SCHEDULE"]);
    item.order = order;
    event(item, "ORDER_DRAFTED", actor, { orderId: order.id });
    return this.addApproval(item, "SCHEDULE", actor, orderPayload(order));
  }

  draft(
    id: string,
    access: Access,
    body: { technicianId: string; start: string; end: string },
    key?: string,
  ) {
    return this.command(
      id,
      access,
      coordinators,
      { name: "draft-order", body, key },
      async (item, actor, slotFree) => {
        ensure(
          ["NEEDS_REVIEW", "APPROVED"].includes(item.status) && !hold(item),
          409,
          "ORDER_BLOCKED",
          "El caso debe haber completado el triage y la revisión de seguridad.",
        );
        ensure(
          item.priority,
          409,
          "PRIORITY_REVIEW_REQUIRED",
          "Hace falta definir la prioridad antes de preparar la orden.",
        );
        const start = Date.parse(body.start);
        const end = Date.parse(body.end);
        ensure(
          Number.isFinite(start) && Number.isFinite(end) && start > Date.now() && end > start,
          400,
          "INVALID_WINDOW",
          "La ventana debe ser futura y su fin posterior al inicio.",
        );
        const order = this.buildOrder(
          item,
          body.technicianId,
          new Date(start).toISOString(),
          new Date(end).toISOString(),
        );
        this.validateTechnician(item, order);
        ensure(
          await slotFree(order),
          409,
          "SLOT_TAKEN",
          "El técnico ya tiene una orden en esa ventana.",
        );
        if (item.status === "APPROVED") transition(item, "NEEDS_REVIEW", actor);
        item.revision++;
        const approval = this.setDraft(item, actor, order);
        return { order, approval };
      },
    );
  }

  private validateTechnician(item: ServiceCase, order: WorkOrder) {
    const device = this.device(item);
    const available = this.config.catalog.technicians.some(
      (tech) =>
        tech.id === order.technicianId &&
        tech.orgId === item.orgId &&
        tech.region === device.region &&
        tech.certifications.includes(order.certification) &&
        tech.availability.some(
          (slot) =>
            Date.parse(slot.start) <= Date.parse(order.scheduledStart) &&
            Date.parse(slot.end) >= Date.parse(order.scheduledEnd),
        ),
    );
    ensure(
      available,
      409,
      "TECHNICIAN_UNAVAILABLE",
      "El técnico carece de certificación o disponibilidad para esta orden.",
    );
  }

  private addApproval(
    item: ServiceCase,
    action: ApprovalAction,
    actor: Actor | { runId: string },
    payload: Record<string, unknown>,
  ) {
    const approval: Approval = {
      id: randomUUID(),
      action,
      payload,
      payloadHash: hash(canonical(payload)),
      status: "PENDING",
      requestedAt: now(),
      requestedBy: "runId" in actor ? "agent" : actor.id,
      ...("runId" in actor ? { agentRunId: actor.runId } : {}),
    };
    item.approvals.push(approval);
    event(item, "APPROVAL_REQUESTED", actor, { action, approvalId: approval.id });
    return approval;
  }

  async decideApproval(
    approvalId: string,
    access: Access,
    decision: ApprovalDecision,
    reason: string,
    key?: string,
  ) {
    const actor = this.requireActor(access, operations);
    const id = await this.store.approvalCaseId(actor.orgId, approvalId);
    return this.command(
      id,
      access,
      operations,
      { name: `approval:${approvalId}`, body: { decision, reason }, key },
      (item, reviewer) => {
        const approval = item.approvals.find((candidate) => candidate.id === approvalId);
        ensure(approval, 404, "APPROVAL_NOT_FOUND", "No se encontró la aprobación.");
        return this.decide(item, approval, reviewer, decision, reason);
      },
    );
  }

  private decide(
    item: ServiceCase,
    approval: Approval,
    actor: Actor,
    decision: ApprovalDecision,
    reason: string,
  ) {
    this.authorizeApproval(item, approval.action, actor);
    ensure(
      approval.status === "PENDING" && !terminal(item) && !hold(item),
      409,
      "APPROVAL_BLOCKED",
      "La aprobación ya se resolvió o el caso está bloqueado.",
    );
    approval.status = decision;
    approval.reviewerId = actor.id;
    approval.decidedAt = now();
    approval.reason = cleanText(reason);
    if (approval.action === "SCHEDULE" && decision === "APPROVED") {
      ensure(
        item.order?.status === "DRAFT" &&
          approval.payloadHash === hash(canonical(orderPayload(item.order))),
        409,
        "APPROVAL_STALE",
        "La orden cambió y requiere una nueva aprobación.",
      );
      item.order.approvedBy = actor.id;
      item.order.status = "APPROVED";
      transition(item, "APPROVED", actor);
    }
    event(item, `APPROVAL_${decision}`, actor, {
      approvalId: approval.id,
      action: approval.action,
    });
    return approval;
  }

  private authorizeApproval(item: ServiceCase, action: ApprovalAction, actor: Actor) {
    const allowed: Role[] = action === "CLOSE" && item.safetyEscalated ? ["SAFETY"] : coordinators;
    ensure(
      allowed.includes(actor.role),
      403,
      "FORBIDDEN",
      "Este rol no puede autorizar la acción.",
    );
  }

  private consumeApproval(
    item: ServiceCase,
    action: ApprovalAction,
    payload: Record<string, unknown>,
    actor: Actor,
  ) {
    this.authorizeApproval(item, action, actor);
    ensure(!hold(item), 409, "SAFETY_REVIEW_REQUIRED", "El caso requiere revisión de seguridad.");
    const approval = item.approvals.find(
      (candidate) =>
        candidate.action === action &&
        candidate.status === "APPROVED" &&
        candidate.payloadHash === hash(canonical(payload)),
    );
    ensure(approval, 409, "APPROVAL_REQUIRED", "La acción requiere aprobación para estos datos.");
    approval.status = "EXECUTED";
    event(item, "APPROVAL_EXECUTED", actor, { approvalId: approval.id, action });
    return approval;
  }

  async approvals(access: Access, status: string, limit: number, offset: number) {
    const actor = this.requireActor(access, operations);
    const records = await this.store.approvals(
      actor.orgId,
      status,
      limit,
      offset,
      actor.role === "SAFETY",
    );
    return {
      items: records.map((row) => ({ caseId: row.case_id, ...row.approval })),
      limit,
      offset,
    };
  }

  async orderCommand(
    orderId: string,
    access: Access,
    action: "approve" | "schedule" | "start" | "complete",
    body: { reason?: string; findings?: string; actions?: string; usedParts?: string[] },
    key?: string,
  ) {
    const allowed =
      action === "start" || action === "complete" ? (["TECHNICIAN"] as Role[]) : coordinators;
    const actor = this.requireActor(access, allowed);
    const id = await this.store.orderCaseId(actor.orgId, orderId);
    return this.command(
      id,
      access,
      allowed,
      { name: `order:${orderId}:${action}`, body, key },
      async (item, caller, slotFree) => {
        const order = item.order;
        ensure(order?.id === orderId, 404, "ORDER_NOT_FOUND", "No se encontró la orden.");
        ensure(
          !hold(item),
          409,
          "SAFETY_REVIEW_REQUIRED",
          "El caso requiere revisión de seguridad.",
        );
        if (action === "approve") {
          const pending = item.approvals.find(
            (approval) => approval.action === "SCHEDULE" && approval.status === "PENDING",
          );
          ensure(
            pending,
            409,
            "APPROVAL_REQUIRED",
            "No hay una solicitud de aprobación pendiente.",
          );
          this.decide(item, pending, caller, "APPROVED", body.reason ?? "Orden revisada.");
        } else if (action === "schedule") {
          ensure(
            order.status === "APPROVED" && item.status === "APPROVED",
            409,
            "APPROVAL_REQUIRED",
            "La orden necesita aprobación.",
          );
          ensure(
            Date.parse(order.scheduledStart) > Date.now(),
            409,
            "WINDOW_EXPIRED",
            "La ventana aprobada ya comenzó.",
          );
          this.validateTechnician(item, order);
          ensure(
            await slotFree(order),
            409,
            "SLOT_TAKEN",
            "El técnico ya tiene una orden en esa ventana.",
          );
          this.consumeApproval(item, "SCHEDULE", orderPayload(order), caller);
          order.status = "SCHEDULED";
          transition(item, "SCHEDULED", caller);
          this.notify(item, "HOSPITAL", `Cita programada para el folio ${item.ref}.`, caller);
          this.notify(item, "TECHNICIAN", `Orden asignada para el folio ${item.ref}.`, caller);
        } else if (action === "start") {
          ensure(
            order.status === "SCHEDULED",
            409,
            "INVALID_TRANSITION",
            "La orden todavía no está programada.",
          );
          order.status = "IN_PROGRESS";
          transition(item, "IN_PROGRESS", caller);
        } else {
          ensure(
            order.status === "IN_PROGRESS" && body.findings && body.actions,
            409,
            "INVALID_TRANSITION",
            "Se necesita una orden en curso con hallazgos y acciones.",
          );
          const findings = cleanText(body.findings);
          const actions = cleanText(body.actions);
          order.resolution = {
            findings,
            actions,
            usedParts: (body.usedParts ?? []).map(cleanText),
            report: `Hallazgos\n${findings}\n\nAcciones realizadas\n${actions}`,
          };
          order.status = "COMPLETED";
          transition(item, "RESOLUTION_REVIEW", caller);
          item.customerSatisfiedAt = undefined;
          agentReply(
            item,
            "El técnico registró los hallazgos y las acciones realizadas. ¿La falla quedó resuelta y estás satisfecho con el resultado? Si continúa, solicita otra solución o mantenimiento. No cerraremos el caso sin tu conformidad y la validación correspondiente.",
          );
          this.addApproval(item, "CLOSE", caller, this.closePayload(item));
        }
        return { caseId: id, status: item.status, order };
      },
    );
  }

  private closePayload(item: ServiceCase) {
    return {
      caseId: item.id,
      resolution: item.order?.resolution ?? null,
      remoteResolution: item.remoteResolution ?? null,
      customerSatisfiedAt: item.customerSatisfiedAt ?? null,
      safetyEscalated: item.safetyEscalated,
    };
  }

  close(id: string, access: Access, key?: string) {
    return this.command(id, access, operations, { name: "close", key }, (item, actor) => {
      ensure(
        item.customerSatisfiedAt,
        409,
        "CUSTOMER_CONFIRMATION_REQUIRED",
        "El hospital debe confirmar que la falla quedó resuelta y que está satisfecho antes de cerrar.",
      );
      ensure(
        ["RESOLUTION_REVIEW", "RESOLVED"].includes(item.status),
        409,
        "INVALID_TRANSITION",
        "El caso aún no se puede cerrar.",
      );
      this.consumeApproval(item, "CLOSE", this.closePayload(item), actor);
      if (item.status === "RESOLUTION_REVIEW") transition(item, "RESOLVED", actor);
      transition(item, "CLOSED", actor);
      return { id, status: item.status };
    });
  }

  requestClose(id: string, access: Access, key?: string) {
    return this.command(id, access, operations, { name: "request-close", key }, (item, actor) => {
      this.authorizeApproval(item, "CLOSE", actor);
      ensure(
        !hold(item) && ["RESOLUTION_REVIEW", "RESOLVED"].includes(item.status),
        409,
        "INVALID_TRANSITION",
        "El caso aún no se puede cerrar.",
      );
      const pending = item.approvals.find(
        (approval) =>
          approval.action === "CLOSE" && ["PENDING", "APPROVED"].includes(approval.status),
      );
      return pending ?? this.addApproval(item, "CLOSE", actor, this.closePayload(item));
    });
  }

  cancel(id: string, access: Access, reason: string, key?: string) {
    return this.command(
      id,
      access,
      coordinators,
      { name: "cancel", body: reason, key },
      (item, actor) => {
        ensure(
          !terminal(item) && !hold(item),
          409,
          "CANCEL_BLOCKED",
          "El estado del caso impide cancelarlo.",
        );
        transition(item, "CANCELLED", actor, cleanText(reason));
        item.analysisPending = false;
        invalidateApprovals(item, ["SCHEDULE", "CLOSE", "CUSTOMER_UPDATE"]);
        if (item.order) item.order.status = "CANCELLED";
        return { id, status: item.status };
      },
    );
  }

  received(id: string, access: Access, key?: string) {
    return this.command(id, access, ["HOSPITAL"], { name: "received", key }, (item, actor) => {
      ensure(
        item.order?.status === "COMPLETED" && !hold(item),
        409,
        "INVALID_TRANSITION",
        "La orden aún no está terminada.",
      );
      if (!item.customerReceivedAt) {
        item.customerReceivedAt = now();
        event(item, "SERVICE_RECEIVED", actor, {}, true);
      }
      return { id, customerReceivedAt: item.customerReceivedAt };
    });
  }

  private notify(
    item: ServiceCase,
    audience: "HOSPITAL" | "TECHNICIAN",
    message: string,
    actor: Actor,
  ) {
    const record = { id: randomUUID(), at: now(), audience, message };
    item.notifications.push(record);
    event(item, "UPDATE_SENT", actor, { audience, notificationId: record.id });
    if (audience === "HOSPITAL") event(item, "CUSTOMER_UPDATE_AVAILABLE", actor, {}, true);
    return record;
  }

  customerUpdate(id: string, access: Access, message: string, send: boolean, key?: string) {
    return this.command(
      id,
      access,
      coordinators,
      { name: send ? "send-update" : "propose-update", body: message, key },
      (item, actor) => {
        ensure(
          !terminal(item) && !hold(item),
          409,
          "UPDATE_BLOCKED",
          "El caso no permite enviar la notificación.",
        );
        const cleaned = cleanText(message);
        const payload = { message: cleaned };
        if (!send) return this.addApproval(item, "CUSTOMER_UPDATE", actor, payload);
        this.consumeApproval(item, "CUSTOMER_UPDATE", payload, actor);
        return this.notify(item, "HOSPITAL", cleaned, actor);
      },
    );
  }

  async presign(
    id: string,
    access: Access,
    body: { mimeType: string; size: number },
    key?: string,
  ) {
    const attachment = await this.command(
      id,
      access,
      [...operations, "HOSPITAL", "TECHNICIAN"],
      { name: "prepare-attachment", body, key },
      (item, actor) => {
        ensure(!terminal(item), 409, "CASE_TERMINAL", "El caso ya terminó.");
        this.expireUploads(item);
        ensure(
          item.attachments.length < 12,
          409,
          "ATTACHMENT_LIMIT",
          "Se alcanzó el límite de fotografías.",
        );
        const entry = {
          id: randomUUID(),
          mimeType: body.mimeType,
          size: body.size,
          state: "PENDING" as const,
          reservedAt: now(),
          expiresAt: new Date(Date.now() + 300000).toISOString(),
          uploadedBy: actor.id,
          hospitalVisible: actor.role === "HOSPITAL",
        };
        item.attachments.push(entry);
        event(item, "ATTACHMENT_RESERVED", actor, { attachmentId: entry.id });
        return { ...entry };
      },
    );
    const expires = Math.floor(Date.now() / 1000) + 300;
    const token = sign(`upload:${id}:${attachment.id}:${expires}`, this.config.signingSecret);
    const path = `/api/v1/service-requests/${id}/attachments/${attachment.id}/upload?expires=${expires}&token=${token}`;
    return {
      attachmentId: attachment.id,
      uploadUrl: `${this.config.publicBaseUrl ?? ""}${path}`,
      method: "PUT",
      headers: { "Content-Type": attachment.mimeType },
      expiresAt: new Date(expires * 1000).toISOString(),
    };
  }

  async upload(
    id: string,
    attachmentId: string,
    expires: number,
    token: string,
    mimeType: string,
    bytes: Buffer,
  ) {
    ensure(
      expires >= Math.floor(Date.now() / 1000) &&
        safeEqual(
          token,
          sign(`upload:${id}:${attachmentId}:${expires}`, this.config.signingSecret),
        ),
      403,
      "UPLOAD_TOKEN_INVALID",
      "El enlace de carga es inválido o expiró.",
    );
    const item = await this.store.get(id);
    const attachment = item.attachments.find((entry) => entry.id === attachmentId);
    ensure(
      attachment && !terminal(item),
      404,
      "ATTACHMENT_NOT_FOUND",
      "La reserva no está disponible.",
    );
    if (attachment.state === "READY") return { attachmentId, state: "READY" };
    ensure(
      attachment.mimeType === mimeType && attachment.size === bytes.length,
      400,
      "UPLOAD_MISMATCH",
      "El tamaño o tipo del archivo difiere de la reserva.",
    );
    const normalized = await this.attachments.sanitize(bytes, mimeType);
    const key = `${id}/${attachmentId}-${randomUUID()}.${normalized.mimeType.split("/")[1]}`;
    await this.attachments.put(key, normalized.bytes, normalized.mimeType);
    let applied = false;
    try {
      const result = await this.store.mutate(id, item.orgId, (current) => {
        const entry = current.attachments.find((candidate) => candidate.id === attachmentId);
        ensure(
          entry && !terminal(current),
          404,
          "ATTACHMENT_NOT_FOUND",
          "La reserva no está disponible.",
        );
        if (entry.state === "READY") return { changed: false, status: current.status };
        Object.assign(entry, {
          state: "READY",
          sha256: normalized.digest,
          mimeType: normalized.mimeType,
          size: normalized.bytes.length,
          storageKey: key,
        });
        if (entry.hospitalVisible) current.revision++;
        event(current, "ATTACHMENT_ADDED", "SYSTEM", { attachmentId }, entry.hospitalVisible);
        if (
          entry.hospitalVisible &&
          (agentStates.includes(current.status) || current.status === "APPROVED")
        ) {
          this.onNewEvidence(
            current,
            {
              id: attachment.uploadedBy,
              role: "HOSPITAL",
              orgId: current.orgId,
            },
            [],
          );
        }
        return { changed: true, status: current.status };
      });
      applied = result.changed;
      if (applied && result.status === "INTAKE") this.enqueue(id, item.orgId);
    } finally {
      if (!applied) await this.attachments.remove(key).catch(() => undefined);
    }
    return { attachmentId, state: "READY" };
  }

  async download(id: string, attachmentId: string, access: Access) {
    const { item, actor } = await this.read(id, access);
    const attachment = item.attachments.find(
      (entry) =>
        entry.id === attachmentId &&
        entry.storageKey &&
        (actor.role !== "HOSPITAL" || entry.hospitalVisible !== false),
    );
    ensure(attachment?.storageKey, 404, "ATTACHMENT_NOT_FOUND", "No se encontró el archivo.");
    return {
      mimeType: attachment.mimeType,
      bytes: await this.attachments.get(attachment.storageKey),
    };
  }

  abandonUpload(id: string, attachmentId: string, access: Access) {
    return this.command(
      id,
      access,
      [...operations, "HOSPITAL", "TECHNICIAN"],
      { name: `abandon:${attachmentId}` },
      (item, actor) => {
        const index = item.attachments.findIndex((entry) => entry.id === attachmentId);
        if (index < 0) return { attachmentId };
        const entry = item.attachments[index]!;
        ensure(
          entry.uploadedBy === actor.id || operations.includes(actor.role),
          404,
          "ATTACHMENT_NOT_FOUND",
          "No se encontró el archivo.",
        );
        ensure(
          entry.state === "PENDING",
          409,
          "ATTACHMENT_ALREADY_UPLOADED",
          "La fotografía ya se cargó.",
        );
        item.attachments.splice(index, 1);
        event(item, "ATTACHMENT_CANCELLED", actor, { attachmentId });
        return { attachmentId };
      },
    );
  }

  exportAudit(id: string, access: Access) {
    return this.command(id, access, ["SAFETY"], { name: "audit-export" }, (item, actor) => {
      event(item, "AUDIT_EXPORTED", actor, {});
      return {
        caseId: id,
        ref: item.ref,
        status: item.status,
        priority: item.priority,
        safetySignals: item.safetySignals ?? [],
        timeline: item.timeline,
        approvals: item.approvals,
        runs: item.runs,
      };
    });
  }
}

function prepareReport(input: string) {
  const signals = safetySignals([input]);
  try {
    validateServiceReport(input);
    return { content: cleanText(input), signals, withheld: false };
  } catch (error) {
    if (
      !signals.length ||
      !(error instanceof AppError) ||
      !["PATIENT_DATA_DETECTED", "OUT_OF_SCOPE"].includes(error.code)
    )
      throw error;
    return {
      content:
        "Se registró una señal de seguridad. Vuelve a enviar la descripción del equipo sin datos del paciente.",
      signals,
      withheld: true,
    };
  }
}

function deterministicId(value: string) {
  const hex = hash(value).slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}

function orderPayload(order: WorkOrder) {
  const {
    id,
    summary,
    certification,
    partNumbers,
    tools,
    instructions,
    technicianId,
    scheduledStart,
    scheduledEnd,
  } = order;
  return {
    orderId: id,
    summary,
    certification,
    partNumbers,
    tools,
    instructions,
    technicianId,
    scheduledStart,
    scheduledEnd,
  };
}
