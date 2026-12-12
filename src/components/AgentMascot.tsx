import { useEffect, useId, useState } from "react";
import { ArrowRight, ChevronRight, X } from "lucide-react";

const DISMISS_STORAGE_KEY = "medservice.mascot.dismissed";

type MascotTip = {
  title: string;
  body: string;
  actionLabel?: string;
  actionTo?: string;
};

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

export function AgentClipAvatar({
  size = 52,
  decorative = true,
  className = "",
}: {
  size?: number;
  decorative?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const metalGradId = `clip-metal-${uid}`;
  const paperGradId = `clip-paper-${uid}`;
  const shadowGradId = `clip-shadow-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 88 88"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-hidden={decorative ? "true" : undefined}
      role={decorative ? undefined : "img"}
    >
      {!decorative && <title>Mascota guía del agente MedService</title>}
      <defs>
        <linearGradient
          id={paperGradId}
          x1="12"
          y1="22"
          x2="74"
          y2="78"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFDF2" />
          <stop offset="100%" stopColor="#F8EEBF" />
        </linearGradient>
        <linearGradient
          id={metalGradId}
          x1="26"
          y1="10"
          x2="62"
          y2="72"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#5B8DEF" />
          <stop offset="52%" stopColor="#003B8E" />
          <stop offset="100%" stopColor="#0B244E" />
        </linearGradient>
        <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#08111F" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#08111F" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Clinical notepad sheet */}
      <path
        d="M15 33.5C29 31.5 52 25.5 67 21.5L78 65.5C61 70 36 76 19 79.5L15 33.5Z"
        fill={`url(#${paperGradId})`}
        stroke="#D9CE98"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 43.5C32 41 53 35.5 69.5 31"
        stroke="#CBD5E1"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M18.5 52.5C33.5 50 55 44.5 71.5 40"
        stroke="#CBD5E1"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M19.5 61.5C35 59 57 53.5 73.5 49"
        stroke="#CBD5E1"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* Biomedical ECG pulse accent line */}
      <path
        d="M21 69.5L36 66.5L40 60L45 70.5L49 62.5L53 64.5L72 59.5"
        stroke="#D91E2A"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.88"
      />

      {/* Soft ground shadow under clip */}
      <ellipse cx="47" cy="69" rx="16" ry="5" fill={`url(#${shadowGradId})`} />

      {/* Paperclip body */}
      <path
        d="M57 50V24.5C57 16.5 50.8 10.5 43.5 10.5C36.2 10.5 30 16.5 30 24.5V56.5C30 63.4 35.4 68.5 42 68.5C48.6 68.5 54 63.4 54 56.5V30.5C54 25.8 50.4 22.5 46 22.5C41.6 22.5 38 25.8 38 30.5V51.5"
        stroke={`url(#${metalGradId})`}
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Metallic specular highlight */}
      <path
        d="M55.6 48V24.5C55.6 17.5 50.1 12.1 43.5 12.1C36.9 12.1 31.4 17.5 31.4 24.5V55.5"
        stroke="#BFDBFE"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.72"
      />

      {/* Eyebrows */}
      <path
        d="M25.5 23.5C28.8 20.6 34 20.4 37.5 22.8"
        stroke="#08111F"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M47 23.2C50.6 21 55.6 21.4 58.6 24.4"
        stroke="#08111F"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Left eye */}
      <ellipse
        cx="32.5"
        cy="30.5"
        rx="6.6"
        ry="7.4"
        fill="#FFFFFF"
        stroke="#94A3B8"
        strokeWidth="1.15"
      />
      <circle cx="33.8" cy="30.8" r="3.2" fill="#08111F" />
      <circle cx="34.9" cy="29.4" r="1.15" fill="#FFFFFF" />

      {/* Right eye */}
      <ellipse
        cx="51.2"
        cy="31.2"
        rx="6.4"
        ry="7.2"
        fill="#FFFFFF"
        stroke="#94A3B8"
        strokeWidth="1.15"
      />
      <circle cx="50.4" cy="31.5" r="3.1" fill="#08111F" />
      <circle cx="51.5" cy="30.1" r="1.1" fill="#FFFFFF" />
    </svg>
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
  const [tipState, setTipState] = useState({ path, index: 0 });
  const bubbleId = useId();
  const tips = tipsForPath(path);
  const tipIndex = tipState.path === path ? tipState.index % tips.length : 0;
  const currentTip = tips[tipIndex] ?? tips[0]!;

  useEffect(() => {
    try {
      const dismissed = window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1";
      if (!dismissed && window.innerWidth >= 768) {
        setOpen(true);
      }
    } catch {
      /* sessionStorage may be unavailable */
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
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
  }, [open]);

  function dismiss() {
    setOpen(false);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function toggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      try {
        if (next) window.sessionStorage.removeItem(DISMISS_STORAGE_KEY);
        else window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return (
    <aside
      aria-label="Asistente guía MedService"
      className="fixed right-4 bottom-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2.5 sm:right-6 sm:bottom-6"
    >
      {open && (
        <div
          id={bubbleId}
          role="region"
          aria-label="Recomendaciones del agente guía"
          className="relative w-80 max-w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/12"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold text-brand-navy">Agente guía</span>
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-brand-cobalt">
                Apoyo orientativo
              </span>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Cerrar asistente guía"
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-navy"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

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

          <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            Guía informativa · validación por personal biomédico
          </p>

          <span
            aria-hidden="true"
            className="absolute -bottom-2 right-6 size-3.5 rotate-45 border-r border-b border-slate-200 bg-white"
          />
        </div>
      )}

      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-controls={bubbleId}
        aria-label={open ? "Ocultar agente guía" : "Abrir agente guía"}
        className="mascot-trigger flex min-h-14 items-center gap-2.5 rounded-full border border-slate-200 bg-white py-1.5 pr-4 pl-2 shadow-lg shadow-slate-900/12 transition-colors hover:border-brand-cobalt/50"
      >
        <AgentClipAvatar size={44} decorative />
        <span className="text-left">
          <span className="block text-xs font-bold text-brand-navy">Agente guía</span>
          <span className="block text-[11px] text-slate-600">
            {open ? "Ocultar ayuda" : "Ver guía"}
          </span>
        </span>
      </button>
    </aside>
  );
}
