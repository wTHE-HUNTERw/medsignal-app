import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Move,
  RotateCcw,
  X,
} from "lucide-react";
import type { ClipPose } from "./clipScene";
import { useClipRoaming } from "./useClipRoaming";
import { readGuideSession, saveGuideSession } from "@/lib/guide-session";

const DISMISS_STORAGE_KEY = "medservice.mascot.dismissed";

export type MascotMood = "idle" | "guiding" | "alert" | "success";

type MascotTip = {
  title: string;
  body: string;
  actionLabel?: string;
  actionTo?: string;
};

type GuideStep = {
  target: string;
  title: string;
  body: string;
  mood?: MascotMood;
  focusLabel?: string;
};

type RectBox = {
  top: number;
  left: number;
  width: number;
  height: number;
};

type DockSide = "right" | "left" | "bottom" | "top" | "docked";

const guideCatalog: { match: (path: string) => boolean; steps: GuideStep[] }[] = [
  {
    match: (path) => path === "/",
    steps: [
      {
        target: "home-lookup",
        title: "1. Busca el equipo por serie o QR",
        body: "Cambia entre número de serie o enlace QR y escribe el identificador del equipo para ir directo a su reporte.",
        mood: "guiding",
        focusLabel: "Ir al buscador",
      },
      {
        target: "home-hospital-card",
        title: "2. Portal del hospital",
        body: "Si estás en piso clínico, entra aquí para registrar fallas nuevas, adjuntar foto del equipo y consultar tus casos.",
        mood: "guiding",
        focusLabel: "Enfocar portal hospital",
      },
      {
        target: "home-panel-card",
        title: "3. Panel de servicio y coordinación",
        body: "Coordinación, seguridad y técnicos revisan alertas P1, aprueban órdenes de trabajo y programan visitas desde aquí.",
        mood: "idle",
        focusLabel: "Enfocar panel de servicio",
      },
    ],
  },
  {
    match: (path) => path === "/equipo",
    steps: [
      {
        target: "identify-method",
        title: "1. Elige cómo identificar el equipo",
        body: 'Selecciona "Número de serie" si lees la placa física, o "Código o enlace QR" si copiaste la etiqueta QR.',
        mood: "guiding",
        focusLabel: "Elegir método",
      },
      {
        target: "identify-input",
        title: "2. Escribe la serie o pega el QR",
        body: "Ingresa el código exactamente como aparece en el equipo. En entorno demo puedes probar con UG2-001847.",
        mood: "guiding",
        focusLabel: "Escribir serie o QR",
      },
      {
        target: "identify-submit",
        title: "3. Abre el expediente del equipo",
        body: 'Pulsa "Buscar equipo" para validar el equipo y abrir el formulario de reporte técnico.',
        mood: "success",
        focusLabel: "Enfocar botón buscar",
      },
      {
        target: "identify-tracked",
        title: "4. Consulta reportes anteriores",
        body: "Tus reportes creados en esta pestaña quedan guardados aquí, o puedes consultar cualquiera con su UUID.",
        mood: "idle",
        focusLabel: "Ir a mis reportes",
      },
    ],
  },
  {
    match: (path) => path.startsWith("/serie/") || path.startsWith("/r/"),
    steps: [
      {
        target: "report-device",
        title: "1. Verifica los datos del equipo",
        body: "Confirma que el modelo, serie, hospital y ubicación correspondan al equipo físico que vas a reportar.",
        mood: "guiding",
      },
      {
        target: "report-description",
        title: "2. Describe la falla por escrito",
        body: "El agente automatizado razona únicamente sobre este texto: anota síntoma, impacto operativo, respaldo disponible y si hubo humo o chispas.",
        mood: "alert",
        focusLabel: "Escribir descripción",
      },
      {
        target: "report-photo",
        title: "3. Fotografía opcional para el técnico",
        body: "Puedes adjuntar una foto (sin datos de pacientes). El técnico la revisará en sitio; el agente no analiza imágenes.",
        mood: "guiding",
        focusLabel: "Adjuntar fotografía",
      },
      {
        target: "report-submit",
        title: "4. Envía el reporte y guarda tu código",
        body: "Al enviar, recibirás un folio y código de seguimiento para conversar con coordinación y ver la visita programada.",
        mood: "success",
        focusLabel: "Ir al botón enviar",
      },
    ],
  },
  {
    match: (path) => path.startsWith("/casos/"),
    steps: [
      {
        target: "tracking-summary",
        title: "1. Revisa estado, prioridad y cita",
        body: "Estas 4 tarjetas resumen si el caso sigue en triaje, si tiene escalamiento P1 de seguridad o si ya hay visita programada.",
        mood: "guiding",
      },
      {
        target: "agent-activity",
        title: "2. Sigue la actividad real del agente",
        body: "Aquí ves qué herramientas consultó el agente (catálogo, historial y borradores) y en qué punto espera validación humana.",
        mood: "guiding",
      },
      {
        target: "tracking-chat",
        title: "3. Responde preguntas de seguimiento",
        body: "Distingue los mensajes del Agente automatizado (apoyo de triaje) y de Coordinación (humano) antes de enviar más detalles.",
        mood: "alert",
        focusLabel: "Responder en chat",
      },
      {
        target: "tracking-details",
        title: "4. Conserva tu código de acceso",
        body: "Despliega esta sección si necesitas copiar el ID del caso y tu código de seguimiento para abrirlo después.",
        mood: "idle",
        focusLabel: "Ver datos de seguimiento",
      },
    ],
  },
  {
    match: (path) => path.startsWith("/panel"),
    steps: [
      {
        target: "panel-signin",
        title: "1. Elige un rol o ingresa tu token",
        body: "Selecciona el perfil de demostración (Coordinación, Técnico, Seguridad) según la operación que quieras revisar.",
        mood: "guiding",
        focusLabel: "Ir al acceso",
      },
      {
        target: "panel-filters",
        title: "2. Filtra casos críticos y prioridades",
        body: "Combina el buscador por referencia/hospital con los filtros de prioridad P1–P4 y estado para priorizar la atención.",
        mood: "guiding",
        focusLabel: "Ir a filtros",
      },
      {
        target: "agent-activity",
        title: "3. Actividad real del agente",
        body: "Comprueba si el agente sigue ejecutándose, si espera un dato del hospital o si dejó una propuesta lista para aprobar.",
        mood: "guiding",
      },
      {
        target: "case-intake",
        title: "4. Revisa triaje e información faltante",
        body: "Aquí ves el impacto operativo, si hay equipo de respaldo y qué campos aún faltan por confirmar con el hospital.",
        mood: "guiding",
      },
      {
        target: "case-analysis",
        title: "5. Valida hipótesis y análisis del agente",
        body: "Contrasta el resumen automatizado, las hipótesis técnicas y las señales de seguridad antes de aprobar acciones.",
        mood: "alert",
      },
      {
        target: "case-actions",
        title: "6. Ejecuta órdenes, aprobaciones y cierre",
        body: "Desde este panel lateral preparas la orden de trabajo, apruebas propuestas, ajustas prioridad o registras revisión P1.",
        mood: "success",
        focusLabel: "Ir a acciones",
      },
    ],
  },
];

function tipsForPath(path: string): MascotTip[] {
  if (path === "/") {
    return [
      {
        title: "Identifica el equipo en segundos",
        body: "Ingresa el número de serie o pega el enlace QR en el buscador para iniciar un reporte o revisar su historial.",
        actionLabel: "Ir al portal del hospital",
        actionTo: "/equipo",
      },
      {
        title: "Detección automática de riesgo P1",
        body: "Si describes humo, chispas o calor inusual, el sistema detiene la agenda y prioriza revisión de seguridad.",
      },
    ];
  }
  if (path === "/equipo") {
    return [
      {
        title: "Alcance del agente automatizado",
        body: "El agente tiene limitaciones de razonamiento: consulta el catálogo, revisa antecedentes y prepara borradores. Puedes seguir sus acciones reales en Actividad del agente; las visitas requieren aprobación humana.",
      },
      {
        title: "4 datos que agilizan el triaje",
        body: "Incluye síntoma concreto, impacto operativo, si cuentas con equipo de respaldo y cualquier señal de riesgo eléctrico o térmico.",
      },
      {
        title: "Fotografías para el técnico",
        body: "Las imágenes adjuntas no son analizadas por el agente automatizado; quedan disponibles para revisión directa del personal técnico.",
      },
    ];
  }
  if (path.startsWith("/serie/") || path.startsWith("/r/")) {
    return [
      {
        title: "Describe síntomas e impacto por escrito",
        body: "Detalla qué falla observas, si el equipo quedó fuera de servicio y si existe respaldo disponible en el área.",
      },
      {
        title: "Protección de datos clínicos",
        body: "Evita escribir nombres de pacientes, expedientes o CURP, y confirma que las fotografías muestren únicamente el equipo.",
      },
    ];
  }
  if (path.startsWith("/casos/")) {
    return [
      {
        title: "Quién responde en la conversación",
        body: "Distingue entre Agente automatizado (apoyo de triaje) y Coordinación (humano), quien autoriza visitas y decisiones.",
      },
      {
        title: "Protocolo en riesgos inmediatos",
        body: "Ante humo, chispas o peligro eléctrico, no esperes respuesta en línea: aplica el protocolo local y llama al 911.",
      },
    ];
  }
  if (path.startsWith("/panel")) {
    return [
      {
        title: "Prioriza desde la cola operativa",
        body: "Usa las tarjetas resumen, el filtro por prioridad P1–P4 y el buscador para localizar casos críticos o pendientes de revisión.",
      },
      {
        title: "Revisa triaje estructurado y SLA",
        body: "Dentro de cada expediente consulta la información recopilada, la tabla SLA por prioridad y la trazabilidad del agente.",
      },
    ];
  }
  return [
    {
      title: "Asistente de orientación MedService",
      body: "Puedes reportar fallas desde el portal del hospital o coordinar visitas técnicas en el panel de servicio.",
      actionLabel: "Ir al portal del hospital",
      actionTo: "/equipo",
    },
  ];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function resolveGuideSteps(path: string): GuideStep[] {
  if (typeof document === "undefined") return [];
  const entry = guideCatalog.find((item) => item.match(path));
  if (!entry) return [];
  return entry.steps.filter(
    (step) => document.querySelector(`[data-guide="${step.target}"]`) !== null,
  );
}

function readAgentStatus(): string | null {
  if (typeof document === "undefined") return null;
  return (
    document.querySelector('[data-guide="agent-activity"]')?.getAttribute("data-agent-status") ??
    null
  );
}

function liveGuidanceForAgentStatus(
  status: string | null,
  path: string,
): { target: string; title: string; body: string; mood: MascotMood; focusLabel?: string } | null {
  if (!status || status === "IDLE") return null;
  const isPanel = path.startsWith("/panel");
  switch (status) {
    case "RUNNING":
      return {
        target: "agent-activity",
        title: "Agente ejecutando herramientas",
        body: "El agente automatizado consulta catálogo, historial y borradores en este momento. Esta vista se actualiza automáticamente.",
        mood: "guiding",
      };
    case "WAITING_FOR_INFORMATION":
      return {
        target: "tracking-chat",
        title: "El agente necesita un dato tuyo",
        body: "Responde la pregunta pendiente en la conversación para que el agente retome la preparación del servicio.",
        mood: "guiding",
        focusLabel: "Responder ahora",
      };
    case "SAFETY_BLOCKED":
      return {
        target: "agent-activity",
        title: "Atención: bloqueo de seguridad P1",
        body: "El caso está escalado por seguridad. Solo personal autorizado puede continuar; ante emergencia activa el protocolo local y marca al 911.",
        mood: "alert",
      };
    case "WAITING_FOR_APPROVAL":
      return isPanel
        ? {
            target: "case-actions",
            title: "Propuesta lista para aprobar",
            body: "El agente preparó un borrador de servicio. Revisa y aprueba o rechaza la solicitud desde el panel de acciones.",
            mood: "guiding",
            focusLabel: "Revisar aprobación",
          }
        : {
            target: "agent-activity",
            title: "Propuesta esperando aprobación humana",
            body: "El borrador ya está guardado. Coordinación debe aprobar antes de confirmar la visita técnica.",
            mood: "guiding",
          };
    case "WAITING_FOR_REVIEW":
      return {
        target: "agent-activity",
        title: "Requiere revisión de coordinación",
        body: "No se ejecutarán acciones externas mientras coordinación revisa el caso.",
        mood: "alert",
      };
    case "FAILED":
      return {
        target: "agent-activity",
        title: "Ejecución incompleta del agente",
        body: "Tu reporte sigue guardado de forma segura. Coordinación debe revisar el error o reintentar el análisis.",
        mood: "alert",
      };
    case "COMPLETE":
      return {
        target: "agent-activity",
        title: "Preparación completada",
        body: "El agente terminó las consultas. Revisa el estado del servicio o confirma la recepción cuando concluya la visita.",
        mood: "success",
      };
    default:
      return null;
  }
}

type ClipAvatarProps = {
  size?: number;
  mood?: MascotMood;
  gaze?: ClipPose["gaze"];
  travel?: ClipPose["travel"];
  animated?: boolean;
  decorative?: boolean;
  className?: string;
};

export function AgentClipAvatar({
  size = 84,
  mood = "idle",
  gaze = { x: 0, y: 0 },
  travel,
  animated = false,
  decorative = true,
  className = "",
}: ClipAvatarProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pose = useRef<ClipPose>({ mood, gaze, travel, animated });
  const scene = useRef<{ update: () => void; dispose: () => void } | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [webglAvailable, setWebglAvailable] = useState(false);

  useEffect(() => {
    pose.current = { mood, gaze, travel, animated };
    scene.current?.update();
  }, [mood, gaze, travel, animated]);

  useEffect(() => {
    // Keep the initial illustration while the geometry loads or when WebGL is unavailable.
    if (!animated || typeof WebGL2RenderingContext === "undefined") return;
    setWebglAvailable(true);
    let active = true;
    void import("./clipScene")
      .then(({ mountClipScene }) => {
        if (active && canvas.current)
          scene.current = mountClipScene(canvas.current, () => pose.current, setReady);
      })
      .catch(() => {
        if (active) setReady(false);
      });
    return () => {
      active = false;
      scene.current?.dispose();
      scene.current = undefined;
    };
  }, [animated]);

  return (
    <div
      className={`mascot-stage relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: Math.round(size * 0.8), height: size }}
    >
      <div className={ready ? "mascot-3d-fallback sr-only" : "mascot-3d-fallback relative z-10"}>
        <AgentClipAvatarFallback
          size={size}
          mood={mood}
          gaze={gaze}
          animated={animated && !ready}
          decorative={decorative}
        />
      </div>
      {webglAvailable && (
        <canvas
          ref={canvas}
          aria-hidden="true"
          data-renderer={ready ? "webgl" : undefined}
          className="pointer-events-none absolute inset-0 size-full"
        />
      )}
    </div>
  );
}

function AgentClipAvatarFallback({
  size = 84,
  mood = "idle",
  gaze = { x: 0, y: 0 },
  tilt = { rx: 0, ry: 0 },
  animated = false,
  decorative = true,
}: Omit<ClipAvatarProps, "className" | "travel"> & { tilt?: { rx: number; ry: number } }) {
  const uid = useId().replace(/:/g, "");
  const metalOuterId = `clip3d-outer-${uid}`;
  const metalInnerId = `clip3d-inner-${uid}`;
  const scleraId = `clip3d-sclera-${uid}`;
  const shadowId = `clip3d-shadow-${uid}`;
  const crossShadowId = `clip3d-cross-${uid}`;

  const gx = clamp(gaze.x, -1, 1);
  const gy = clamp(gaze.y, -1, 1);
  const pupilDx = gx * 3.1;
  const pupilDy = gy * 2.7;

  const leftBrowPath =
    mood === "alert"
      ? "M25.5 27.5C30 25.2 35.8 26.8 40 29.4"
      : mood === "guiding"
        ? "M25.5 25.6C30 21.6 36.2 21.8 40.5 25.4"
        : mood === "success"
          ? "M25.5 25.4C30 22 36 22 40.2 25"
          : "M26 26.8C30.4 23.2 36 23.2 40 26.2";

  const rightBrowPath =
    mood === "alert"
      ? "M54.5 29.4C58.7 26.8 64.5 25.2 69 27.5"
      : mood === "guiding"
        ? "M54.5 26.2C58.8 23.2 64.4 23.6 68.5 27"
        : mood === "success"
          ? "M54.5 25C58.8 22 64.8 22 69 25.4"
          : "M54.5 26.2C58.5 23.2 64.1 23.2 68.5 26.8";

  // Classic tall vertical Clippy geometry:
  // Inner nested U-loop -> rises right side into tall top arch -> long left leg -> bottom U-bend -> right outer tip.
  const innerBackWire = "M42 54V74C42 82.8 48.8 89 56 89C63.2 89 69 82.8 69 74V31";
  const outerFrontWire =
    "M69 31C69 17.5 59.8 10 49.5 10C39.2 10 30 17.5 30 31V82C30 96 40.8 105 53 105C65.2 105 76 96 76 82V66";

  const width = Math.round(size * 0.8);

  return (
    <div className="mascot-stage inline-flex shrink-0 items-center justify-center">
      <div
        className="mascot-3d-body"
        style={
          animated
            ? {
                transform: `rotateX(${clamp(tilt.rx, -14, 14)}deg) rotateY(${clamp(tilt.ry, -14, 14)}deg)`,
              }
            : undefined
        }
      >
        <svg
          width={width}
          height={size}
          viewBox="0 0 96 120"
          fill="none"
          shapeRendering="geometricPrecision"
          className={`mascot-3d-model${animated ? " mascot-orbit-anim" : ""}`}
          aria-hidden={decorative ? "true" : undefined}
          role={decorative ? undefined : "img"}
        >
          {!decorative && <title>Mascota clip 3D guía de MedService</title>}
          <defs>
            <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#08111F" stopOpacity="0.34" />
              <stop offset="65%" stopColor="#08111F" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#08111F" stopOpacity="0" />
            </radialGradient>
            <linearGradient
              id={metalInnerId}
              x1="40"
              y1="28"
              x2="70"
              y2="90"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="35%" stopColor="#475569" />
              <stop offset="70%" stopColor="#1E3A8A" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
            <linearGradient
              id={metalOuterId}
              x1="28"
              y1="10"
              x2="78"
              y2="105"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="22%" stopColor="#94A3B8" />
              <stop offset="48%" stopColor="#475569" />
              <stop offset="72%" stopColor="#CBD5E1" />
              <stop offset="88%" stopColor="#3B82F6" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
            <radialGradient id={scleraId} cx="35%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="70%" stopColor="#F1F5F9" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </radialGradient>
            <filter id={crossShadowId} x="-25%" y="-15%" width="150%" height="140%">
              <feDropShadow
                dx="1.5"
                dy="2.5"
                stdDeviation="1.8"
                floodColor="#08111F"
                floodOpacity="0.32"
              />
            </filter>
          </defs>

          {/* Soft ambient ground shadow directly beneath the bottom clip bend */}
          <ellipse
            cx="53"
            cy="113"
            rx="22"
            ry="4.8"
            fill={`url(#${shadowId})`}
            className={animated ? "mascot-shadow-anim" : undefined}
          />

          <g
            data-depth-layer="clip-extrusion"
            transform="translate(3.6 2.8)"
            opacity="0.82"
          >
            <path
              d={innerBackWire}
              stroke="#0B1220"
              strokeWidth="10.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={outerFrontWire}
              stroke="#0B1220"
              strokeWidth="11.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <g
            data-depth-layer="clip-side"
            transform="translate(1.8 1.4)"
            opacity="0.88"
          >
            <path
              d={innerBackWire}
              stroke="#334155"
              strokeWidth="10.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={outerFrontWire}
              stroke="#334155"
              strokeWidth="11.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          <g className={animated ? "mascot-float-anim" : undefined}>
            {/* Inner/back loop */}
            <path
              d={innerBackWire}
              stroke="#0F172A"
              strokeWidth="10.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={innerBackWire}
              stroke={`url(#${metalInnerId})`}
              strokeWidth="8.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M42.8 55V74C42.8 81.2 48.4 86.5 55 86.5C61.2 86.5 66.5 81.5 67.2 74.5"
              stroke="#E2E8F0"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.6"
            />

            {/* Outer/front loop with 3D drop shadow */}
            <g filter={`url(#${crossShadowId})`}>
              <path
                d={outerFrontWire}
                stroke="#0F172A"
                strokeWidth="11.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={outerFrontWire}
                stroke={`url(#${metalOuterId})`}
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Soft metallic sheen along left & top tube */}
              <path
                d="M29.2 80V31C29.2 18.6 38.2 11.4 48.8 11.4C58.8 11.4 67.2 18 68 29.8"
                stroke="#E2E8F0"
                strokeWidth="3.6"
                strokeLinecap="round"
                opacity="0.52"
              />
              {/* Crisp glossy specular filament */}
              <path
                d="M28.2 76V31C28.2 19.2 37.2 11.5 47.6 11.5C53 11.5 58.2 13.8 61.6 18"
                stroke="#FFFFFF"
                strokeWidth="1.9"
                strokeLinecap="round"
                opacity="0.95"
              />
              {/* Bottom bend highlight */}
              <path
                d="M34 90C37.5 98.5 45 103 53 103C62 103 70 97.2 73.2 88"
                stroke="#FFFFFF"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.72"
              />
              {/* Cool cobalt studio rim bounce */}
              <path
                d="M76.2 68V81.5"
                stroke="#93C5FD"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.65"
              />
            </g>

            {/* Cast shadow behind eyeballs on wire */}
            <ellipse cx="37.8" cy="43" rx="10.6" ry="11.5" fill="#0F172A" opacity="0.24" />
            <ellipse cx="62" cy="43.8" rx="10.4" ry="11.3" fill="#0F172A" opacity="0.24" />

            {/* Left iconic 3D glossy eye */}
            <g>
              <ellipse
                cx="36.8"
                cy="41"
                rx="10"
                ry="11.2"
                fill={`url(#${scleraId})`}
                stroke="#64748B"
                strokeWidth="1.15"
              />
              <g transform={`translate(${pupilDx} ${pupilDy})`}>
                <circle cx="37.4" cy="41.4" r="5" fill="#1D4ED8" opacity="0.22" />
                <circle cx="37.4" cy="41.4" r="4.3" fill="#08111F" />
                <circle cx="35.6" cy="39.4" r="1.8" fill="#FFFFFF" />
                <circle cx="39.2" cy="43.2" r="0.85" fill="#FFFFFF" opacity="0.85" />
              </g>
              {animated && mood !== "alert" && (
                <ellipse
                  cx="36.8"
                  cy="41"
                  rx="10.1"
                  ry="11.3"
                  fill="#475569"
                  className="mascot-eyelid"
                  opacity="0.92"
                />
              )}
            </g>

            {/* Right iconic 3D glossy eye */}
            <g>
              <ellipse
                cx="61"
                cy="41.8"
                rx="9.8"
                ry="11"
                fill={`url(#${scleraId})`}
                stroke="#64748B"
                strokeWidth="1.15"
              />
              <g transform={`translate(${pupilDx} ${pupilDy})`}>
                <circle cx="60.4" cy="42.2" r="4.9" fill="#1D4ED8" opacity="0.22" />
                <circle cx="60.4" cy="42.2" r="4.2" fill="#08111F" />
                <circle cx="58.7" cy="40.2" r="1.75" fill="#FFFFFF" />
                <circle cx="62.1" cy="43.8" r="0.8" fill="#FFFFFF" opacity="0.85" />
              </g>
              {animated && mood !== "alert" && (
                <ellipse
                  cx="61"
                  cy="41.8"
                  rx="9.9"
                  ry="11.1"
                  fill="#475569"
                  className="mascot-eyelid"
                  opacity="0.92"
                />
              )}
            </g>

            {/* Classic dark arched eyebrows */}
            <path d={leftBrowPath} stroke="#08111F" strokeWidth="3.2" strokeLinecap="round" />
            <path d={rightBrowPath} stroke="#08111F" strokeWidth="3.2" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    </div>
  );
}

export function AgentMascotHelper({
  path,
  onNavigate,
}: {
  path: string;
  onNavigate: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [needsHelp, setNeedsHelp] = useState(false);
  const [tipState, setTipState] = useState({ path, index: 0 });
  const [tourState, setTourState] = useState({ path, index: 0 });
  const [availableSteps, setAvailableSteps] = useState<GuideStep[]>([]);
  const [agentStatus, setAgentStatus] = useState<string | null>(null);
  const [dockedCoords, setDockedCoords] = useState<{ x: number; y: number } | null>(null);
  const [customCoords, setCustomCoords] = useState<{ x: number; y: number } | null>(null);
  const [guidedCoords, setGuidedCoords] = useState<{ x: number; y: number } | null>(null);
  const [dockSide, setDockSide] = useState<DockSide>("docked");
  const [viewportWidth, setViewportWidth] = useState(1024);
  const [spotlightRect, setSpotlightRect] = useState<RectBox | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pointerOverClip, setPointerOverClip] = useState(false);
  const [focusInsideClip, setFocusInsideClip] = useState(false);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });

  const containerRef = useRef<HTMLElement>(null);
  const pausedPathRef = useRef<string | null>(null);
  const lastReactedAgentRef = useRef<string | null>(null);
  const nextRoamDelayRef = useRef(4000);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const bubbleId = useId();
  const travel = useClipRoaming({
    container: containerRef,
    dock: dockedCoords,
    enabled: !open && !tourActive && !customCoords && !isDragging,
    paused: pointerOverClip || focusInsideClip,
    startDelay: nextRoamDelayRef,
  });

  const tips = tipsForPath(path);
  const tipIndex = tipState.path === path ? tipState.index % tips.length : 0;
  const currentTip = tips[tipIndex] ?? tips[0]!;

  const tourIndex =
    tourState.path === path && availableSteps.length > 0
      ? tourState.index % availableSteps.length
      : 0;
  const baseGuideStep =
    tourActive && availableSteps.length > 0 ? (availableSteps[tourIndex] ?? null) : null;
  const liveGuide = useMemo(
    () => liveGuidanceForAgentStatus(agentStatus, path),
    [agentStatus, path],
  );
  const activeGuideStep = useMemo(
    () =>
      baseGuideStep && liveGuide && baseGuideStep.target === liveGuide.target
        ? { ...baseGuideStep, ...liveGuide }
        : baseGuideStep,
    [baseGuideStep, liveGuide],
  );

  const refreshSteps = useCallback(() => {
    const nextSteps = resolveGuideSteps(path);
    setAvailableSteps((prev) =>
      prev.length === nextSteps.length &&
      prev.every((item, i) => item.target === nextSteps[i]?.target)
        ? prev
        : nextSteps,
    );
    const nextStatus = readAgentStatus();
    setAgentStatus((prev) => (prev === nextStatus ? prev : nextStatus));
  }, [path]);

  // Hydrate desktop auto-open and observe route DOM targets & live AgentActivity status.
  useEffect(() => {
    pausedPathRef.current = null;
    lastReactedAgentRef.current = null;
    setViewportWidth(window.innerWidth);
    refreshSteps();
    try {
      const saved = readGuideSession();
      const dismissed = window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1";
      if (saved?.mode === "active" || (!saved && !dismissed && window.innerWidth >= 768)) {
        setOpen(true);
        setTourState({ path, index: saved?.path === path ? saved.index : 0 });
        setTourActive(true);
        saveGuideSession({ mode: "active", path, index: saved?.path === path ? saved.index : 0 });
      } else {
        setTourActive(false);
        setOpen(false);
      }
    } catch {
      /* sessionStorage may be unavailable */
    }
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver((records) => {
      const ownNode = containerRef.current;
      const relevant = records.some((record) => {
        const node = record.target as Node | null;
        if (!node) return false;
        if (ownNode && ownNode.contains(node)) return false;
        if (node instanceof Element && node.classList.contains("guide-spotlight")) return false;
        return true;
      });
      if (relevant) refreshSteps();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-agent-status"],
    });
    return () => observer.disconnect();
  }, [path, refreshSteps]);

  // Proactive guided mode by default on desktop when route targets mount.
  useEffect(() => {
    if (!open || availableSteps.length === 0 || pausedPathRef.current === path) return;
    try {
      const dismissed = window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1";
      const saved = readGuideSession();
      if (
        !dismissed &&
        (saved?.mode === "active" || (!saved && window.innerWidth >= 768)) &&
        !tourActive
      ) {
        setTourState({ path, index: 0 });
        setTourActive(true);
      }
    } catch {
      /* ignore */
    }
  }, [path, availableSteps, open, tourActive]);

  useEffect(() => {
    if (tourActive && tourState.path === path)
      saveGuideSession({ mode: "active", path, index: tourState.index });
  }, [tourActive, tourState, path]);

  // Automatically glide the 3D clip to the actionable step when AgentActivity changes state.
  useEffect(() => {
    if (!tourActive || !liveGuide || availableSteps.length === 0) return;
    const reactionKey = `${path}:${agentStatus}`;
    if (lastReactedAgentRef.current === reactionKey) return;
    const targetIdx = availableSteps.findIndex((step) => step.target === liveGuide.target);
    if (targetIdx !== -1) {
      lastReactedAgentRef.current = reactionKey;
      setTourState({ path, index: targetIdx });
    }
  }, [tourActive, liveGuide, availableSteps, path, agentStatus]);

  // Keep docked and custom coordinates clamped inside viewport across opens, resizes, and rotations.
  useEffect(() => {
    function syncBounds() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewportWidth(vw);
      const compact = vw < 640;
      const box = containerRef.current?.getBoundingClientRect();
      const fallbackW = open ? Math.min(336, vw - 24) : compact ? 66 : 80;
      const fallbackH = open ? 320 : compact ? 76 : 94;
      const boxW = box?.width && box.width > 40 ? box.width : fallbackW;
      const boxH = box?.height && box.height > 40 ? box.height : fallbackH;
      setDockedCoords({
        x: clamp(vw - boxW - 16, 12, Math.max(12, vw - boxW - 12)),
        y: clamp(vh - boxH - 16, 72, Math.max(72, vh - boxH - 12)),
      });
      setCustomCoords((prev) =>
        prev
          ? {
              x: clamp(prev.x, 12, Math.max(12, vw - boxW - 12)),
              y: clamp(prev.y, 72, Math.max(72, vh - boxH - 12)),
            }
          : null,
      );
    }
    syncBounds();
    window.addEventListener("resize", syncBounds, { passive: true });
    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      resizeObserver = new ResizeObserver(syncBounds);
      resizeObserver.observe(containerRef.current);
    }
    return () => {
      window.removeEventListener("resize", syncBounds);
      resizeObserver?.disconnect();
    };
  }, [open, tourActive]);

  // Track the cursor when the guide is not pointing to a step.
  useEffect(() => {
    if (tourActive) return;
    let rafId = 0;
    function onPointerMove(event: PointerEvent) {
      if (dragRef.current) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = containerRef.current?.querySelector(".mascot-trigger");
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const factor = Math.min(dist / 100, 1) * Math.min(1, 360 / dist);
        const nx = (dx / dist) * factor;
        const ny = (dy / dist) * factor;
        setGaze({ x: nx, y: ny });
      });
    }
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [tourActive]);

  // Scroll target into view when guided step changes.
  useEffect(() => {
    if (!activeGuideStep) {
      setSpotlightRect(null);
      setGuidedCoords(null);
      setDockSide("docked");
      return;
    }
    const targetEl = document.querySelector<HTMLElement>(
      `[data-guide="${activeGuideStep.target}"]`,
    );
    if (!targetEl) {
      setSpotlightRect(null);
      setGuidedCoords(null);
      setDockSide("docked");
      return;
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const isMobile = window.innerWidth < 768;
    targetEl.scrollIntoView?.({
      behavior: reducedMotion ? "auto" : "smooth",
      block: isMobile ? "start" : "center",
    });
  }, [activeGuideStep]);

  // Keep spotlight ring & smart non-overlapping mascot position synced on scroll/resize.
  useEffect(() => {
    if (!activeGuideStep) return;
    let rafId = 0;

    function updatePosition() {
      const targetEl = document.querySelector<HTMLElement>(
        `[data-guide="${activeGuideStep!.target}"]`,
      );
      if (!targetEl) {
        setSpotlightRect(null);
        return;
      }
      const rect = targetEl.getBoundingClientRect();
      setSpotlightRect({
        top: rect.top - 6,
        left: rect.left - 6,
        width: Math.max(rect.width + 12, 24),
        height: Math.max(rect.height + 12, 24),
      });

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const box = containerRef.current?.getBoundingClientRect();
      const boxW = box?.width && box.width > 80 ? box.width : Math.min(336, vw - 24);
      const boxH = box?.height && box.height > 80 ? box.height : 310;
      const margin = 12;
      const topSafe = 74;

      let nextX = vw - boxW - margin;
      let nextY = vh - boxH - margin;
      let nextSide: DockSide = "docked";

      if (vw < 768) {
        nextX = (vw - boxW) / 2;
        const targetCenterY = rect.top + rect.height / 2;
        if (rect.height > 0 && targetCenterY > vh * 0.55 && rect.top - topSafe >= boxH + 16) {
          nextY = topSafe;
          nextSide = "top";
        } else {
          nextY = vh - boxH - margin;
          nextSide = "bottom";
        }
      } else if (rect.width > 0 || rect.height > 0) {
        if (vw - rect.right >= boxW + 24) {
          nextX = rect.right + 16;
          nextY = rect.top + rect.height / 2 - boxH / 2;
          nextSide = "right";
        } else if (rect.left >= boxW + 24) {
          nextX = rect.left - boxW - 16;
          nextY = rect.top + rect.height / 2 - boxH / 2;
          nextSide = "left";
        } else if (vh - rect.bottom >= boxH + 24) {
          nextX = rect.left + rect.width / 2 - boxW / 2;
          nextY = rect.bottom + 16;
          nextSide = "bottom";
        } else {
          nextX = rect.left + rect.width / 2 - boxW / 2;
          nextY = rect.top - boxH - 16;
          nextSide = "top";
        }
      }

      const clampedX = clamp(nextX, margin, Math.max(margin, vw - boxW - margin));
      const clampedY = clamp(nextY, topSafe, Math.max(topSafe, vh - boxH - margin));
      setGuidedCoords({ x: clampedX, y: clampedY });
      setDockSide(nextSide);

      const mascotCx = nextSide === "right" ? clampedX + 40 : clampedX + boxW - 40;
      const mascotCy = clampedY + boxH - 54;
      const targetCx = rect.left + rect.width / 2;
      const targetCy = rect.top + rect.height / 2;
      const dx = targetCx - mascotCx;
      const dy = targetCy - mascotCy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = clamp(dx / dist, -1, 1);
      const ny = clamp(dy / dist, -1, 1);
      setGaze({ x: nx, y: ny });
    }

    const scheduleUpdate = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updatePosition);
    };

    updatePosition();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [activeGuideStep]);

  // Follow user focus automatically during guided mode.
  useEffect(() => {
    if (!tourActive || availableSteps.length === 0) return;
    function onFocusIn(event: FocusEvent) {
      const target = event.target as HTMLElement | null;
      const guideAncestor = target?.closest?.("[data-guide]");
      const guideKey = guideAncestor?.getAttribute("data-guide");
      if (!guideKey) return;
      const matchedIndex = availableSteps.findIndex((step) => step.target === guideKey);
      if (matchedIndex !== -1) {
        setTourState({ path, index: matchedIndex });
      }
    }
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [tourActive, availableSteps, path]);

  // Keyboard Escape dismissal.
  useEffect(() => {
    if (!open && !tourActive) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        saveGuideSession({ mode: "paused", path, index: tourIndex });
        pausedPathRef.current = path;
        setTourActive(false);
        setOpen(false);
        setFocusInsideClip(false);
        setPointerOverClip(false);
        try {
          window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, tourActive, path, tourIndex]);

  function dismiss() {
    saveGuideSession({ mode: "paused", path, index: tourIndex });
    pausedPathRef.current = path;
    setTourActive(false);
    setOpen(false);
    setFocusInsideClip(false);
    setPointerOverClip(false);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function startRoaming() {
    nextRoamDelayRef.current = 650;
    setCustomCoords(null);
    dismiss();
  }

  function pauseTour() {
    saveGuideSession({ mode: "paused", path, index: tourIndex });
    pausedPathRef.current = path;
    setTourActive(false);
  }

  function toggleOpen() {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (open) {
      dismiss();
      return;
    }
    pausedPathRef.current = null;
    saveGuideSession({ mode: "active", path, index: tourIndex });
    try {
      window.sessionStorage.removeItem(DISMISS_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    refreshSteps();
    setOpen(true);
    const steps = resolveGuideSteps(path);
    if (steps.length > 0) {
      setCustomCoords(null);
      setTourState({ path, index: 0 });
      setTourActive(true);
    }
  }

  function startTour() {
    saveGuideSession({ mode: "active", path, index: 0 });
    pausedPathRef.current = null;
    refreshSteps();
    setCustomCoords(null);
    setOpen(true);
    setTourState({ path, index: 0 });
    setTourActive(true);
  }

  function focusActiveTarget() {
    if (!activeGuideStep) return;
    const container = document.querySelector<HTMLElement>(
      `[data-guide="${activeGuideStep.target}"]`,
    );
    if (!container) return;
    const focusable = container.matches("input, select, textarea, button, a[href]")
      ? container
      : container.querySelector<HTMLElement>("input, select, textarea, button, a[href]");
    focusable?.focus();
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    setPointerOverClip(true);
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origX: box.left,
      origY: box.top,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      setIsDragging(true);
      containerRef.current?.style.removeProperty("translate");
      if (tourActive) {
        pausedPathRef.current = path;
        setTourActive(false);
      }
    }
    if (!drag.moved) return;
    const box = containerRef.current?.getBoundingClientRect();
    const boxW = box?.width || 160;
    const boxH = box?.height || 64;
    const nextX = clamp(drag.origX + dx, 12, window.innerWidth - boxW - 12);
    const nextY = clamp(drag.origY + dy, 72, window.innerHeight - boxH - 12);
    setCustomCoords({ x: nextX, y: nextY });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    setPointerOverClip(false);
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved && event.type === "pointerup") {
      suppressClickRef.current = true;
    }
    dragRef.current = null;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  const activeCoords = tourActive && guidedCoords ? guidedCoords : (customCoords ?? dockedCoords);
  const mood: MascotMood = activeGuideStep?.mood ?? (tourActive ? "guiding" : "idle");
  const alignStart = tourActive && dockSide === "right";
  const isCompact = viewportWidth < 640;

  return (
    <>
      {tourActive && spotlightRect && (
        <div
          aria-hidden="true"
          className="guide-spotlight pointer-events-none fixed z-30 rounded-2xl border-2 border-brand-cobalt bg-brand-cobalt/5 dark:border-blue-400 dark:bg-blue-500/10"
          style={{
            top: `${spotlightRect.top}px`,
            left: `${spotlightRect.left}px`,
            width: `${spotlightRect.width}px`,
            height: `${spotlightRect.height}px`,
          }}
        />
      )}

      <aside
        ref={containerRef}
        aria-label="Asistente guía MedService"
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          setPointerOverClip(true);
        }}
        onPointerLeave={() => setPointerOverClip(false)}
        onFocus={() => setFocusInsideClip(true)}
        onBlur={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            setFocusInsideClip(false);
          }
        }}
        style={
          activeCoords
            ? {
                left: 0,
                top: 0,
                transform: `translate3d(${activeCoords.x}px, ${activeCoords.y}px, 0)`,
              }
            : undefined
        }
        className={`fixed z-40 flex max-w-[calc(100vw-1.5rem)] flex-col gap-2.5 ${
          alignStart ? "items-start" : "items-end"
        } ${activeCoords ? "" : "right-4 bottom-4 sm:right-6 sm:bottom-6"} ${
          isDragging || tourActive ? "" : "mascot-glide"
        }`}
      >
        {open && (
          <div
            id={bubbleId}
            role="region"
            aria-label="Recomendaciones del agente guía"
            className="relative w-[min(21rem,calc(100vw-1.5rem))] max-w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/15 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/50"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-lg font-bold text-brand-navy dark:text-slate-100">
                  Agente guía
                </span>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-brand-cobalt dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  {activeGuideStep ? "Guía interactiva" : "Apoyo orientativo"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={startRoaming}
                  aria-label="Recorrer la pantalla"
                  title="Recorrer la pantalla"
                  className="inline-flex size-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-brand-navy motion-reduce:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Move size={15} aria-hidden="true" />
                </button>
                {customCoords && !tourActive && (
                  <button
                    type="button"
                    onClick={() => setCustomCoords(null)}
                    aria-label="Regresar a la esquina"
                    title="Regresar a la esquina"
                    className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-navy dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Cerrar asistente guía"
                  className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-navy dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {activeGuideStep ? (
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    <span className="font-mono">
                      Paso {tourIndex + 1} de {availableSteps.length}
                    </span>
                    <span>{Math.round(((tourIndex + 1) / availableSteps.length) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-brand-cobalt transition-all dark:bg-blue-500"
                      style={{ width: `${((tourIndex + 1) / availableSteps.length) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-brand-navy dark:text-slate-100">
                    {activeGuideStep.title}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {activeGuideStep.body}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {activeGuideStep.focusLabel ? (
                    <button
                      type="button"
                      onClick={focusActiveTarget}
                      className="text-link inline-flex items-center gap-1 text-xs"
                    >
                      <Crosshair size={13} aria-hidden="true" /> {activeGuideStep.focusLabel}
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={tourIndex === 0}
                      onClick={() => setTourState({ path, index: Math.max(0, tourIndex - 1) })}
                      aria-label="Paso anterior"
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-surface-studio text-brand-navy transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (tourIndex + 1 >= availableSteps.length) {
                          focusActiveTarget();
                          setNeedsHelp(true);
                        } else {
                          setTourState({ path, index: tourIndex + 1 });
                        }
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-cobalt px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-brand-cobalt-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      {tourIndex + 1 >= availableSteps.length
                        ? "Continuar con esta acción"
                        : "Siguiente"}
                      <ChevronRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={pauseTour}
                    className="text-xs font-medium text-slate-600 hover:text-brand-navy hover:underline dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    Pausar guía
                  </button>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Esc para cerrar
                  </span>
                </div>
                {needsHelp && (
                  <p role="status" className="text-xs text-slate-700 dark:text-slate-300">
                    La guía sigue activa. Completa la acción señalada; te acompañaré también en la
                    siguiente pantalla.
                  </p>
                )}
                {path.startsWith("/casos/") && (
                  <div className="space-y-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800 dark:text-slate-300">
                    <p>
                      ¿El resultado y la orientación cubren lo que necesitabas? Confirmarlo termina
                      solo la guía, no cierra el caso técnico.
                    </p>
                    <button
                      type="button"
                      className="text-link mr-3"
                      onClick={() => {
                        dismiss();
                        saveGuideSession({ mode: "satisfied", path, index: tourIndex });
                      }}
                    >
                      Sí, estoy satisfecho
                    </button>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        setNeedsHelp(true);
                        const index = availableSteps.findIndex((s) => s.target === "tracking-chat");
                        if (index >= 0) setTourState({ path, index });
                      }}
                    >
                      Necesito más ayuda
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-bold text-brand-navy dark:text-slate-100">
                    {currentTip.title}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {currentTip.body}
                  </p>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                  {currentTip.actionLabel && currentTip.actionTo ? (
                    <button
                      type="button"
                      className="text-link inline-flex items-center gap-1 text-xs"
                      onClick={() => onNavigate(currentTip.actionTo!)}
                    >
                      {currentTip.actionLabel} <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {tipIndex + 1} / {tips.length}
                    </span>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {availableSteps.length > 0 && (
                      <button
                        type="button"
                        onClick={startTour}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-cobalt px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-brand-cobalt-hover dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <Compass size={13} aria-hidden="true" /> Guiarme paso a paso
                      </button>
                    )}

                    {tips.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setTipState({ path, index: (tipIndex + 1) % tips.length })}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-surface-studio px-2.5 py-1 text-xs font-semibold text-brand-navy transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        Siguiente consejo <ChevronRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Arrastra el clip para moverlo · validación por personal biomédico
                </p>
              </>
            )}

            <span
              aria-hidden="true"
              className={`absolute -bottom-2 size-3.5 rotate-45 border-r border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 ${
                alignStart ? "left-8" : "right-8"
              }`}
            />
          </div>
        )}

        <button
          type="button"
          onClick={toggleOpen}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-expanded={open}
          aria-controls={bubbleId}
          aria-label={open ? "Ocultar agente guía" : "Abrir agente guía"}
          className="mascot-trigger mascot-drag-handle relative inline-flex items-center justify-center rounded-2xl bg-transparent p-1 focus-visible:outline-2 focus-visible:outline-brand-cobalt dark:focus-visible:outline-blue-400"
        >
          <AgentClipAvatar
            size={isCompact ? 62 : 84}
            mood={mood}
            gaze={gaze}
            travel={travel}
            animated
            decorative
          />
        </button>
      </aside>
    </>
  );
}
