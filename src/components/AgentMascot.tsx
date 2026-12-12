import {
  useCallback,
  useEffect,
  useId,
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
  GripHorizontal,
  RotateCcw,
  X,
} from "lucide-react";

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
        target: "tracking-chat",
        title: "2. Responde preguntas de seguimiento",
        body: "Distingue los mensajes del Agente automatizado (apoyo de triaje) y de Coordinación (humano) antes de enviar más detalles.",
        mood: "alert",
        focusLabel: "Responder en chat",
      },
      {
        target: "tracking-details",
        title: "3. Conserva tu código de acceso",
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
        target: "case-intake",
        title: "3. Revisa triaje e información faltante",
        body: "Aquí ves el impacto operativo, si hay equipo de respaldo y qué campos aún faltan por confirmar con el hospital.",
        mood: "guiding",
      },
      {
        target: "case-analysis",
        title: "4. Valida hipótesis y análisis del agente",
        body: "Contrasta el resumen automatizado, las hipótesis técnicas y las señales de seguridad antes de aprobar acciones.",
        mood: "alert",
      },
      {
        target: "case-actions",
        title: "5. Ejecuta órdenes, aprobaciones y cierre",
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

export function AgentClipAvatar({
  size = 64,
  mood = "idle",
  gaze = { x: 0, y: 0 },
  tilt = { rx: 0, ry: 0 },
  animated = false,
  decorative = true,
  className = "",
}: {
  size?: number;
  mood?: MascotMood;
  gaze?: { x: number; y: number };
  tilt?: { rx: number; ry: number };
  animated?: boolean;
  decorative?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const cardGradId = `clip3d-card-${uid}`;
  const cardEdgeId = `clip3d-edge-${uid}`;
  const metalBodyId = `clip3d-metal-${uid}`;
  const metalBackId = `clip3d-back-${uid}`;
  const scleraId = `clip3d-sclera-${uid}`;
  const shadowId = `clip3d-shadow-${uid}`;
  const crossShadowId = `clip3d-cross-${uid}`;

  const gx = clamp(gaze.x, -1, 1);
  const gy = clamp(gaze.y, -1, 1);
  const pupilDx = gx * 2.8;
  const pupilDy = gy * 2.4;

  const statusColor =
    mood === "alert"
      ? "#D97706"
      : mood === "success"
        ? "#059669"
        : mood === "guiding"
          ? "#1D4ED8"
          : "#003B8E";

  const leftBrowPath =
    mood === "alert"
      ? "M24.5 23.5C28.2 21.8 33.4 23.2 37.2 25.4"
      : mood === "guiding"
        ? "M24.5 21.6C28.4 18.2 33.6 18.4 37.5 21.4"
        : mood === "success"
          ? "M24.5 21.5C28.2 18.5 33.5 18.5 37.2 21.2"
          : "M24.8 22.8C28.5 19.8 33.5 19.8 37.2 22.4";

  const rightBrowPath =
    mood === "alert"
      ? "M47.8 25.4C51.6 23.2 56.8 21.8 60.5 23.5"
      : mood === "guiding"
        ? "M47.8 22.4C51.4 19.8 56.4 20.2 59.8 23.2"
        : mood === "success"
          ? "M47.8 21.2C51.5 18.5 56.8 18.5 60.5 21.5"
          : "M47.8 22.4C51.5 19.8 56.5 19.8 60.2 22.8";

  const backWire =
    "M40 54.5V29C40 23.6 43.9 19.8 48.5 19.8C53.2 19.8 56.8 23.8 56.8 29.4V57.2C56.8 65.8 50.1 72 42.2 72C34.4 72 28 65.8 28 57.2V24.8";
  const frontWire = "M28 53.5V24.8C28 15.6 35.1 9 43.8 9C52.6 9 59.8 15.6 59.8 24.8V50.2";

  return (
    <div className={`mascot-stage inline-flex shrink-0 items-center justify-center ${className}`}>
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
          width={size}
          height={size}
          viewBox="0 0 92 92"
          fill="none"
          aria-hidden={decorative ? "true" : undefined}
          role={decorative ? undefined : "img"}
        >
          {!decorative && <title>Mascota 3D guía del agente MedService</title>}
          <defs>
            <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#08111F" stopOpacity="0.3" />
              <stop offset="68%" stopColor="#08111F" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#08111F" stopOpacity="0" />
            </radialGradient>
            <linearGradient
              id={cardGradId}
              x1="12"
              y1="26"
              x2="78"
              y2="82"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#F8FAFC" />
              <stop offset="100%" stopColor="#E2E8F0" />
            </linearGradient>
            <linearGradient
              id={cardEdgeId}
              x1="12"
              y1="74"
              x2="78"
              y2="84"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
            <linearGradient
              id={metalBackId}
              x1="28"
              y1="18"
              x2="58"
              y2="72"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#3B6CC4" />
              <stop offset="50%" stopColor="#0D3475" />
              <stop offset="100%" stopColor="#071B3E" />
            </linearGradient>
            <linearGradient
              id={metalBodyId}
              x1="25"
              y1="9"
              x2="63"
              y2="56"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#9AC0FF" />
              <stop offset="28%" stopColor="#1E63DB" />
              <stop offset="60%" stopColor="#003B8E" />
              <stop offset="86%" stopColor="#0B2147" />
              <stop offset="100%" stopColor="#4277D6" />
            </linearGradient>
            <radialGradient id={scleraId} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="68%" stopColor="#F1F5F9" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </radialGradient>
            <filter id={crossShadowId} x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow
                dx="1.2"
                dy="2"
                stdDeviation="1.4"
                floodColor="#08111F"
                floodOpacity="0.45"
              />
            </filter>
          </defs>

          {/* Ground shadow */}
          <ellipse
            cx="47"
            cy="83"
            rx="27"
            ry="6.5"
            fill={`url(#${shadowId})`}
            className={animated ? "mascot-shadow-anim" : undefined}
          />

          {/* 3D Clinical Glass Chart Pedestal */}
          <g>
            <path
              d="M13 38.5L70 25.5L81 69.5L22 83.5L13 38.5Z"
              fill={`url(#${cardEdgeId})`}
              opacity="0.7"
            />
            <path
              d="M12 36L69 23L80 67L21 81L12 36Z"
              fill={`url(#${cardGradId})`}
              stroke="#CBD5E1"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Beveled top rim */}
            <path
              d="M13.5 36.2L68.5 23.6"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Faint chart grid lines */}
            <path d="M16.5 46.5L71 34" stroke="#E2E8F0" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M18 54.5L73 42" stroke="#E2E8F0" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M19.5 62.5L75 50" stroke="#E2E8F0" strokeWidth="1.1" strokeLinecap="round" />
            {/* Biomedical ECG trace */}
            <path
              d="M21 71.5L36 68L40 61L45 72.5L49.5 63.5L53.5 66L73 61"
              stroke="#D91E2A"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Status indicator dot on chart */}
            <circle cx="64.5" cy="30.5" r="3" fill={statusColor} stroke="#FFFFFF" strokeWidth="1" />
          </g>

          {/* 3D Volumetric Paperclip Character */}
          <g className={animated ? "mascot-float-anim" : undefined}>
            {/* Back strand: dark rim + metallic fill + subtle highlight */}
            <path
              d={backWire}
              stroke="#061329"
              strokeWidth="11.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={backWire}
              stroke={`url(#${metalBackId})`}
              strokeWidth="9.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M40.6 52V29C40.6 24.4 44.1 21 48.2 21C52.1 21 55.2 24.1 55.4 28.6"
              stroke="#93C5FD"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.55"
            />

            {/* Crossing cast shadow where front strand overlaps */}
            <g filter={`url(#${crossShadowId})`}>
              {/* Front strand: deep ambient edge -> metallic body -> soft reflection -> glossy white specular */}
              <path
                d={frontWire}
                stroke="#061329"
                strokeWidth="12.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={frontWire}
                stroke={`url(#${metalBodyId})`}
                strokeWidth="10.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M27.2 51V24.8C27.2 16.5 34.4 10 43.2 10C51.2 10 58 15.6 58.6 24.2V48.5"
                stroke="#C7DEFF"
                strokeWidth="4.2"
                strokeLinecap="round"
                opacity="0.38"
              />
              <path
                d="M26.5 48V24.8C26.5 16.8 33.8 10.2 42.5 10.2C47.5 10.2 52.1 12.4 55.2 16.1"
                stroke="#FFFFFF"
                strokeWidth="2.0"
                strokeLinecap="round"
                opacity="0.92"
              />
              <path
                d="M59.8 28V48.5"
                stroke="#7DD3FC"
                strokeWidth="1.2"
                strokeLinecap="round"
                opacity="0.45"
              />
            </g>

            {/* Cast shadow behind eyeballs */}
            <ellipse cx="32.5" cy="33.5" rx="8.2" ry="8.4" fill="#061329" opacity="0.28" />
            <ellipse cx="52.5" cy="34.2" rx="8" ry="8.2" fill="#061329" opacity="0.28" />

            {/* Left 3D glossy eye */}
            <g>
              <ellipse
                cx="31.5"
                cy="31.5"
                rx="7.6"
                ry="8.5"
                fill={`url(#${scleraId})`}
                stroke="#64748B"
                strokeWidth="1"
              />
              <g transform={`translate(${pupilDx} ${pupilDy})`}>
                <circle cx="32.2" cy="31.8" r="4.1" fill="#1D4ED8" opacity="0.28" />
                <circle cx="32.2" cy="31.8" r="3.4" fill="#08111F" />
                <circle cx="30.9" cy="30.2" r="1.45" fill="#FFFFFF" />
                <circle cx="33.5" cy="33.2" r="0.65" fill="#FFFFFF" opacity="0.85" />
              </g>
              {animated && mood !== "alert" && (
                <ellipse
                  cx="31.5"
                  cy="31.5"
                  rx="7.7"
                  ry="8.6"
                  fill="#0B244E"
                  className="mascot-eyelid"
                  opacity="0.95"
                />
              )}
            </g>

            {/* Right 3D glossy eye */}
            <g>
              <ellipse
                cx="52"
                cy="32"
                rx="7.4"
                ry="8.3"
                fill={`url(#${scleraId})`}
                stroke="#64748B"
                strokeWidth="1"
              />
              <g transform={`translate(${pupilDx} ${pupilDy})`}>
                <circle cx="51.4" cy="32.3" r="4" fill="#1D4ED8" opacity="0.28" />
                <circle cx="51.4" cy="32.3" r="3.3" fill="#08111F" />
                <circle cx="50.2" cy="30.7" r="1.4" fill="#FFFFFF" />
                <circle cx="52.7" cy="33.6" r="0.65" fill="#FFFFFF" opacity="0.85" />
              </g>
              {animated && mood !== "alert" && (
                <ellipse
                  cx="52"
                  cy="32"
                  rx="7.5"
                  ry="8.4"
                  fill="#0B244E"
                  className="mascot-eyelid"
                  opacity="0.95"
                />
              )}
            </g>

            {/* Expressive eyebrows */}
            <path d={leftBrowPath} stroke="#08111F" strokeWidth="2.8" strokeLinecap="round" />
            <path d={rightBrowPath} stroke="#08111F" strokeWidth="2.8" strokeLinecap="round" />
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
  const [tipState, setTipState] = useState({ path, index: 0 });
  const [tourState, setTourState] = useState({ path, index: 0 });
  const [availableSteps, setAvailableSteps] = useState<GuideStep[]>([]);
  const [customCoords, setCustomCoords] = useState<{ x: number; y: number } | null>(null);
  const [guidedCoords, setGuidedCoords] = useState<{ x: number; y: number } | null>(null);
  const [spotlightRect, setSpotlightRect] = useState<RectBox | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const containerRef = useRef<HTMLElement>(null);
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

  const tips = tipsForPath(path);
  const tipIndex = tipState.path === path ? tipState.index % tips.length : 0;
  const currentTip = tips[tipIndex] ?? tips[0]!;

  const tourIndex =
    tourState.path === path && availableSteps.length > 0
      ? tourState.index % availableSteps.length
      : 0;
  const activeGuideStep =
    tourActive && availableSteps.length > 0 ? (availableSteps[tourIndex] ?? null) : null;

  const refreshSteps = useCallback(() => {
    setAvailableSteps(resolveGuideSteps(path));
  }, [path]);

  // Hydrate desktop auto-open and observe route DOM targets safely on client.
  useEffect(() => {
    refreshSteps();
    try {
      const dismissed = window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1";
      if (!dismissed && window.innerWidth >= 768) {
        setOpen(true);
      }
    } catch {
      /* sessionStorage may be unavailable */
    }
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      refreshSteps();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [path, refreshSteps]);

  // Track cursor gaze & 3D tilt when in free mode.
  useEffect(() => {
    if (tourActive) return;
    let rafId = 0;
    function onPointerMove(event: PointerEvent) {
      if (dragRef.current) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width - 36;
        const cy = rect.top + rect.height - 32;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const factor = Math.min(dist / 260, 1);
        const nx = (dx / dist) * factor;
        const ny = (dy / dist) * factor;
        setGaze({ x: nx, y: ny });
        setTilt({ rx: -ny * 9, ry: nx * 11 });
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
      return;
    }
    const targetEl = document.querySelector<HTMLElement>(
      `[data-guide="${activeGuideStep.target}"]`,
    );
    if (!targetEl) {
      setSpotlightRect(null);
      setGuidedCoords(null);
      return;
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    targetEl.scrollIntoView?.({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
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
      const boxW = box?.width && box.width > 80 ? box.width : 336;
      const boxH = box?.height && box.height > 80 ? box.height : 310;
      const margin = 14;
      const topSafe = 74;

      let nextX = vw - boxW - margin;
      let nextY = vh - boxH - margin;

      if (rect.width > 0 || rect.height > 0) {
        if (vw - rect.right >= boxW + 24) {
          nextX = rect.right + 16;
          nextY = rect.top + rect.height / 2 - boxH / 2;
        } else if (rect.left >= boxW + 24) {
          nextX = rect.left - boxW - 16;
          nextY = rect.top + rect.height / 2 - boxH / 2;
        } else if (vh - rect.bottom >= boxH + 24) {
          nextX = rect.left + rect.width / 2 - boxW / 2;
          nextY = rect.bottom + 16;
        } else {
          nextX = rect.left + rect.width / 2 - boxW / 2;
          nextY = rect.top - boxH - 16;
        }
      }

      const clampedX = clamp(nextX, margin, Math.max(margin, vw - boxW - margin));
      const clampedY = clamp(nextY, topSafe, Math.max(topSafe, vh - boxH - margin));
      setGuidedCoords({ x: clampedX, y: clampedY });

      const mascotCx = clampedX + boxW - 44;
      const mascotCy = clampedY + boxH - 36;
      const targetCx = rect.left + rect.width / 2;
      const targetCy = rect.top + rect.height / 2;
      const dx = targetCx - mascotCx;
      const dy = targetCy - mascotCy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = clamp(dx / dist, -1, 1);
      const ny = clamp(dy / dist, -1, 1);
      setGaze({ x: nx, y: ny });
      setTilt({ rx: -ny * 8, ry: nx * 10 });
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
        setTourActive(false);
        setOpen(false);
        try {
          window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, tourActive]);

  function dismiss() {
    setTourActive(false);
    setOpen(false);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function toggleOpen() {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setOpen((prev) => {
      const next = !prev;
      if (!next) setTourActive(false);
      try {
        if (next) window.sessionStorage.removeItem(DISMISS_STORAGE_KEY);
        else window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function startTour() {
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
      if (tourActive) setTourActive(false);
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
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      suppressClickRef.current = true;
    }
    dragRef.current = null;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  const activeCoords = tourActive && guidedCoords ? guidedCoords : customCoords;
  const mood: MascotMood = activeGuideStep?.mood ?? (tourActive ? "guiding" : "idle");

  return (
    <>
      {tourActive && spotlightRect && (
        <div
          aria-hidden="true"
          className="guide-spotlight pointer-events-none fixed z-30 rounded-2xl border-2 border-brand-cobalt bg-brand-cobalt/5"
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
        style={
          activeCoords
            ? {
                left: 0,
                top: 0,
                transform: `translate3d(${activeCoords.x}px, ${activeCoords.y}px, 0)`,
              }
            : undefined
        }
        className={`fixed z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2.5 ${
          activeCoords ? "" : "right-4 bottom-4 sm:right-6 sm:bottom-6"
        } ${isDragging ? "" : "mascot-glide"}`}
      >
        {open && (
          <div
            id={bubbleId}
            role="region"
            aria-label="Recomendaciones del agente guía"
            className="relative w-84 max-w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/15"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-lg font-bold text-brand-navy">Agente guía</span>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-brand-cobalt">
                  {activeGuideStep ? "Guía interactiva" : "Apoyo orientativo"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {customCoords && !tourActive && (
                  <button
                    type="button"
                    onClick={() => setCustomCoords(null)}
                    aria-label="Regresar a la esquina"
                    title="Regresar a la esquina"
                    className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-navy"
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Cerrar asistente guía"
                  className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-navy"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {activeGuideStep ? (
              <div className="mt-3 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span className="font-mono">
                      Paso {tourIndex + 1} de {availableSteps.length}
                    </span>
                    <span>{Math.round(((tourIndex + 1) / availableSteps.length) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-brand-cobalt transition-all"
                      style={{ width: `${((tourIndex + 1) / availableSteps.length) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-brand-navy">{activeGuideStep.title}</p>
                  <p className="text-xs leading-relaxed text-slate-700">{activeGuideStep.body}</p>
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
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-surface-studio text-brand-navy transition-colors hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ChevronLeft size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (tourIndex + 1 >= availableSteps.length) {
                          setTourActive(false);
                        } else {
                          setTourState({ path, index: tourIndex + 1 });
                        }
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-cobalt px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-brand-cobalt-hover"
                    >
                      {tourIndex + 1 >= availableSteps.length ? "Finalizar" : "Siguiente"}
                      <ChevronRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => setTourActive(false)}
                    className="text-xs font-medium text-slate-600 hover:text-brand-navy hover:underline"
                  >
                    Salir de guía
                  </button>
                  <span className="text-[11px] text-slate-500">Esc para cerrar</span>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-bold text-brand-navy">{currentTip.title}</p>
                  <p className="text-xs leading-relaxed text-slate-700">{currentTip.body}</p>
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
                    <span className="font-mono text-[11px] text-slate-500">
                      {tipIndex + 1} / {tips.length}
                    </span>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {availableSteps.length > 0 && (
                      <button
                        type="button"
                        onClick={startTour}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-cobalt px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-brand-cobalt-hover"
                      >
                        <Compass size={13} aria-hidden="true" /> Guiarme paso a paso
                      </button>
                    )}

                    {tips.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setTipState({ path, index: (tipIndex + 1) % tips.length })}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-surface-studio px-2.5 py-1 text-xs font-semibold text-brand-navy transition-colors hover:bg-slate-100"
                      >
                        Siguiente consejo <ChevronRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                  Arrastra el clip para moverlo · validación por personal biomédico
                </p>
              </>
            )}

            <span
              aria-hidden="true"
              className="absolute -bottom-2 right-7 size-3.5 rotate-45 border-r border-b border-slate-200 bg-white"
            />
          </div>
        )}

        <button
          type="button"
          onClick={toggleOpen}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          aria-expanded={open}
          aria-controls={bubbleId}
          aria-label={open ? "Ocultar agente guía" : "Abrir agente guía"}
          className="mascot-trigger mascot-drag-handle flex min-h-16 items-center gap-2 rounded-full border border-slate-200 bg-white/95 py-1.5 pr-4 pl-2 shadow-xl shadow-slate-900/15 backdrop-blur-xs transition-colors hover:border-brand-cobalt/55"
        >
          <AgentClipAvatar size={54} mood={mood} gaze={gaze} tilt={tilt} animated decorative />
          <span className="text-left">
            <span className="flex items-center gap-1 text-xs font-bold text-brand-navy">
              Agente guía
              <GripHorizontal size={12} className="text-slate-400" aria-hidden="true" />
            </span>
            <span className="block text-[11px] text-slate-600">
              {tourActive
                ? `Paso ${tourIndex + 1} de ${availableSteps.length}`
                : open
                  ? "Arrastra o pulsa"
                  : "Ver guía 3D"}
            </span>
          </span>
        </button>
      </aside>
    </>
  );
}
