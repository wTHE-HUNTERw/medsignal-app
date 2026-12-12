import type { Profile, Role } from "./api";

export type Session = Profile & { token: string };
export type Tracked = { id: string; ref: string; token: string };
const sessionKey = "medservice.session.v1";
const trackingKey = "medservice.cases.v1";

function readStored<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(sessionStorage.getItem(key) ?? "null") as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export const restoreSession = () => readStored<Session | null>(sessionKey, null);
export const trackedCases = () => readStored<Tracked[]>(trackingKey, []);

export function saveSession(session: Session | null) {
  if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
  else sessionStorage.removeItem(sessionKey);
}

export function trackCase(item: Tracked) {
  sessionStorage.setItem(
    trackingKey,
    JSON.stringify([item, ...trackedCases().filter((entry) => entry.id !== item.id)]),
  );
}

export const roleNames: Record<Role, string> = {
  HOSPITAL: "Hospital",
  COORDINATOR: "Coordinación",
  TECHNICIAN: "Técnico",
  SAFETY: "Seguridad",
  ADMIN: "Administración",
};
