import type { PortalCase } from "@/lib/api";
import { safetySignals } from "@/lib/medservice/domain";
import { activeSafety, Feedback, terminal } from "./Workspace";

/** Show a warning on legacy reports without changing the recorded case or chat. */
export function SafetyNotice({ data }: { data: PortalCase }) {
  if (terminal(data.status)) return null;
  if (activeSafety(data.status)) {
    return (
      <Feedback message="Prioridad P1. La programación queda detenida hasta la revisión de seguridad. No manipulen el equipo. Si hay peligro, activen el protocolo del hospital y llamen a emergencias desde un lugar seguro. En México, marquen 911." />
    );
  }
  if (data.safetyEscalated) return null;
  const reports = data.messages
    .filter((entry) => entry.author === "HOSPITAL")
    .map((entry) => entry.content);
  if (!safetySignals(reports).length) return null;
  return (
    <Feedback message="El historial incluye señales de riesgo pendientes de revisión. Aléjense si es seguro y no manipulen el equipo. Activen el protocolo del hospital y llamen desde un lugar seguro al 911 en México o al número local de emergencias. No esperen al chat. Soliciten revisión de seguridad." />
  );
}
