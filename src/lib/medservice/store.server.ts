import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import { AppError, ensure, type ServiceCase } from "./domain";

type Row = { id: string; body: ServiceCase; version: number };
const published = ["SCHEDULED", "IN_PROGRESS", "COMPLETED"];
const table = () => supabaseAdmin.from("service_requests");

function fail(error: { message: string } | null) {
  if (error) {
    console.error("service_requests", error.message);
    throw new AppError(503, "DATABASE_UNAVAILABLE", "El almacenamiento no está disponible.");
  }
}

function columns(item: ServiceCase) {
  return {
    status: item.status,
    technician_id: item.order?.technicianId ?? null,
    order_id: item.order?.id ?? null,
    analysis_pending: Boolean(item.analysisPending),
    body: item as unknown as NonNullable<Json>,
  };
}

// Cases are one jsonb document per row; writes use optimistic concurrency on `version`.
export class Store {
  async ping() {
    const { error } = await table().select("id").limit(1);
    fail(error);
  }

  private async row(id: string, orgId?: string): Promise<Row> {
    let query = table().select("id, body, version").eq("id", id);
    if (orgId) query = query.eq("organization_id", orgId);
    const { data, error } = await query.maybeSingle();
    fail(error);
    ensure(data, 404, "CASE_NOT_FOUND", "No se encontró el caso.");
    return data as unknown as Row;
  }

  async get(id: string, orgId?: string) {
    return (await this.row(id, orgId)).body;
  }

  async list(
    orgId: string,
    limit: number,
    offset: number,
    technicianId?: string,
    hospitalId?: string,
    status?: string,
    ordersOnly = false,
  ) {
    let query = table().select("body").eq("organization_id", orgId);
    if (technicianId)
      query = query.eq("technician_id", technicianId).in("body->order->>status", published);
    if (hospitalId) query = query.eq("hospital_id", hospitalId);
    if (status) query = query.eq("status", status);
    if (ordersOnly) query = query.not("order_id", "is", null);
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + limit - 1);
    fail(error);
    return (data ?? []).map((row) => row.body as unknown as ServiceCase);
  }

  async orderCaseId(orgId: string, orderId: string) {
    const { data, error } = await table()
      .select("id")
      .eq("organization_id", orgId)
      .eq("order_id", orderId)
      .maybeSingle();
    fail(error);
    ensure(data, 404, "ORDER_NOT_FOUND", "No se encontró la orden.");
    return data.id;
  }

  async approvalCaseId(orgId: string, approvalId: string) {
    const { data, error } = await table()
      .select("id")
      .eq("organization_id", orgId)
      .contains("body", { approvals: [{ id: approvalId }] })
      .limit(1);
    fail(error);
    ensure(data?.[0], 404, "APPROVAL_NOT_FOUND", "No se encontró la aprobación.");
    return data[0].id;
  }

  async approvals(
    orgId: string,
    status: string,
    limit: number,
    offset: number,
    safetyOnly: boolean,
  ) {
    const { data, error } = await table()
      .select("id, body")
      .eq("organization_id", orgId)
      .contains("body", { approvals: [{ status }] })
      .limit(500);
    fail(error);
    const rows = (data ?? []).flatMap((row) => {
      const body = row.body as unknown as ServiceCase;
      return body.approvals
        .filter(
          (approval) =>
            approval.status === status &&
            (safetyOnly
              ? body.safetyEscalated && approval.action === "CLOSE"
              : !(body.safetyEscalated && approval.action === "CLOSE")),
        )
        .map((approval) => ({ case_id: row.id, safety_escalated: body.safetyEscalated, approval }));
    });
    rows.sort(
      (a, b) =>
        b.approval.requestedAt.localeCompare(a.approval.requestedAt) ||
        a.approval.id.localeCompare(b.approval.id),
    );
    return rows.slice(offset, offset + limit);
  }

  async pendingRuns(limit: number) {
    const { data, error } = await table()
      .select("id, organization_id, body")
      .eq("analysis_pending", true)
      .in("status", ["INTAKE", "NEEDS_INFORMATION", "TRIAGED", "NEEDS_REVIEW"])
      .order("created_at")
      .limit(limit * 4);
    fail(error);
    return (data ?? [])
      .filter((row) => {
        const last = (row.body as unknown as ServiceCase).runs.at(-1);
        return last?.status !== "RUNNING" || Date.parse(last.startedAt) <= Date.now() - 90_000;
      })
      .slice(0, limit)
      .map(({ id, organization_id }) => ({ id, organization_id }));
  }

  async metrics(orgId: string) {
    const { data, error } = await table()
      .select("status, priority:body->>priority, runs:body->runs")
      .eq("organization_id", orgId)
      .limit(5000);
    fail(error);
    const cases = new Map<string, { status: string; priority: string | null; count: number }>();
    const runs = new Map<string, number>();
    for (const row of (data ?? []) as unknown as {
      status: string;
      priority: string | null;
      runs: { status: string }[];
    }[]) {
      const key = `${row.status}:${row.priority}`;
      const entry = cases.get(key) ?? { status: row.status, priority: row.priority, count: 0 };
      entry.count++;
      cases.set(key, entry);
      for (const run of row.runs ?? []) runs.set(run.status, (runs.get(run.status) ?? 0) + 1);
    }
    return {
      cases: [...cases.values()],
      runs: [...runs].map(([status, count]) => ({ status, count })),
    };
  }

  async create(item: ServiceCase): Promise<{ item: ServiceCase; created: boolean }> {
    const { data, error } = await table()
      .upsert(
        {
          id: item.id,
          organization_id: item.orgId,
          hospital_id: item.hospitalId,
          created_at: item.createdAt,
          ...columns(item),
        },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .select("id");
    fail(error);
    if (data?.length) return { item, created: true };
    const existing = await this.get(item.id, item.orgId);
    ensure(
      existing.creationHash === item.creationHash,
      409,
      "IDEMPOTENCY_CONFLICT",
      "La clave ya se usó con otros datos.",
    );
    return { item: existing, created: false };
  }

  async mutate<T>(
    id: string,
    orgId: string | undefined,
    change: (
      item: ServiceCase,
      slotFree: (order: NonNullable<ServiceCase["order"]>) => Promise<boolean>,
    ) => T | Promise<T>,
  ) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { body: item, version } = await this.row(id, orgId);
      const occupied = new Map<string, NonNullable<ServiceCase["order"]>[]>();
      const slotFree = async (order: NonNullable<ServiceCase["order"]>) => {
        let orders = occupied.get(order.technicianId);
        if (!orders) {
          const { data, error } = await table()
            .select("body")
            .eq("organization_id", item.orgId)
            .eq("technician_id", order.technicianId)
            .neq("id", item.id)
            .in("body->order->>status", published)
            .limit(500);
          fail(error);
          // Fail closed if the snapshot might be truncated; never assume missing rows are free.
          ensure(
            (data?.length ?? 0) < 500,
            409,
            "AVAILABILITY_REVIEW_REQUIRED",
            "El volumen de reservas requiere revisión de coordinación.",
          );
          orders = (data ?? []).flatMap((row) => {
            const other = (row.body as unknown as ServiceCase).order;
            return other ? [other] : [];
          });
          occupied.set(order.technicianId, orders);
        }
        return !orders.some((other) => {
          return (
            Date.parse(other.scheduledStart) < Date.parse(order.scheduledEnd) &&
            Date.parse(other.scheduledEnd) > Date.parse(order.scheduledStart)
          );
        });
      };
      const result = await change(item, slotFree);
      const { data, error } = await table()
        .update({ ...columns(item), version: version + 1 })
        .eq("id", id)
        .eq("version", version)
        .select("id");
      fail(error);
      if (data?.length) return result;
    }
    throw new AppError(
      409,
      "CONCURRENT_UPDATE",
      "El caso cambió mientras se guardaba. Intenta de nuevo.",
    );
  }
}
