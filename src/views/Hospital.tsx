import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { resolutionActions } from "@/lib/resolution-actions";
import {
  ArrowRight,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardList,
  Download,
  QrCode,
  ShieldAlert,
} from "lucide-react";
import {
  casePath,
  downloadPhoto,
  encode,
  lookupPath,
  uploadPhoto,
  validatePhoto,
  write,
  type CreatedCase,
  type Credentials,
  type Device,
  type PortalCase,
  type Status,
} from "@/lib/api";
import { trackCase, trackedCases, type Session } from "@/lib/session";
import { messageOf, useResource } from "@/lib/useResource";
import {
  activeSafety,
  AssistantLimitationsNotice,
  dateLabel,
  DeviceFacts,
  Feedback,
  formatBytes,
  Loading,
  MessageList,
  Panel,
  PriorityChip,
  StatusChip,
  terminal,
  Workspace,
} from "@/components/Workspace";
import { SafetyNotice } from "@/components/SafetyNotice";
import { AgentActivity } from "@/components/AgentActivity";
import { demoEquipment } from "@/lib/medservice/demo-equipment";

type Navigation = { onNavigate: (path: string) => void };

const triageTips = [
  {
    title: "Síntoma concreto",
    detail:
      "Describe qué falla observas (sin imagen, alarma, código de error o caída de batería) y desde cuándo ocurre.",
  },
  {
    title: "Impacto operativo",
    detail:
      "Indica si el equipo quedó inoperable, funciona de forma intermitente o está afectando atención clínica.",
  },
  {
    title: "Equipo de respaldo",
    detail:
      "Aclara si el área cuenta con otro equipo disponible mientras se programa la visita de ingeniería biomédica.",
  },
  {
    title: "Señales de riesgo P1",
    detail:
      "Si hay humo, chispas, olor a quemado o calor inusual, indícalo de inmediato y activa el protocolo local.",
  },
];

const progressStages = [
  { label: "Reporte recibido", short: "1. Registro" },
  { label: "Triaje y análisis", short: "2. Análisis" },
  { label: "Visita programada", short: "3. Visita" },
  { label: "Cierre y recepción", short: "4. Cierre" },
];

function caseStageIndex(status: Status): number {
  switch (status) {
    case "DRAFT":
    case "INTAKE":
    case "NEEDS_INFORMATION":
      return 0;
    case "TRIAGED":
    case "NEEDS_REVIEW":
    case "APPROVED":
    case "SAFETY_ESCALATED":
    case "SAFETY_REVIEW":
      return 1;
    case "SCHEDULED":
    case "IN_PROGRESS":
      return 2;
    case "RESOLUTION_REVIEW":
    case "RESOLVED":
    case "CLOSED":
      return 3;
    default:
      return 0;
  }
}

export function Identify({ onNavigate, demo }: Navigation & { demo: boolean }) {
  const tracked = trackedCases();
  const [kind, setKind] = useState<"serial" | "qr">("serial");
  const [selectedDemoId, setSelectedDemoId] = useState<string>(demoEquipment[0].id);
  const selectedDemo = demoEquipment.find(({ id }) => id === selectedDemoId) ?? demoEquipment[0];
  const demoSerial = selectedDemo.serialNumber;
  const demoQr = "/r/" + encode(selectedDemo.qrToken);
  const methodId = useId();
  const identifierId = useId();
  const hintId = useId();
  const caseIdInput = useId();
  const demoSelectId = useId();

  function identify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const raw = String(data.get("identifier")).trim();
    if (!raw) return;
    let identifier = raw;
    if (kind === "qr") {
      try {
        const url = new URL(raw, location.origin);
        if (url.pathname.startsWith("/r/")) identifier = decodeURIComponent(url.pathname.slice(3));
      } catch {
        /* The API validates the token. */
      }
    }
    onNavigate(`/${kind === "qr" ? "r" : "serie"}/${encode(identifier)}`);
  }

  return (
    <Workspace
      eyebrow="Portal del hospital"
      title="Identificar equipo"
      intro="Ingresa la serie del equipo o pega el enlace de su QR para abrir un reporte y consultar su avance."
    >
      <AssistantLimitationsNotice variant="portal" />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.68fr)]">
        <div className="space-y-6">
          <Panel
            title="Buscar equipo"
            subtitle="Localiza el activo biomédico por número de serie o etiqueta QR para iniciar un reporte."
          >
            <form className="space-y-4" onSubmit={identify}>
              <div className="space-y-1.5" data-guide="identify-method">
                <label htmlFor={methodId} className="field-label">
                  Método de búsqueda
                </label>
                <select
                  id={methodId}
                  className="field"
                  name="kind"
                  value={kind}
                  onChange={(event) => setKind(event.target.value === "qr" ? "qr" : "serial")}
                >
                  <option value="serial">Número de serie</option>
                  <option value="qr">Código o enlace QR</option>
                </select>
              </div>

              <div className="space-y-1.5" data-guide="identify-input">
                <label htmlFor={identifierId} className="field-label">
                  {kind === "qr" ? "Código o enlace QR" : "Número de serie"}
                </label>
                <span id={hintId} className="field-hint">
                  {kind === "qr"
                    ? "Pega el token del código QR o la ruta /r/... impresa en el equipo."
                    : demo
                      ? `Ejemplo disponible en demo: ${demoSerial}`
                      : "Ingresa exactamente el número de serie grabado en la placa del equipo."}
                </span>
                <input
                  id={identifierId}
                  className="field"
                  name="identifier"
                  aria-describedby={hintId}
                  placeholder={kind === "qr" ? demoQr : demo ? demoSerial : "Ej. " + demoSerial}
                  required
                  maxLength={512}
                  autoComplete="off"
                />
              </div>

              <div className="flex flex-wrap gap-3" data-guide="identify-submit">
                <button className="action" type="submit">
                  Buscar equipo <ArrowRight size={17} aria-hidden="true" />
                </button>
              </div>
              {demo && (
                <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="space-y-1.5">
                    <label htmlFor={demoSelectId} className="field-label">
                      Equipo de demostración
                    </label>
                    <select
                      id={demoSelectId}
                      name="demo-equipment"
                      className="field"
                      value={selectedDemoId}
                      onChange={(event) => setSelectedDemoId(event.target.value)}
                    >
                      {demoEquipment.map((example) => (
                        <option key={example.id} value={example.id}>
                          {example.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      className="action-secondary"
                      onClick={() => onNavigate("/serie/" + encode(demoSerial))}
                      type="button"
                    >
                      Serie {demoSerial}
                    </button>
                    <button
                      className="action-secondary"
                      onClick={() => onNavigate(demoQr)}
                      type="button"
                    >
                      <QrCode size={17} aria-hidden="true" /> Probar QR de demostración
                    </button>
                  </div>
                </div>
              )}
            </form>
          </Panel>

          <Panel
            title="Qué información agiliza el triaje"
            subtitle="Al incluir estos 4 datos escritos evitas preguntas adicionales del asistente automático."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {triageTips.map((tip) => (
                <div
                  key={tip.title}
                  className="rounded-xl border border-slate-200 bg-surface-studio/70 p-3.5 dark:border-slate-800"
                >
                  <p className="text-sm font-bold text-brand-navy dark:text-slate-100">
                    {tip.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {tip.detail}
                  </p>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <Panel
          dataGuide="identify-tracked"
          title="Mis reportes"
          subtitle="Casos abiertos en esta pestaña o consulta directa con ID."
          badge={
            <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
              {tracked.length}
            </span>
          }
        >
          {tracked.length ? (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {tracked.map((item) => (
                <li key={item.id} className="py-2.5">
                  <button
                    type="button"
                    className="group flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-blue-50 dark:hover:bg-blue-950/50"
                    onClick={() => onNavigate(`/casos/${item.id}`)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-sm font-semibold text-brand-cobalt dark:text-blue-400">
                        {item.ref}
                      </span>
                      <span className="block truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                        {item.id}
                      </span>
                    </span>
                    <ArrowRight
                      size={16}
                      className="shrink-0 text-slate-400 group-hover:text-brand-cobalt dark:group-hover:text-blue-300"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-surface-studio/50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
              Los reportes que crees en esta pestaña aparecen aquí para acceso rápido.
            </p>
          )}

          <form
            className="mt-5 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800"
            onSubmit={(event) => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get("id")).trim();
              if (value) onNavigate(`/casos/${encode(value)}`);
            }}
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <label htmlFor={caseIdInput} className="field-label">
                Consultar por ID del caso
              </label>
              <input
                id={caseIdInput}
                name="id"
                className="field font-mono text-sm"
                placeholder="UUID del reporte"
                required
                maxLength={36}
                autoComplete="off"
              />
            </div>
            <button className="action-secondary" type="submit">
              Consultar
            </button>
          </form>
        </Panel>
      </div>
    </Workspace>
  );
}

function PhotoField({
  onChange,
  onConfirm,
  reset,
}: {
  onChange: (file: File | null) => void;
  onConfirm: (value: boolean) => void;
  reset?: number;
}) {
  const [error, setError] = useState("");
  const [selected, select] = useState(false);
  return (
    <div className="space-y-3">
      <label className="field-label">
        <span className="flex items-center gap-2">
          <Camera size={18} aria-hidden="true" /> Fotografía del equipo (opcional)
        </span>
        <input
          key={reset}
          name="photo"
          className="field"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            onConfirm(false);
            if (file && !validatePhoto(file)) {
              input.value = "";
              setError("Selecciona un archivo JPEG, PNG o WebP de hasta 5 MiB.");
              select(false);
              onChange(null);
              return;
            }
            setError("");
            select(Boolean(file));
            onChange(file ?? null);
          }}
        />
      </label>
      <Feedback message={error} />
      <p className="text-sm text-slate-600 dark:text-slate-400">
        La fotografía queda disponible para el personal técnico. Describe también la falla por
        escrito: el análisis automático utiliza únicamente el texto del reporte.
      </p>
      {selected && (
        <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-surface-studio p-3 text-sm dark:border-slate-700 dark:text-slate-100">
          <input
            type="checkbox"
            required
            className="mt-0.5 size-4 accent-brand-cobalt dark:accent-blue-400"
            onChange={(event) => onConfirm(event.target.checked)}
          />
          <span>
            Confirmo que la foto muestra únicamente el equipo y no contiene datos de pacientes.
          </span>
        </label>
      )}
    </div>
  );
}

export function Report({
  kind,
  value,
  session,
  demo,
  onNavigate,
}: Navigation & {
  kind: "qr" | "serial";
  value: string;
  session: Session | null;
  demo: boolean;
}) {
  const token = session?.role === "HOSPITAL" ? session.token : undefined;
  const path = lookupPath(kind, value);
  const { data: device, error, loading, refresh } = useResource<Device>(path, { token });
  const [description, describe] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, fail] = useState("");
  const createdRef = useRef<{ signature: string; key: string }>(null);
  const descId = useId();
  const descHintId = useId();

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = description.trim();
    if (busy || (!text && !photo) || (photo && !confirmed)) return;
    setBusy(true);
    fail("");
    // Obtain the case ID first, then run inside a submit request from Tracking.
    // This lets polling show real progress without background worker timers.
    const body = { ...(text && { description: text }), deferAnalysis: true };
    const signature = JSON.stringify(body);
    if (createdRef.current?.signature !== signature)
      createdRef.current = { signature, key: crypto.randomUUID() };
    try {
      const created = await write<CreatedCase>(
        `${path}/service-requests`,
        body,
        { token },
        createdRef.current.key,
      );
      trackCase({ id: created.id, ref: created.ref, token: created.caseToken });
      let ready = true;
      if (photo) {
        const credentials = { caseToken: created.caseToken };
        try {
          await uploadPhoto(created.id, photo, credentials);
        } catch (uploadError) {
          ready = false;
          sessionStorage.setItem(`medservice.upload-error.${created.id}`, messageOf(uploadError));
        }
      }
      if (created.status === "DRAFT" && ready)
        sessionStorage.setItem(`medservice.auto-start.${created.id}`, "1");
      onNavigate(`/casos/${created.id}`);
    } catch (submitError) {
      fail(messageOf(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Workspace
      eyebrow="Nuevo reporte de incidencia"
      title="Reportar una falla"
      intro="Registra los síntomas observados para que ingeniería biomédica evalúe prioridad y coordine la atención."
      actions={
        <button className="action-secondary" onClick={() => onNavigate("/equipo")}>
          Cambiar equipo
        </button>
      }
    >
      {loading && <Loading label="Buscando el equipo…" />}
      {error && (
        <div className="space-y-3">
          <Feedback message={error} />
          {kind === "serial" && !demo && !token ? (
            <button className="action" onClick={() => onNavigate("/panel")}>
              Ingresar con acceso de hospital
            </button>
          ) : (
            <button className="action-secondary" onClick={refresh}>
              Reintentar búsqueda
            </button>
          )}
        </div>
      )}
      {device && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.62fr)]">
          <p className="rounded-xl border border-slate-200 bg-white p-3.5 text-brand-navy lg:hidden dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
            <span className="font-semibold">{device.model}</span> ·{" "}
            <span className="font-mono text-sm">{device.serialNumber}</span>
          </p>

          <Panel
            title="Descripción de la incidencia"
            subtitle="Aporta el contexto clínico y técnico necesario para el triaje inicial."
          >
            <form className="space-y-5" onSubmit={report}>
              <AssistantLimitationsNotice variant="report" />

              <div className="space-y-1.5" data-guide="report-description">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor={descId} className="field-label">
                    ¿Qué ocurrió?
                  </label>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {description.length} / 4000
                  </span>
                </div>
                <span id={descHintId} className="field-hint">
                  Incluye: síntoma principal, impacto operativo, si hay equipo de respaldo y si hubo
                  humo, calor o chispas.
                </span>
                <textarea
                  id={descId}
                  className="field min-h-36"
                  value={description}
                  onChange={(event) => describe(event.target.value)}
                  aria-describedby={descHintId}
                  maxLength={4000}
                  placeholder="Describe el síntoma, desde cuándo ocurre, acciones ya tomadas y si afecta la operación clínica."
                  required={!photo}
                />
              </div>

              <div data-guide="report-photo">
                <PhotoField onChange={setPhoto} onConfirm={confirm} />
              </div>

              <Feedback
                message="Evita incluir datos de pacientes (nombres, expedientes o CURP). Si hubo humo, calor inesperado o chispas, indícalo en el texto y activa el protocolo de emergencia."
                tone="neutral"
              />
              <Feedback message={failure} />

              <button
                data-guide="report-submit"
                type="submit"
                className="action"
                disabled={busy || (!description.trim() && !photo) || Boolean(photo && !confirmed)}
              >
                {busy ? "Enviando…" : "Enviar reporte"} <ArrowRight size={17} aria-hidden="true" />
              </button>
            </form>
          </Panel>

          <div className="space-y-6">
            <Panel
              dataGuide="report-device"
              title="Equipo identificado"
              subtitle="Verifica que modelo y serie correspondan al equipo físico."
            >
              <DeviceFacts device={device} extended />
            </Panel>

            <Panel title="Resumen previo al envío">
              <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-center justify-between gap-2">
                  <span>Descripción escrita</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      description.trim()
                        ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {description.trim() ? "Lista" : photo ? "Opcional con foto" : "Pendiente"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Fotografía adjunta</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {photo ? formatBytes(photo.size) : "Sin adjunto"}
                  </span>
                </li>
                {photo && (
                  <li className="flex items-center justify-between gap-2">
                    <span>Confirmación sin datos de paciente</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        confirmed
                          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200"
                          : "bg-amber-100 text-amber-950 dark:bg-amber-950/70 dark:text-amber-200"
                      }`}
                    >
                      {confirmed ? "Confirmada" : "Requerida"}
                    </span>
                  </li>
                )}
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </Workspace>
  );
}

export function Tracking({
  id,
  session,
  onNavigate,
}: Navigation & { id: string; session: Session | null }) {
  const [savedToken, setToken] = useState(
    () => trackedCases().find((item) => item.id === id)?.token ?? "",
  );
  const access: Credentials = savedToken
    ? { caseToken: savedToken }
    : { token: session?.role === "HOSPITAL" ? session.token : undefined };
  const path = casePath(id);
  const authorized = Boolean(access.caseToken || access.token);
  const { data, error, loading, refresh } = useResource<PortalCase>(
    authorized ? `${path}/status` : null,
    access,
    3000,
  );
  const [reply, setReply] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [confirmed, confirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [warning, warn] = useState(
    () => sessionStorage.getItem(`medservice.upload-error.${id}`) || "",
  );
  const [success, setSuccess] = useState("");
  const replyId = useId();
  const replyBox = useRef<HTMLTextAreaElement>(null);
  const answerChoiceKey = `medservice.answer-choice.${id}`;
  const [answeredMessage, setAnsweredMessage] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(answerChoiceKey);
    } catch {
      return null;
    }
  });
  const startedCase = useRef<string | null>(null);
  useEffect(() => {
    if (
      data?.status !== "DRAFT" ||
      startedCase.current === id ||
      warning ||
      sessionStorage.getItem(`medservice.auto-start.${id}`) !== "1"
    )
      return;
    startedCase.current = id;
    setBusy(true);
    void write(
      `${casePath(id)}/submit`,
      undefined,
      { caseToken: access.caseToken, token: access.token },
      `start-agent:${id}`,
    )
      .catch((error) => {
        warn(messageOf(error));
      })
      .finally(() => {
        sessionStorage.removeItem(`medservice.auto-start.${id}`);
        if (startedCase.current === id) {
          setBusy(false);
          refresh();
        }
      });
  }, [id, data?.status, warning, access.caseToken, access.token, refresh]);

  async function perform(operation: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    warn("");
    setSuccess("");
    try {
      await operation();
      sessionStorage.removeItem(`medservice.upload-error.${id}`);
      setSuccess(message);
      refresh();
    } catch (operationError) {
      warn(messageOf(operationError));
    } finally {
      setBusy(false);
    }
  }

  const stage = data ? caseStageIndex(data.status) : 0;
  const canSendReply = Boolean(data && !terminal(data.status));
  const lastMessage = data?.messages.at(-1);
  const answerToConfirm =
    data &&
    canSendReply &&
    !busy &&
    !activeSafety(data.status) &&
    !data.question &&
    data.agentActivity?.status !== "RUNNING" &&
    lastMessage?.author === "AGENT" &&
    answeredMessage !== lastMessage.id
      ? lastMessage
      : undefined;

  function chooseAnswerNextStep(messageId: string, continueChat: boolean) {
    setAnsweredMessage(messageId);
    try {
      sessionStorage.setItem(answerChoiceKey, messageId);
    } catch {
      // The choice still applies in this view if storage is unavailable.
    }
    if (continueChat) replyBox.current?.focus();
    else setSuccess("Gracias. Puedes retomar la conversación aquí cuando lo necesites.");
  }

  return (
    <Workspace
      eyebrow="Seguimiento del reporte"
      title={data ? `Caso ${data.ref}` : "Seguimiento del caso"}
      intro={
        data
          ? `${data.device.model} · ${data.device.hospitalName} (${data.device.location})`
          : undefined
      }
      actions={
        <button className="action-secondary" onClick={() => onNavigate("/equipo")}>
          <ClipboardList size={18} aria-hidden="true" /> Mis reportes
        </button>
      }
    >
      {(!authorized || (error && !data)) && (
        <Panel
          title="Acceso al caso"
          subtitle="Ingresa el código de seguimiento generado cuando creaste el reporte."
        >
          <Feedback message={error} />
          <form
            className="mt-3 max-w-xl space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              setToken(String(new FormData(event.currentTarget).get("trackingToken")).trim());
              refresh();
            }}
          >
            <label className="field-label">
              Código de seguimiento
              <input
                name="trackingToken"
                type="password"
                required
                autoComplete="off"
                className="field"
              />
            </label>
            <button className="action" type="submit">
              Abrir caso
            </button>
          </form>
        </Panel>
      )}
      {loading && <Loading label="Cargando información del reporte…" />}
      {data && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-guide="tracking-summary">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Estado y prioridad
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusChip status={data.status} />
                <PriorityChip priority={data.priority} />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Registro y actualización
              </p>
              <p className="mt-2 text-sm font-semibold text-brand-navy dark:text-slate-100">
                Creado: {dateLabel(data.createdAt, data.device.timezone)}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Último cambio: {dateLabel(data.updatedAt, data.device.timezone)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Visita técnica
              </p>
              {data.schedule ? (
                <p className="mt-2 text-sm font-semibold text-brand-navy dark:text-slate-100">
                  {dateLabel(data.schedule.start, data.device.timezone)}
                </p>
              ) : (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Pendiente de programación
                </p>
              )}
              {data.customerReceivedAt && (
                <p className="mt-0.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  Recepción confirmada
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Evidencia y seguridad
              </p>
              <p className="mt-2 text-sm font-semibold text-brand-navy dark:text-slate-100">
                {data.attachments.length}{" "}
                {data.attachments.length === 1 ? "fotografía" : "fotografías"}
              </p>
              <p
                className={`mt-0.5 text-xs font-medium ${data.safetyEscalated ? "text-red-800 dark:text-red-300" : "text-slate-600 dark:text-slate-400"}`}
              >
                {data.safetyEscalated
                  ? "Escalamiento de seguridad P1 activo"
                  : "Sin escalamiento P1"}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-brand-navy dark:text-slate-100">
                Progreso de atención
              </p>
              {activeSafety(data.status) && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-100 px-3 py-0.5 text-xs font-semibold text-red-900 dark:border-red-800/80 dark:bg-red-950/70 dark:text-red-200">
                  <ShieldAlert size={14} aria-hidden="true" /> Programación detenida por revisión de
                  seguridad
                </span>
              )}
              {data.status === "CANCELLED" && (
                <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Caso cancelado
                </span>
              )}
            </div>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {progressStages.map((item, index) => {
                const done = data.status !== "CANCELLED" && index < stage;
                const current = data.status !== "CANCELLED" && index === stage;
                return (
                  <li
                    key={item.label}
                    className={`rounded-xl border px-3 py-2.5 text-xs sm:text-sm ${
                      current
                        ? "border-brand-cobalt bg-brand-cobalt/8 font-semibold text-brand-cobalt dark:border-blue-500 dark:bg-blue-500/15 dark:text-blue-300"
                        : done
                          ? "border-emerald-200 bg-emerald-50 font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                          : "border-slate-200 bg-surface-studio/60 text-slate-600 dark:border-slate-800 dark:text-slate-400"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {done && <CheckCircle2 size={14} aria-hidden="true" />}
                      {item.short}
                    </span>
                    <span className="mt-0.5 block text-xs font-normal text-slate-600 dark:text-slate-400">
                      {item.label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
            <div className="min-w-0 space-y-6">
              {(warning || success || error) && (
                <div className="space-y-3">
                  <Feedback message={warning || error} />
                  <Feedback tone="success" message={success} />
                </div>
              )}
              <SafetyNotice data={data} />
              <AgentActivity activity={data.agentActivity} />

              <Panel
                title="Estado del servicio"
                subtitle="Ventana de atención y avisos emitidos por coordinación."
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusChip status={data.status} />
                  <PriorityChip priority={data.priority} />
                </div>

                {data.schedule && (
                  <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100">
                    <CalendarClock
                      size={18}
                      className="mt-0.5 shrink-0 text-emerald-800 dark:text-emerald-300"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">Visita técnica programada</p>
                      <p className="mt-0.5">
                        De {dateLabel(data.schedule.start, data.device.timezone)} a{" "}
                        {dateLabel(data.schedule.end, data.device.timezone)}.
                      </p>
                    </div>
                  </div>
                )}

                {data.customerReceivedAt && (
                  <p className="mt-4 rounded-xl border border-slate-200 bg-surface-studio p-3 text-sm text-brand-navy dark:border-slate-800 dark:text-slate-100">
                    Recepción confirmada el{" "}
                    {dateLabel(data.customerReceivedAt, data.device.timezone)}.
                  </p>
                )}

                {!data.customerReceivedAt &&
                  ["RESOLUTION_REVIEW", "RESOLVED", "CLOSED"].includes(data.status) &&
                  data.schedule && (
                    <button
                      className="action-secondary mt-4"
                      disabled={busy}
                      onClick={() =>
                        void perform(
                          () => write(`${path}/received`, undefined, access),
                          "Recepción confirmada.",
                        )
                      }
                    >
                      Confirmar recepción
                    </button>
                  )}

                {data.notifications.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                      Notificaciones al hospital
                    </p>
                    {data.notifications.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-blue-950 dark:border-blue-800/80 dark:bg-blue-950/50 dark:text-blue-100"
                      >
                        <p className="text-xs font-medium text-blue-900 dark:text-blue-300">
                          {dateLabel(item.at, data.device.timezone)}
                        </p>
                        <p className="mt-1 text-sm">{item.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel
                dataGuide="tracking-chat"
                title="Conversación"
                subtitle="Historial entre el personal del hospital, el agente de triaje y coordinación."
                badge={
                  <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
                    {data.messages.length}
                  </span>
                }
              >
                <AssistantLimitationsNotice variant="chat" />
                <div className="mb-5">
                  <MessageList messages={data.messages} timezone={data.device.timezone} />
                </div>

                {answerToConfirm && (
                  <div
                    className="mb-4 rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 dark:border-blue-800/70 dark:bg-blue-950/40"
                    role="group"
                    aria-labelledby={`${replyId}-next-step`}
                  >
                    <p
                      id={`${replyId}-next-step`}
                      className="text-sm font-semibold text-brand-navy dark:text-slate-100"
                    >
                      ¿Te quedó clara la respuesta o quieres seguir con el agente?
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="action-secondary"
                        onClick={() => chooseAnswerNextStep(answerToConfirm.id, false)}
                      >
                        Me quedó clara
                      </button>
                      <button
                        type="button"
                        className="action"
                        onClick={() => chooseAnswerNextStep(answerToConfirm.id, true)}
                      >
                        Seguir con el agente
                      </button>
                    </div>
                  </div>
                )}

                {data.question &&
                  !data.messages.some((message) => message.content === data.question) && (
                    <div className="mb-4">
                      <Feedback message={`Pregunta pendiente: ${data.question}`} tone="neutral" />
                    </div>
                  )}

                {canSendReply && (
                  <div className="mb-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <p className="text-sm font-semibold dark:text-slate-100">
                      ¿Se resolvió la falla?
                    </p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      El caso no se cierra por haber leído la respuesta. Confirma el resultado o
                      solicita más ayuda.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(
                        [
                          ["satisfied", "Sí, quedó resuelta y estoy satisfecho"],
                          ["continue", "No, buscar otra solución"],
                          ["maintenance", "Solicitar mantenimiento"],
                        ] as const
                      ).map(([action, label]) => (
                        <button
                          key={action}
                          type="button"
                          className="action-secondary"
                          disabled={
                            busy ||
                            ["SAFETY_ESCALATED", "SAFETY_REVIEW", "DRAFT"].includes(data.status)
                          }
                          onClick={() =>
                            void perform(
                              () =>
                                write(
                                  `${path}/messages`,
                                  { content: resolutionActions[action] },
                                  access,
                                ),
                              "Resultado registrado.",
                            )
                          }
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {canSendReply && (
                  <form
                    className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void perform(async () => {
                        await write(`${path}/messages`, { content: reply.trim() }, access);
                        setReply("");
                      }, "Respuesta enviada.");
                    }}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <label htmlFor={replyId} className="field-label">
                        {data.question ? "Respuesta a la pregunta" : "Información adicional"}
                      </label>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {reply.length} / 4000
                      </span>
                    </div>
                    <textarea
                      ref={replyBox}
                      id={replyId}
                      className="field min-h-24"
                      required
                      maxLength={4000}
                      placeholder="Escribe detalles adicionales o responde a la pregunta del triaje…"
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                    />
                    <button className="action" disabled={busy || !reply.trim()} type="submit">
                      Enviar respuesta
                    </button>
                  </form>
                )}
              </Panel>
            </div>

            <div className="min-w-0 space-y-6">
              <Panel title="Equipo">
                <DeviceFacts device={data.device} extended />
              </Panel>

              {(data.attachments.length > 0 || data.status === "DRAFT") && (
                <Panel
                  title="Evidencia"
                  subtitle="Fotografías adjuntas disponibles para el equipo técnico."
                  badge={
                    <span className="rounded-full border border-slate-200 bg-surface-studio px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-navy dark:border-slate-700 dark:text-slate-100">
                      {data.attachments.length}
                    </span>
                  }
                >
                  {data.attachments.length > 0 && (
                    <ul className="mb-3 space-y-2">
                      {data.attachments.map((file, index) => (
                        <li
                          key={file.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-surface-studio/70 px-3 py-2.5 text-sm dark:border-slate-800"
                        >
                          <button
                            type="button"
                            className="text-link inline-flex items-center gap-1.5"
                            disabled={busy}
                            onClick={() =>
                              void perform(
                                () => downloadPhoto(id, file.id, access),
                                "Fotografía descargada.",
                              )
                            }
                          >
                            <Download size={15} aria-hidden="true" />
                            Descargar fotografía {index + 1}
                          </button>
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                            {file.mimeType.replace("image/", "").toUpperCase()} ·{" "}
                            {formatBytes(file.size)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {data.status === "DRAFT" && (
                    <form
                      className="space-y-4"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void perform(async () => {
                          if (photo && confirmed) {
                            await uploadPhoto(id, photo, access);
                            setPhoto(null);
                          }
                          await write(`${path}/submit`, undefined, access);
                        }, "Reporte enviado.");
                      }}
                    >
                      <PhotoField onChange={setPhoto} onConfirm={confirm} />
                      <button
                        className="action"
                        disabled={busy || Boolean(photo && !confirmed)}
                        type="submit"
                      >
                        Enviar borrador
                      </button>
                    </form>
                  )}
                </Panel>
              )}

              {savedToken && (
                <details
                  data-guide="tracking-details"
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <summary className="cursor-pointer font-semibold text-brand-navy dark:text-slate-100">
                    Datos de seguimiento
                  </summary>
                  <p className="mt-3 break-all font-mono text-xs text-slate-600 dark:text-slate-400">
                    ID del caso: {id}
                  </p>
                  <label className="field-label mt-3">
                    Código de seguimiento
                    <input
                      className="field font-mono text-sm"
                      value={savedToken}
                      readOnly
                      onFocus={(event) => event.target.select()}
                    />
                  </label>
                </details>
              )}
            </div>
          </div>
        </div>
      )}
    </Workspace>
  );
}
