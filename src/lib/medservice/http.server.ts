import { Type, type TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { Agent, deviceView, loadSkill } from "./agent.server";
import { Attachments, maxImageBytes, mimeTypes } from "./attachments.server";
import { loadConfig } from "./config.server";
import * as s from "./contracts";
import { hash } from "./crypto.server";
import { AppError, ensure, roles } from "./domain";
import { Service, type Access } from "./service.server";
import { Store } from "./store.server";
import { boundedBody } from "./request-body.server";

type Ctx = {
  request: Request;
  params: string[];
  url: URL;
  svc: Service;
  store: Store;
  access: () => Access;
  key: () => string | undefined;
  body: <T>(schema: TSchema) => Promise<T>;
};
type Handler = (ctx: Ctx) => Promise<unknown>;
type RouteDef = {
  method: string;
  pattern: RegExp;
  handler: Handler;
  status?: (result: unknown) => number;
};

const uuid = "([0-9a-fA-F-]{36})";
const routes: RouteDef[] = [];
const on = (method: string, path: string, handler: Handler, status?: RouteDef["status"]) =>
  routes.push({
    method,
    pattern: new RegExp(`^${path.replaceAll(":id", uuid).replaceAll(":seg", "([^/]+)")}$`),
    handler,
    ...(status ? { status } : {}),
  });

const report = s.object({
  description: Type.Optional(s.text()),
  deferAnalysis: Type.Optional(Type.Boolean()),
});
const content = s.object({ content: s.text() });
const attachBody = s.object({
  mimeType: s.choice(mimeTypes),
  size: Type.Integer({ minimum: 1, maximum: maxImageBytes }),
  equipmentOnly: Type.Literal(true),
});
const priorityBody = s.object({ priority: s.priority, reason: s.text(1000) });
const disposition = s.object({
  disposition: s.choice(["REVIEW", "RESUME", "CLOSE"] as const),
  reason: s.text(1000),
});
const draft = s.object({ technicianId: s.text(120), start: s.dateTime, end: s.dateTime });
const completion = s.object({
  findings: s.text(),
  actions: s.text(),
  usedParts: Type.Optional(Type.Array(s.text(100), { maxItems: 20 })),
});
const internal = ["COORDINATOR", "ADMIN", "SAFETY", "TECHNICIAN"] as const;
const created = (result: unknown) => ((result as { created: boolean }).created ? 201 : 200);
const int = (value: string | null, fallback: number, max: number) => {
  const n = value === null ? fallback : Number(value);
  ensure(
    Number.isInteger(n) && n >= 0 && n <= max,
    400,
    "INVALID_INPUT",
    "La solicitud contiene datos inválidos.",
  );
  return n;
};
const limits = (url: URL) => ({
  limit: Math.max(1, int(url.searchParams.get("limit"), 25, 100)),
  offset: int(url.searchParams.get("offset"), 0, 100000),
});

on("GET", "/readyz", async ({ store }) => {
  await store.ping();
  const skill = loadSkill();
  return {
    status: "ready",
    mode: "demo",
    skill: { name: skill.name, version: skill.version, external: skill.external },
  };
});
on("GET", "/healthz", async () => ({ status: "ok" }));
on("GET", "/session", async ({ svc, access }) => {
  const { id, role } = svc.requireActor(access(), [...roles]);
  return { id, role };
});
on("GET", "/devices/by-serial/:seg", async ({ svc, params, access }) =>
  deviceView(svc.lookupSerial(params[0]!, access())),
);
on(
  "POST",
  "/devices/by-serial/:seg/service-requests",
  async ({ svc, params, access, body, key }) =>
    svc.createBySerial(params[0]!, access(), await body(report), key()),
  created,
);
on("GET", "/public/devices/:seg", async ({ svc, params }) => {
  const token = params[0]!;
  ensure(
    /^[A-Za-z0-9._~-]{8,160}$/.test(token),
    400,
    "INVALID_INPUT",
    "La solicitud contiene datos inválidos.",
  );
  return deviceView(svc.lookup(token));
});
on(
  "POST",
  "/public/devices/:seg/service-requests",
  async ({ svc, params, access, body, key }) =>
    svc.create(params[0]!, access(), await body(report), key()),
  created,
);
on("GET", "/service-requests/:id/status", async ({ svc, params, access }) =>
  svc.portal((await svc.read(params[0]!, access(), ["HOSPITAL"])).item),
);
on("POST", "/service-requests/:id/messages", async ({ svc, params, access, body, key }) =>
  svc.message(params[0]!, access(), (await body<{ content: string }>(content)).content, key()),
);
on("POST", "/service-requests/:id/submit", async ({ svc, params, access, key }) =>
  svc.submit(params[0]!, access(), key()),
);
on("POST", "/service-requests/:id/received", async ({ svc, params, access, key }) =>
  svc.received(params[0]!, access(), key()),
);
on("GET", "/service-requests/:id/events", async ({ svc, params, access, url }) =>
  svc.events(params[0]!, access(), int(url.searchParams.get("after"), 0, Number.MAX_SAFE_INTEGER)),
);
on(
  "POST",
  "/service-requests/:id/attachments/presign",
  async ({ svc, params, access, body, key }) =>
    svc.presign(params[0]!, access(), await body(attachBody), key()),
);
on("PUT", "/service-requests/:id/attachments/:id/upload", async ({ svc, params, request, url }) => {
  const mime = request.headers.get("content-type")?.split(";")[0]?.trim();
  ensure(
    mime && (mimeTypes as readonly string[]).includes(mime),
    415,
    "UNSUPPORTED_MEDIA_TYPE",
    "La carga debe ser una fotografía.",
  );
  const bytes = Buffer.from(await boundedBody(request, maxImageBytes));
  ensure(
    bytes.length <= maxImageBytes,
    413,
    "PAYLOAD_TOO_LARGE",
    "El archivo o la solicitud excede el límite.",
  );
  const token = url.searchParams.get("token") ?? "";
  ensure(
    token.length === 43,
    403,
    "UPLOAD_TOKEN_INVALID",
    "El enlace de carga es inválido o expiró.",
  );
  return svc.upload(
    params[0]!,
    params[1]!,
    int(url.searchParams.get("expires"), -1, Number.MAX_SAFE_INTEGER),
    token,
    mime,
    bytes,
  );
});
on("GET", "/service-requests/:id/attachments/:id", async ({ svc, params, access }) => {
  const file = await svc.download(params[0]!, params[1]!, access());
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `attachment; filename="equipo.${file.mimeType.split("/")[1]}"`,
      "Cache-Control": "no-store",
    },
  });
});
on("DELETE", "/service-requests/:id/attachments/:id", async ({ svc, params, access }) =>
  svc.abandonUpload(params[0]!, params[1]!, access()),
);
on("GET", "/service-requests", async ({ svc, url, access }) => {
  const { limit, offset } = limits(url);
  const status = url.searchParams.get("status") ?? undefined;
  ensure(
    !status || Value.Check(s.status, status),
    400,
    "INVALID_INPUT",
    "La solicitud contiene datos inválidos.",
  );
  return svc.list(access(), limit, offset, status);
});
on("GET", "/service-requests/:id", async ({ svc, params, access }) => {
  const { item, actor } = await svc.read(params[0]!, access(), [...internal]);
  return svc.detail(item, actor);
});
on(
  "POST",
  "/service-requests/:id/run-agent",
  async ({ svc, params, access }) => svc.retry(params[0]!, access()),
  () => 202,
);
on(
  "POST",
  "/service-requests/:id/request-information",
  async ({ svc, params, access, body, key }) =>
    svc.requestInformation(
      params[0]!,
      access(),
      (await body<{ content: string }>(content)).content,
      key(),
    ),
);
on("POST", "/service-requests/:id/set-priority", async ({ svc, params, access, body, key }) => {
  const b = await body<{ priority: "P1" | "P2" | "P3" | "P4"; reason: string }>(priorityBody);
  return svc.setPriority(params[0]!, access(), b.priority, b.reason, key());
});
on("POST", "/service-requests/:id/escalate", async ({ svc, params, access, body, key }) =>
  svc.setPriority(
    params[0]!,
    access(),
    "P1",
    (await body<{ reason: string }>(s.reason)).reason,
    key(),
  ),
);
on("POST", "/service-requests/:id/safety-review", async ({ svc, params, access, body, key }) => {
  const b = await body<{ disposition: "REVIEW" | "RESUME" | "CLOSE"; reason: string }>(disposition);
  return svc.reviewSafety(params[0]!, access(), b.disposition, b.reason, key());
});
on("POST", "/service-requests/:id/cancel", async ({ svc, params, access, body, key }) =>
  svc.cancel(params[0]!, access(), (await body<{ reason: string }>(s.reason)).reason, key()),
);
on("POST", "/service-requests/:id/close-approval", async ({ svc, params, access, key }) =>
  svc.requestClose(params[0]!, access(), key()),
);
on("POST", "/service-requests/:id/close", async ({ svc, params, access, key }) =>
  svc.close(params[0]!, access(), key()),
);
on("POST", "/service-requests/:id/audit-export", async ({ svc, params, access }) =>
  svc.exportAudit(params[0]!, access()),
);
for (const action of ["propose", "send"] as const) {
  on(
    "POST",
    `/service-requests/:id/updates/${action}`,
    async ({ svc, params, access, body, key }) =>
      svc.customerUpdate(
        params[0]!,
        access(),
        (await body<{ content: string }>(content)).content,
        action === "send",
        key(),
      ),
  );
}
on("POST", "/service-requests/:id/work-order/draft", async ({ svc, params, access, body, key }) =>
  svc.draft(params[0]!, access(), await body(draft), key()),
);
on("GET", "/work-orders", async ({ svc, store, url, access }) => {
  const actor = svc.requireActor(access(), [...internal]);
  const { limit, offset } = limits(url);
  const cases = await store.list(
    actor.orgId,
    limit,
    offset,
    actor.technicianId,
    undefined,
    undefined,
    true,
  );
  return {
    items: cases.map((item) => ({
      id: item.id,
      ref: item.ref,
      status: item.status,
      priority: item.priority,
      updatedAt: item.updatedAt,
      orderId: item.order!.id,
      device: svc.listedDevice(item),
    })),
    limit,
    offset,
  };
});
on("GET", "/work-orders/:id", async ({ svc, store, params, access }) => {
  const credentials = access();
  const actor = svc.requireActor(credentials, [...internal]);
  const caseId = await store.orderCaseId(actor.orgId, params[0]!);
  return svc.detail((await svc.read(caseId, credentials)).item, actor);
});
for (const action of ["approve", "schedule", "start", "complete"] as const) {
  on("POST", `/work-orders/:id/${action}`, async ({ svc, params, access, body, key }) => {
    const payload =
      action === "complete"
        ? await body<{ findings: string; actions: string; usedParts?: string[] }>(completion)
        : action === "approve"
          ? await body<{ reason: string }>(s.reason)
          : {};
    return svc.orderCommand(params[0]!, access(), action, payload, key());
  });
}
on("GET", "/approvals", async ({ svc, url, access }) => {
  const { limit, offset } = limits(url);
  const status = url.searchParams.get("status") ?? "PENDING";
  ensure(
    ["PENDING", "APPROVED", "REJECTED", "EXECUTED", "SUPERSEDED"].includes(status),
    400,
    "INVALID_INPUT",
    "La solicitud contiene datos inválidos.",
  );
  return svc.approvals(access(), status, limit, offset);
});
for (const action of ["approve", "reject"] as const) {
  on("POST", `/approvals/:id/${action}`, async ({ svc, params, access, body, key }) =>
    svc.decideApproval(
      params[0]!,
      access(),
      action === "approve" ? "APPROVED" : "REJECTED",
      (await body<{ reason: string }>(s.reason)).reason,
      key(),
    ),
  );
}
on("GET", "/technicians", async ({ svc, access }) => {
  const actor = svc.requireActor(access(), ["COORDINATOR", "ADMIN", "SAFETY"]);
  return { items: svc.config.catalog.technicians.filter((entry) => entry.orgId === actor.orgId) };
});
on("GET", "/metrics", async ({ svc, store, access }) =>
  store.metrics(svc.requireActor(access(), ["COORDINATOR", "ADMIN", "SAFETY"]).orgId),
);

const securityHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const errorResponse = (
  status: number,
  code: string,
  message: string,
  requestId: string,
  details: object = {},
) =>
  Response.json(
    { error: { code, message, requestId, details } },
    { status, headers: securityHeaders },
  );

export async function handleApi(request: Request, path: string): Promise<Response> {
  const requestId = crypto.randomUUID();
  const url = new URL(request.url);
  const match = routes
    .map((route) => ({
      route,
      m: route.method === request.method ? route.pattern.exec(`/${path}`) : null,
    }))
    .find((entry) => entry.m);
  if (!match?.m) return errorResponse(404, "ROUTE_NOT_FOUND", "La ruta no existe.", requestId);
  if (request.method === "GET" && path === "healthz")
    return Response.json({ status: "ok" }, { headers: securityHeaders });
  let svc: Service | undefined;
  try {
    const config = loadConfig();
    const store = new Store();
    svc = new Service(config, store, new Agent(loadSkill()), new Attachments());
    const ctx: Ctx = {
      request,
      url,
      svc,
      store,
      params: match.m.slice(1),
      access: () => {
        const auth = request.headers.get("authorization");
        const caseToken = request.headers.get("x-case-token") ?? undefined;
        if (!auth) return caseToken ? { caseToken } : {};
        ensure(auth.startsWith("Bearer "), 401, "INVALID_TOKEN", "El token de acceso es inválido.");
        const actor = config.credentials.get(hash(auth.slice(7)));
        ensure(actor, 401, "INVALID_TOKEN", "El token de acceso es inválido.");
        return { actor };
      },
      key: () => {
        const value = request.headers.get("idempotency-key") ?? undefined;
        ensure(
          value === undefined || /^[A-Za-z0-9._:-]{1,128}$/.test(value),
          400,
          "INVALID_IDEMPOTENCY_KEY",
          "Idempotency-Key debe tener entre 1 y 128 caracteres válidos.",
        );
        return value;
      },
      body: async <T>(schema: TSchema) => {
        const text = new TextDecoder().decode(await boundedBody(request, 64 * 1024));
        let value: unknown = {};
        if (text) {
          try {
            value = JSON.parse(text);
          } catch {
            value = undefined;
          }
        }
        ensure(
          Value.Check(schema, value),
          400,
          "INVALID_INPUT",
          "La solicitud contiene datos inválidos.",
        );
        return value as T;
      },
    };
    const result = await match.route.handler(ctx);
    // Analysis jobs run within the request: the worker keeps no background processes.
    await svc.drain();
    if (result instanceof Response) {
      const headers = new Headers(result.headers);
      for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
      return new Response(result.body, { status: result.status, headers });
    }
    return Response.json(result, {
      status: match.route.status?.(result) ?? 200,
      headers: securityHeaders,
    });
  } catch (error) {
    await svc?.drain().catch(() => undefined);
    if (error instanceof AppError)
      return errorResponse(error.status, error.code, error.message, requestId, error.details);
    console.error("api error", requestId, error);
    return errorResponse(500, "INTERNAL_ERROR", "No se pudo completar la solicitud.", requestId);
  }
}
