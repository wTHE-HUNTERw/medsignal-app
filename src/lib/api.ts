import type { Static } from "@sinclair/typebox";
import type * as Contract from "@/lib/medservice/contracts";
import type { Priority, Role, Status } from "@/lib/medservice/domain";

export type { Priority, Role, Status };
export type Device = Static<typeof Contract.device>;
export type PortalCase = Static<typeof Contract.portal>;
export type CreatedCase = Static<typeof Contract.create>;
export type CaseDetail = Static<typeof Contract.detail>;
export type CaseRow = Static<typeof Contract.listItem>;
export type Approval = Static<typeof Contract.approval>;
export type Page<T> = { items: T[]; limit: number; offset: number };
export type Profile = { id: string; role: Role };
export type Technician = { id: string; name: string; certifications: string[]; region: string };
export type Credentials = { token?: string; caseToken?: string };

const origin = "";
const apiBase = `${origin}/api/v1`;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

function authorization(credentials: Credentials): Record<string, string> {
  if (credentials.caseToken) return { "X-Case-Token": credentials.caseToken };
  if (credentials.token) return { Authorization: `Bearer ${credentials.token}` };
  return {};
}

async function respond<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(
      body?.error?.message ?? "No se pudo completar la solicitud.",
      response.status,
      body?.error?.code,
    );
  }
  return (await response.json()) as T;
}

async function request<T>(url: string, options: RequestInit): Promise<T> {
  const response = await fetch(url, options).catch((error: unknown) => {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      "No se pudo conectar con el servicio. Revisa la conexión e inténtalo de nuevo.",
      0,
    );
  });
  return respond<T>(response);
}

export const encode = encodeURIComponent;
export const segment = (path: string) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return "";
  }
};
export function read<T>(path: string, credentials: Credentials = {}, signal?: AbortSignal) {
  return request<T>(`${apiBase}${path}`, { headers: authorization(credentials), signal });
}

export function write<T = unknown>(
  path: string,
  body?: unknown,
  credentials: Credentials = {},
  id: string = crypto.randomUUID(),
) {
  return request<T>(`${apiBase}${path}`, {
    method: "POST",
    headers: {
      ...authorization(credentials),
      "Idempotency-Key": id,
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function demoMode(signal: AbortSignal) {
  return request<{ mode: string }>(`${apiBase}/readyz`, { signal });
}

export function lookupPath(kind: "qr" | "serial", value: string) {
  return `${kind === "qr" ? "/public/devices" : "/devices/by-serial"}/${encode(value)}`;
}

export const casePath = (id: string) => `/service-requests/${encode(id)}`;
export const orderPath = (id: string) => `/work-orders/${encode(id)}`;
export const approvalPath = (id: string) => `/approvals/${encode(id)}`;

export function validatePhoto(file: File) {
  return (
    ["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
    file.size > 0 &&
    file.size <= 5 * 1024 * 1024
  );
}

export async function uploadPhoto(id: string, file: File, credentials: Credentials) {
  const base = `${casePath(id)}/attachments`;
  const { uploadUrl, headers, attachmentId } = await write<{
    uploadUrl: string;
    headers: Record<string, string>;
    attachmentId: string;
  }>(`${base}/presign`, { mimeType: file.type, size: file.size, equipmentOnly: true }, credentials);
  try {
    await request(uploadUrl.startsWith("/") ? `${origin}${uploadUrl}` : uploadUrl, {
      method: "PUT",
      headers,
      body: file,
    });
  } catch (error) {
    await request(`${apiBase}${base}/${encode(attachmentId)}`, {
      method: "DELETE",
      headers: authorization(credentials),
    }).catch(() => undefined);
    throw error;
  }
}

export async function downloadPhoto(id: string, attachmentId: string, credentials: Credentials) {
  const response = await fetch(`${apiBase}${casePath(id)}/attachments/${encode(attachmentId)}`, {
    headers: authorization(credentials),
  });
  if (!response.ok) await respond(response);
  const mime = response.headers.get("content-type")?.split(";")[0];
  await saveFile(
    await response.blob(),
    `equipo.${mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"}`,
  );
}

export async function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
