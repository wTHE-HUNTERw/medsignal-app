import { useId, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  QrCode,
  Search,
  ShieldAlert,
  Stethoscope,
  Wrench,
} from "lucide-react";
import { encode } from "@/lib/api";
import { demoEquipment } from "@/lib/medservice/demo-equipment";
import heroUltrasound from "@/assets/hero-ultrasound.png.asset.json";
import heroLab from "@/assets/hero-biomed-lab.png.asset.json";
import ultrago from "@/assets/device-ultrago-200.png.asset.json";
import monitor from "@/assets/device-monitor-icu.png.asset.json";
import ventilator from "@/assets/device-ventilator.png.asset.json";

type LookupMode = "serial" | "qr";

const demoQrPath = "/r/" + demoEquipment[0].qrToken;
const demoSerial = demoEquipment[0].serialNumber;

const slides = [
  {
    title: "Reporta fallas en equipo médico",
    description:
      "Identifica el equipo, registra la incidencia y sigue la visita técnica desde el portal del hospital.",
    image: heroUltrasound.url,
    action: "Reportar una falla",
    to: "/equipo",
  },
  {
    title: "Coordina cada visita de servicio",
    description:
      "Revisa los reportes, aprueba las órdenes de trabajo y programa las visitas de tu equipo técnico.",
    image: heroLab.url,
    action: "Abrir panel de servicio",
    to: "/panel",
  },
];

const operationalHighlights = [
  {
    icon: ShieldAlert,
    title: "Escalamiento automático P1",
    detail:
      "Detecta señales de humo, chispas, calor o riesgo clínico y detiene la agenda hasta la revisión de seguridad.",
  },
  {
    icon: Clock,
    title: "SLA de referencia P1–P4",
    detail:
      "Priorización estructurada con tiempos objetivo de 2 h, 8 h, 48 h y 96 h según impacto operativo y respaldo.",
  },
  {
    icon: Camera,
    title: "Seguimiento verificable",
    detail:
      "Registro con evidencia fotográfica sin datos de pacientes, historial de conversación y confirmación de recepción.",
  },
];

const workflowSteps = [
  {
    step: "01",
    title: "Identifica el equipo",
    detail:
      "Escanea el código QR de la etiqueta o ingresa el número de serie para cargar ubicación, contrato y modelo.",
  },
  {
    step: "02",
    title: "Triaje de seguridad y síntomas",
    detail:
      "El sistema evalúa señales de peligro antes de proponer prioridad P1–P4 y resumir los hechos clínicos y técnicos.",
  },
  {
    step: "03",
    title: "Agenda técnica y cierre verificado",
    detail:
      "Coordinación aprueba la orden, asigna técnico certificado y el hospital confirma la recepción al finalizar.",
  },
];

const demoImages = {
  ULTRASOUND: ultrago.url,
  PATIENT_MONITOR: monitor.url,
  VENTILATOR: ventilator.url,
};

export function HomeShowcase({
  onNavigate,
  demo,
}: {
  onNavigate: (path: string) => void;
  demo: boolean;
}) {
  const [slideIndex, setSlide] = useState(0);
  const [lookupMode, setLookupMode] = useState<LookupMode>("serial");
  const [identifier, setIdentifier] = useState("");
  const [hasEdited, setHasEdited] = useState(false);
  const [blurred, setBlurred] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const slide = slides[slideIndex] ?? slides[0]!;
  const trimmedValue = identifier.trim();
  const showError = ((hasEdited && blurred) || submitted) && !trimmedValue;
  const errorText =
    lookupMode === "qr"
      ? "Error: pega un código o enlace QR válido del equipo."
      : "Error: ingresa un número de serie para buscar el equipo.";

  function switchLookupMode(next: LookupMode) {
    setLookupMode(next);
    setHasEdited(false);
    setBlurred(false);
    setSubmitted(false);
  }

  function quickLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmedValue) {
      setSubmitted(true);
      inputRef.current?.focus();
      return;
    }

    let resolved = trimmedValue;
    if (lookupMode === "qr") {
      try {
        const url = new URL(trimmedValue, window.location.origin);
        if (url.pathname.startsWith("/r/")) {
          resolved = decodeURIComponent(url.pathname.slice(3));
        }
      } catch {
        /* The API validates the token. */
      }
    }

    onNavigate(`/${lookupMode === "qr" ? "r" : "serie"}/${encode(resolved)}`);
  }

  return (
    <>
      <section
        className="relative isolate overflow-hidden bg-brand-navy text-white"
        aria-label="Portal de servicio biomédico"
      >
        {slides.map((entry, index) => (
          <img
            key={entry.image}
            src={entry.image}
            alt=""
            fetchPriority={index === 0 ? "high" : "low"}
            loading={index === 0 ? undefined : "lazy"}
            className={`pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-[60%_center] transition-opacity duration-300 ${
              index === slideIndex ? "opacity-100" : "opacity-0"
            }`}
          />
        ))}
        <div
          className="home-hero-grid pointer-events-none absolute inset-0 -z-10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-r from-brand-navy via-brand-navy/92 to-brand-navy/45"
          aria-hidden="true"
        />

        <div className="mx-auto max-w-7xl px-4 pt-12 pb-20 sm:px-6 sm:pt-16 sm:pb-24 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
            <div>
              <div className="mb-5 flex flex-wrap items-center gap-2.5 text-sm font-medium">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-slate-100">
                  <Stethoscope size={15} aria-hidden="true" /> Plataforma de ingeniería biomédica
                </span>
                {demo && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-emerald-100">
                    <span className="size-2 rounded-full bg-emerald-400" aria-hidden="true" />{" "}
                    Entorno demo activo
                  </span>
                )}
              </div>

              <h1 className="font-display text-[clamp(2.85rem,6vw,4.85rem)] leading-[0.95] font-extrabold tracking-tight text-balance uppercase">
                {slide.title}
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-100">
                {slide.description}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="action focus-ring-light px-6 py-3.5"
                  onClick={() => onNavigate(slide.to)}
                >
                  {slide.action} <ArrowRight size={18} aria-hidden="true" />
                </button>
                {demo && slideIndex === 0 ? (
                  <button
                    type="button"
                    className="action-secondary focus-ring-light px-5"
                    onClick={() => onNavigate(demoQrPath)}
                  >
                    <QrCode size={18} aria-hidden="true" /> Probar QR demo
                  </button>
                ) : (
                  <button
                    type="button"
                    className="action-secondary focus-ring-light px-5"
                    onClick={() => onNavigate(slideIndex === 0 ? "/panel" : "/equipo")}
                  >
                    {slideIndex === 0 ? "Abrir panel de servicio" : "Ir al portal del hospital"}
                  </button>
                )}
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3 text-sm text-slate-200">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlide((slideIndex + slides.length - 1) % slides.length)}
                    className="focus-ring-light inline-flex size-11 items-center justify-center rounded-lg border border-white/35 bg-white/5 transition-colors hover:bg-white/15"
                    aria-label="Diapositiva anterior"
                  >
                    <ChevronLeft size={20} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlide((slideIndex + 1) % slides.length)}
                    className="focus-ring-light inline-flex size-11 items-center justify-center rounded-lg border border-white/35 bg-white/5 transition-colors hover:bg-white/15"
                    aria-label="Siguiente diapositiva"
                  >
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                </div>

                <div
                  className="flex items-center gap-1.5"
                  role="group"
                  aria-label="Seleccionar diapositiva"
                >
                  {slides.map((entry, index) => (
                    <button
                      key={entry.title}
                      type="button"
                      onClick={() => setSlide(index)}
                      aria-current={index === slideIndex ? "true" : undefined}
                      aria-label={`Diapositiva ${index + 1}: ${entry.title}`}
                      className="focus-ring-light inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 transition-colors hover:bg-white/10"
                    >
                      <span
                        className={`h-2 rounded-full transition-all ${
                          index === slideIndex ? "w-7 bg-white" : "w-2.5 bg-white/40"
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>

                <span
                  aria-live="polite"
                  className="font-mono text-xs tracking-wider text-slate-200 uppercase"
                >
                  {slideIndex + 1} de {slides.length}
                </span>
              </div>
            </div>

            <aside
              className="rounded-2xl border border-white/15 bg-slate-950/60 p-6 backdrop-blur-md"
              aria-label="Capacidades operativas del portal"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
                <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                  Triaje y control técnico
                </h2>
                <span className="rounded-md bg-brand-accent px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-white uppercase">
                  P1–P4
                </span>
              </div>
              <ul className="mt-5 space-y-4">
                {operationalHighlights.map(({ icon: Icon, title, detail }) => (
                  <li key={title} className="flex items-start gap-3.5">
                    <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-blue-200">
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-semibold text-white">{title}</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-slate-300">{detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </div>
      </section>

      <section
        className="relative z-10 -mt-8 px-4 sm:px-6 lg:px-8"
        aria-labelledby="quick-lookup-heading"
      >
        <div
          data-guide="home-lookup"
          className="mx-auto max-w-7xl rounded-2xl border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/8 sm:p-7 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/35"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2
                id="quick-lookup-heading"
                className="font-display text-2xl font-bold text-brand-navy sm:text-3xl dark:text-slate-100"
              >
                Identificar equipo al instante
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Consulta el historial o abre un reporte técnico por número de serie o enlace QR.
              </p>
            </div>
            <div
              className="inline-flex w-full flex-wrap rounded-xl border border-slate-200 bg-surface-studio p-1 sm:w-auto dark:border-slate-700"
              role="group"
              aria-label="Método de identificación"
            >
              <button
                type="button"
                aria-pressed={lookupMode === "serial"}
                onClick={() => switchLookupMode("serial")}
                className={`min-h-11 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                  lookupMode === "serial"
                    ? "bg-white text-brand-cobalt shadow-xs dark:bg-slate-800 dark:text-blue-300"
                    : "text-slate-700 hover:text-brand-navy dark:text-slate-300 dark:hover:text-slate-100"
                }`}
              >
                Número de serie
              </button>
              <button
                type="button"
                aria-pressed={lookupMode === "qr"}
                onClick={() => switchLookupMode("qr")}
                className={`min-h-11 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                  lookupMode === "qr"
                    ? "bg-white text-brand-cobalt shadow-xs dark:bg-slate-800 dark:text-blue-300"
                    : "text-slate-700 hover:text-brand-navy dark:text-slate-300 dark:hover:text-slate-100"
                }`}
              >
                Código o enlace QR
              </button>
            </div>
          </div>

          <form
            onSubmit={quickLookup}
            noValidate
            className="mt-5 grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="space-y-1.5">
              <label htmlFor={inputId} className="field-label">
                {lookupMode === "qr"
                  ? "Código o enlace QR del equipo"
                  : "Número de serie del equipo"}
              </label>
              <span id={hintId} className="field-hint">
                {lookupMode === "qr"
                  ? "Pega el código del QR o el enlace /r/... del equipo."
                  : demo
                    ? `Ejemplo de demostración: ${demoSerial}`
                    : "Ingresa el número de serie grabado en la etiqueta del equipo."}
              </span>
              <input
                ref={inputRef}
                id={inputId}
                className="field"
                name="serial"
                type="text"
                value={identifier}
                onChange={(event) => {
                  setIdentifier(event.target.value);
                  setHasEdited(true);
                }}
                onBlur={() => setBlurred(true)}
                onInvalid={() => setSubmitted(true)}
                aria-invalid={showError ? "true" : "false"}
                aria-describedby={showError ? `${hintId} ${errorId}` : hintId}
                autoComplete="off"
                maxLength={512}
                required
                placeholder={
                  lookupMode === "qr" ? demoQrPath : demo ? demoSerial : "Número de serie"
                }
              />
              <p id={errorId} className="field-error" data-visible={showError ? "true" : "false"}>
                <AlertTriangle size={16} aria-hidden="true" />
                <span>{errorText}</span>
              </p>
            </div>

            <button className="action min-h-12 w-full sm:mt-[3.35rem] sm:w-auto" type="submit">
              <Search size={17} aria-hidden="true" /> Buscar equipo
            </button>
          </form>

          {demo && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Accesos rápidos demo:
              </span>
              <button
                type="button"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-surface-studio px-3 py-1 font-mono text-xs font-semibold text-brand-navy transition-colors hover:border-brand-cobalt hover:text-brand-cobalt dark:border-slate-700 dark:text-slate-100 dark:hover:border-blue-400 dark:hover:text-blue-300"
                onClick={() => onNavigate(`/serie/${demoSerial}`)}
              >
                Usar serie demo: {demoSerial}
              </button>
              <button
                type="button"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-surface-studio px-3 py-1 text-xs font-semibold text-brand-navy transition-colors hover:border-brand-cobalt hover:text-brand-cobalt dark:border-slate-700 dark:text-slate-100 dark:hover:border-blue-400 dark:hover:text-blue-300"
                onClick={() => onNavigate(demoQrPath)}
              >
                <QrCode size={14} aria-hidden="true" /> Abrir QR demo
              </button>
            </div>
          )}
        </div>
      </section>

      <section
        className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"
        aria-labelledby="workspaces-heading"
      >
        <div className="max-w-2xl">
          <h2
            id="workspaces-heading"
            className="font-display text-4xl leading-tight font-bold text-brand-navy dark:text-slate-100"
          >
            Espacios de trabajo
          </h2>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
            Elige la vista según tu rol dentro del hospital o del equipo de mantenimiento biomédico.
          </p>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <article
            data-guide="home-hospital-card"
            className="home-card flex flex-col rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-brand-cobalt/10 text-brand-cobalt dark:bg-blue-500/15 dark:text-blue-300">
                <Building2 size={22} aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-2xl font-bold text-brand-navy dark:text-slate-100">
                  Portal del hospital
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Para personal clínico y biomédico en piso
                </p>
              </div>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              <li>• Reporta fallas por QR o número de serie en segundos.</li>
              <li>• Adjunta fotografías del equipo sin datos de pacientes.</li>
              <li>• Da seguimiento al estado del caso, preguntas y recepción.</li>
            </ul>
            <footer className="mt-auto pt-6">
              <button type="button" className="action" onClick={() => onNavigate("/equipo")}>
                Ir al portal del hospital <ArrowRight size={17} aria-hidden="true" />
              </button>
            </footer>
          </article>

          <article
            data-guide="home-panel-card"
            className="home-card flex flex-col rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-slate-900/8 text-brand-navy dark:bg-slate-800 dark:text-slate-100">
                <Wrench size={22} aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-2xl font-bold text-brand-navy dark:text-slate-100">
                  Panel de servicio
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Para coordinación, seguridad y técnicos asignados
                </p>
              </div>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              <li>• Revisa reportes entrantes y alertas P1 de seguridad.</li>
              <li>• Aprueba órdenes de trabajo, partes y diagnóstico estructurado.</li>
              <li>• Programa visitas técnicas y valida el cierre del servicio.</li>
            </ul>
            <footer className="mt-auto pt-6">
              <button
                type="button"
                className="action-secondary"
                onClick={() => onNavigate("/panel")}
              >
                Abrir panel de servicio <ArrowRight size={17} aria-hidden="true" />
              </button>
            </footer>
          </article>
        </div>
      </section>

      <section className="bg-surface-studio py-14" aria-labelledby="workflow-heading">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2
              id="workflow-heading"
              className="font-display text-4xl leading-tight font-bold text-brand-navy dark:text-slate-100"
            >
              Cómo funciona MedService
            </h2>
            <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
              Flujo estandarizado desde la identificación del equipo hasta el cierre confirmado.
            </p>
          </div>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {workflowSteps.map((item) => (
              <li
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="inline-flex rounded-lg bg-brand-cobalt/10 px-3 py-1 font-mono text-sm font-bold text-brand-cobalt dark:bg-blue-500/15 dark:text-blue-300">
                  Paso {item.step}
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-brand-navy dark:text-slate-100">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {demo && (
        <section
          className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"
          aria-labelledby="equipment-heading"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                id="equipment-heading"
                className="font-display text-4xl leading-tight font-bold text-brand-navy dark:text-slate-100"
              >
                Equipos de demostración
              </h2>
              <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
                Abre el formulario de un equipo por número de serie o enlace QR.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {demoEquipment.map((item) => (
              <article
                className="home-card flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                key={item.id}
              >
                <img
                  src={demoImages[item.category]}
                  alt={item.label}
                  width={600}
                  height={450}
                  loading="lazy"
                  className="aspect-[4/3] w-full bg-surface-studio object-contain p-4"
                />
                <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
                  <span className="rounded-full bg-brand-cobalt/10 px-2.5 py-0.5 text-xs font-semibold text-brand-cobalt dark:bg-blue-500/15 dark:text-blue-300">
                    Interactivo en demo
                  </span>
                </div>
                <div className="px-5 pt-2.5">
                  <h3 className="font-display text-2xl font-bold text-brand-navy dark:text-slate-100">
                    {item.name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{item.label}</p>
                </div>
                <footer className="mt-auto border-t border-slate-100 px-5 py-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-400">
                      {item.serialNumber}
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className="text-link text-sm"
                        aria-label={"Reportar " + item.name + " por serie"}
                        onClick={() => onNavigate("/serie/" + encode(item.serialNumber))}
                      >
                        Reportar por serie
                      </button>
                      <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-brand-navy transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                        aria-label={"Abrir QR de " + item.name}
                        onClick={() => onNavigate("/r/" + encode(item.qrToken))}
                      >
                        <QrCode size={13} aria-hidden="true" /> QR
                      </button>
                    </div>
                  </div>
                </footer>
              </article>
            ))}
          </div>
        </section>
      )}

      <section
        className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8"
        aria-label="Aviso de seguridad clínica"
      >
        <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/45 dark:text-amber-100">
          <AlertTriangle
            className="mt-0.5 shrink-0 text-amber-800 dark:text-amber-300"
            size={20}
            aria-hidden="true"
          />
          <div className="text-sm leading-relaxed">
            <p className="font-semibold">
              Aviso de seguridad: este portal coordina reportes de mantenimiento biomédico y no
              sustituye una llamada de emergencia.
            </p>
            <p className="mt-1">
              Si un equipo presenta humo, chispas, olor a quemado o riesgo inmediato para pacientes
              o personal, aléjate de la zona, activa el protocolo interno del hospital y llama al{" "}
              <span className="font-semibold">911</span> en México (o al número de emergencias
              local).
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
