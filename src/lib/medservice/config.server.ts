import { roles, type Actor, type Catalog } from "./domain";
import { hash } from "./crypto.server";

export const DEMO_QR = "demo-ultrago-200-ug2-001847";
export const demoUsers: Record<string, Actor> = {
  "demo-coordinador": { id: "coordinator_demo", role: "COORDINATOR", orgId: "org_demo" },
  "demo-seguridad": { id: "safety_demo", role: "SAFETY", orgId: "org_demo" },
  "demo-tecnico": {
    id: "technician_demo",
    role: "TECHNICIAN",
    orgId: "org_demo",
    technicianId: "tech_demo",
  },
  "demo-hospital": {
    id: "requester_demo",
    role: "HOSPITAL",
    orgId: "org_demo",
    hospitalId: "hospital_demo",
  },
  "demo-admin": { id: "admin_demo", role: "ADMIN", orgId: "org_demo" },
};

const ultraGo200 = {
  manufacturer: "Demo Medical",
  model: "UltraGo 200",
  category: "ULTRASOUND",
} as const;

export const demoCatalog: Catalog = {
  devices: [
    {
      ...ultraGo200,
      id: "device_demo",
      orgId: "org_demo",
      hospitalId: "hospital_demo",
      hospitalName: "Hospital Demo",
      serialNumber: "UG2-001847",
      location: "Ingeniería biomédica",
      timezone: "America/Mexico_City",
      get qrHash() {
        return hash(DEMO_QR);
      },
      certification: "ULTRASOUND_L1",
      region: "CDMX",
    },
  ],
  technicians: [
    {
      id: "tech_demo",
      orgId: "org_demo",
      name: "Técnico Demo",
      region: "CDMX",
      certifications: ["ULTRASOUND_L1"],
      availability: [{ start: "2025-01-01T00:00:00.000Z", end: "2099-01-01T00:00:00.000Z" }],
    },
  ],
  contracts: {
    device_demo: {
      type: "Mantenimiento integral",
      start: "2025-01-01",
      end: "2099-01-01",
      warrantyEndsAt: "2099-01-01",
      slaHours: { P1: 2, P2: 8, P3: 48, P4: 96 },
    },
  },
  history: { device_demo: ["Inspección preventiva registrada. Sin incidentes de seguridad."] },
  documents: [
    {
      id: "manual_ultrago_200",
      orgId: "org_demo",
      manufacturer: ultraGo200.manufacturer,
      model: ultraGo200.model,
      title: "Manual sintético de servicio UltraGo 200",
      version: "1.0",
      section: "3.2 · Ausencia de imagen",
      text: "Sin imagen con transductor conectado. Registre si ocurre con uno o con todos los transductores. Un técnico certificado debe revisar el transductor y el registro de errores. Partes de referencia: UGT-200.",
    },
  ],
  parts: [
    {
      orgId: "org_demo",
      number: "UGT-200",
      description: "Transductor de demostración",
      available: 2,
    },
  ],
};

export type Config = {
  demo: boolean;
  signingSecret: string;
  publicBaseUrl?: string;
  catalog: Catalog;
  credentials: ReadonlyMap<string, Actor>;
};

let cached: Config | undefined;

// Built per worker on first request: env is only readable inside a handler.
export function loadConfig(): Config {
  if (cached) return cached;
  const secret = process.env["APP_SIGNING_SECRET"];
  if (!secret || secret.length < 32) throw new Error("APP_SIGNING_SECRET no está configurado.");
  const credentials = new Map<string, Actor>();
  for (const [token, actor] of Object.entries(demoUsers)) {
    if (!roles.includes(actor.role)) throw new Error("Perfil inválido.");
    credentials.set(hash(token), actor);
  }
  cached = { demo: true, signingSecret: secret, catalog: demoCatalog, credentials };
  return cached;
}
