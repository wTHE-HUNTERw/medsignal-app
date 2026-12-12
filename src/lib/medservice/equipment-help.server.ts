import {
  normalize,
  type Catalog,
  type Device,
  type DeviceModel,
  type EquipmentIssue,
  type ServiceCase,
} from "./domain";
import { resolutionActions, unresolvedFeedback } from "../resolution-actions";

export type EquipmentInquiry = {
  issue: EquipmentIssue;
  compareSources: boolean;
  followUpOnly: boolean;
};

const symptom =
  /\b(?:fall\w*|error|alarma|aviso|no (?:enciende|prende|arranca|funciona|detecta|reconoce|mide|da lectura|carga|conecta|muestra imagen)|(?:dejo|deja) de funcionar|sin imagen|intermitente|pantalla negra)\b/;

export function identifyEquipmentIssue(text: string): EquipmentIssue | undefined {
  const report = normalize(text);
  if (/\b(?:dosis|diagnostico clinico|tratamiento del paciente)\b/.test(report)) return;
  if (/\b(?:manual|ficha tecnica|documentacion del equipo)\b/.test(report)) return "MANUAL";
  if (!symptom.test(report) && !/\b(?:que puede ser|que podria ser|que significa)\b/.test(report))
    return;
  if (/\b(?:transductor(?:es)?|sondas?)\b/.test(report)) return "TRANSDUCER";
  if (/\b(?:sensor(?:es)?|oximetr\w*|spo2|captador(?:es)?|no mide|no da lectura)\b/.test(report))
    return "SENSOR";
  if (/\b(?:bateria|carga|autonomia)\b/.test(report)) return "BATTERY";
  if (/\b(?:wifi|red|bluetooth|ethernet|no conecta|conectividad)\b/.test(report))
    return "CONNECTIVITY";
  if (/\b(?:no enciende|no prende|no arranca|fuente de alimentacion)\b/.test(report))
    return "POWER";
  if (/\b(?:sin imagen|no muestra imagen|pantalla|visualizacion)\b/.test(report)) return "DISPLAY";
  if (/\b(?:alarma|aviso|error)\b/.test(report)) return "ALARM";
  return undefined;
}

export function equipmentInquiry(messages: ServiceCase["messages"]): EquipmentInquiry | undefined {
  const latest = messages.at(-1);
  if (latest?.author !== "HOSPITAL") return;
  const text = normalize(latest.content);
  if (/\b(?:dosis|diagnostico clinico|tratamiento del paciente)\b/.test(text)) return;
  const compareSources =
    latest.content === resolutionActions.continue ||
    unresolvedFeedback(latest.content) ||
    /\b(?:busca\w*|investiga\w*|que opciones|mas (?:opciones|fuentes|causas)|otras (?:opciones|causas)|que (?:mas )?(?:podria|puede) ser|por que (?:falla|ocurre)|en la web|en internet|fuentes oficiales)\b/.test(
      text,
    );
  const followUpOnly =
    latest.content === resolutionActions.continue ||
    unresolvedFeedback(latest.content) ||
    (!symptom.test(text) &&
      /^\s*(?:¿|por favor\s+)*(?:que (?:mas |otras )?(?:podria|puede|opciones)|busca\w*|investiga\w*|consulta\w*|muestra\w*|donde (?:encuentro|esta))\b/.test(
        text,
      ) &&
      !/\b(?:respaldo|backup|en uso|fuera de servicio|adjunto|adjunte|impacto)\b/.test(text));
  const current = identifyEquipmentIssue(latest.content);
  if (current && current !== "MANUAL") return { issue: current, compareSources, followUpOnly };
  if (compareSources || current === "MANUAL") {
    for (const message of messages.slice(0, -1).reverse()) {
      if (message.author !== "HOSPITAL") continue;
      const issue = identifyEquipmentIssue(message.content);
      if (issue && issue !== "MANUAL") return { issue, compareSources, followUpOnly };
    }
  }
  if (current) return { issue: current, compareSources, followUpOnly };
  return undefined;
}

export function approvedEquipmentGuidance(
  catalog: Catalog,
  device: Device,
  model: DeviceModel,
  issue: EquipmentIssue,
) {
  for (const doc of catalog.documents) {
    if (
      doc.orgId !== device.orgId ||
      doc.manufacturer.trim() !== model.manufacturer ||
      doc.model.trim() !== model.model
    )
      continue;
    const note = doc.guidance?.find((entry) => entry.issue === issue);
    if (!note && issue !== "MANUAL") continue;
    const citation = [doc.title, "v" + doc.version, note?.section ?? doc.section].join(" · ");
    return {
      content: note
        ? note.explanation + "\n\nReferencia del catálogo · " + citation + "."
        : "El catálogo del " +
          model.model +
          " incluye " +
          citation +
          ". Si compartes el síntoma o el código que ya viste, puedo buscar una sección más concreta.",
    };
  }
  return undefined;
}
