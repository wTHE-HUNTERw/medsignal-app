import { AppError, roles, type Actor, type Catalog, type DeviceCategory } from "./domain";
import { hash } from "./crypto.server";
import { demoEquipment, demoHospital } from "./demo-equipment";

export const DEMO_QR = demoEquipment[0].qrToken;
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

const [ultraGo200, monitorV12, respiraProS4] = demoEquipment;
const demoCertifications: Record<DeviceCategory, string> = {
  ULTRASOUND: "ULTRASOUND_L1",
  PATIENT_MONITOR: "PATIENT_MONITOR_L1",
  VENTILATOR: "VENTILATOR_L1",
};
const demoContract: Catalog["contracts"][string] = {
  type: "Mantenimiento integral",
  start: "2025-01-01",
  end: "2099-01-01",
  warrantyEndsAt: "2099-01-01",
  slaHours: { P1: 2, P2: 8, P3: 48, P4: 96 },
};

export const demoCatalog: Catalog = {
  devices: demoEquipment.map(
    ({ id, manufacturer, model, category, serialNumber, location, qrToken }) => ({
      ...demoHospital,
      id,
      manufacturer,
      model,
      category,
      serialNumber,
      location,
      get qrHash() {
        return hash(qrToken);
      },
      certification: demoCertifications[category],
    }),
  ),
  technicians: [
    {
      id: "tech_demo",
      orgId: "org_demo",
      name: "Técnico Demo",
      region: "CDMX",
      certifications: Object.values(demoCertifications),
      availability: [{ start: "2025-01-01T00:00:00.000Z", end: "2099-01-01T00:00:00.000Z" }],
    },
  ],
  contracts: Object.fromEntries(demoEquipment.map(({ id }) => [id, demoContract])),
  history: {
    [ultraGo200.id]: ["Inspección preventiva registrada. Sin incidentes de seguridad."],
    [monitorV12.id]: [
      "Registro de inspección ficticio del monitor en el catálogo de demostración.",
    ],
    [respiraProS4.id]: [
      "Registro de mantenimiento ficticio del ventilador en el catálogo de demostración.",
    ],
  },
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
    {
      id: "ficha_monitor_v12",
      orgId: demoHospital.orgId,
      manufacturer: monitorV12.manufacturer,
      model: monitorV12.model,
      title: "Ficha sintética de servicio del Monitor V12",
      version: "1.0",
      section: "1 · Registro de la incidencia",
      text: "Monitor sin imagen o que no enciende. Registre el síntoma observado y el impacto operativo para la revisión técnica.",
    },
    {
      id: "ficha_respirapro_s4",
      orgId: demoHospital.orgId,
      manufacturer: respiraProS4.manufacturer,
      model: respiraProS4.model,
      title: "Ficha sintética de servicio del RespiraPro S4",
      version: "1.0",
      section: "1 · Registro de la incidencia",
      text: "Ventilador fuera de servicio o con alarma reportada. Registre el síntoma observado y la disponibilidad de respaldo para la revisión técnica.",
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
  if (!secret || secret.length < 32)
    throw new AppError(
      503,
      "CONFIG_UNAVAILABLE",
      "La configuración del servicio no está disponible.",
    );
  if (process.env["MEDSIGNAL_DEMO_ENABLED"] === "false")
    throw new AppError(
      503,
      "PRODUCTION_AUTH_REQUIRED",
      "Configura autenticación y catálogo de producción antes de desactivar la demo.",
    );
  const credentials = new Map<string, Actor>();
  for (const [token, actor] of Object.entries(demoUsers)) {
    if (!roles.includes(actor.role)) throw new Error("Perfil inválido.");
    credentials.set(hash(token), actor);
  }
  cached = { demo: true, signingSecret: secret, catalog: demoCatalog, credentials };
  return cached;
}
