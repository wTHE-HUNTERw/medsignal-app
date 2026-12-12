import type { Device } from "./domain";

type DemoEquipment = Pick<
  Device,
  "id" | "manufacturer" | "model" | "category" | "serialNumber" | "location"
> & {
  name: string;
  label: string;
  qrToken: string;
};

export const demoHospital = {
  orgId: "org_demo",
  hospitalId: "hospital_demo",
  hospitalName: "Hospital Demo",
  timezone: "America/Mexico_City",
  region: "CDMX",
} as const;

// These identifiers belong to the synthetic equipment exposed in the demo UI.
export const demoEquipment = [
  {
    id: "device_demo",
    name: "UltraGo 200",
    label: "Ultrasonido portátil",
    manufacturer: "Demo Medical",
    model: "UltraGo 200",
    category: "ULTRASOUND",
    serialNumber: "UG2-001847",
    qrToken: "demo-ultrago-200-ug2-001847",
    location: "Ingeniería biomédica",
  },
  {
    id: "device_demo_v12",
    name: "Monitor multiparámetro V12",
    label: "Monitor de signos vitales",
    manufacturer: "Demo Medical",
    model: "V12",
    category: "PATIENT_MONITOR",
    serialNumber: "V12-000112",
    qrToken: "demo-monitor-v12-000112",
    location: "UCI y urgencias",
  },
  {
    id: "device_demo_s4",
    name: "RespiraPro S4",
    label: "Ventilador mecánico",
    manufacturer: "Demo Medical",
    model: "RespiraPro S4",
    category: "VENTILATOR",
    serialNumber: "RP4-000111",
    qrToken: "demo-respirapro-s4-rp4-000111",
    location: "Soporte ventilatorio",
  },
] as const satisfies readonly DemoEquipment[];
