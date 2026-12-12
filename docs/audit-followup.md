# Seguimiento de auditoría — 2026-12-12

Se revisó `auditoria-problemas.md` contra el repositorio actualizado, no solo contra
el commit antiguo auditado. Se conservaron Gemini 3.8 Flash, los tres equipos de
demostración, el clip actual y la nueva orientación con manuales/fuentes oficiales
de `8836a53`. No se cambiaron claves, integraciones generadas ni migraciones.

## Guía continua

- Abrir una serie/QR inicia una nueva guía, incluso si antes se había cerrado.
- El modo y paso se guardan en sessionStorage; la ayuda activa continúa al crear
  el caso y al montar los controles asíncronos de seguimiento, también en móvil.
- Llegar al último paso no significa terminar: se enfoca la acción y la guía
  continúa. “Necesito más ayuda” conserva la asistencia.
- Solo “Sí, estoy satisfecho” marca la guía como satisfecha. Pausar, cerrar o Esc
  no equivalen a satisfacción. Esa confirmación tampoco cierra el caso técnico,
  confirma una visita ni libera un equipo.

## Resultado por hallazgo

| Auditoría | Resultado en esta rama |
| --- | --- |
| 1.1 Health/readiness sin secreto | Corregido: health independiente, readiness JSON/503; configuración dentro del manejo de errores. |
| 1.2 Emergencias con texto clínico | Corregido: P1 se conserva; el texto fuera de alcance o identificable se resguarda, no se usa para diagnóstico. |
| 1.3 Señales/negaciones | Corregidos los ejemplos aportados: toque singular, arco eléctrico, tampoco/o, verbos negados y batería “muerta”. No es garantía de interpretar todo lenguaje posible. |
| 1.4 Doble reserva concurrente | **Pendiente crítico**: requiere transacción/restricción PostgreSQL gestionada por Lovable. Por decisión expresa del usuario, la agenda se mantiene habilitada. |
| 1.5 Doble decodificación | Corregido: no se vuelve a decodificar el splat ya decodificado por el router; entradas con porcentajes no producen URIError/500. |
| 2.1 Equipo retirado rompe cola | Corregido en listas de casos y órdenes con un marcador seguro; no se sustituye por otro equipo ni se permite operar sobre identidad desconocida. |
| 2.2 Cola/tiempos | Mitigado: GET de cola no lanza análisis ajenos; extracción, planificación y búsquedas comparten presupuesto de llamadas IA de 22 s. Fallos no se silencian y se intenta persistir FAILED. No es un límite duro sobre latencia de BD ni reemplaza una cola durable. |
| 2.3 Archivos PENDING/subidas internas | Corregido: reservas nuevas con TTL de cinco minutos, limpieza en presign/submit y compatibilidad conservadora con reservas antiguas. Una evidencia interna no reinicia el triaje ni invalida la orden. |
| 2.4 Agenda de ocho horas | Mitigado: se exploran hasta 168 horas candidatas por ventana configurada, con una consulta de ocupación por técnico/transacción. UI advierte y no intenta programar propuestas vencidas; editar genera una nueva propuesta/aprobación. No se inventan horarios laborales fuera del catálogo. |
| 2.5 Privacidad/cuerpos/cabeceras | Corregidos los ejemplos de teléfono, CURP y nombre; lectura por chunks con máximo en bytes y cabeceras también en descargas. Regex no equivale a anonimización clínica universal. |
| 3.1 Clarificación/respaldo | Corregido: clarificación de impacto alcanzable una vez; respaldo dañado/faltante no se trata como disponible. |
| 3.2 Formularios | Corregida selección del técnico tras carga, ventana futura inicial y validación de hasta 20 repuestos de 100 caracteres. |
| 3.3 Métricas/búsqueda/paginación/volumen | **Pendiente**: filtros/KPIs globales, lookahead de página, zona horaria de aprobaciones, paginación de aprobaciones a gran escala y almacenamiento separado/retención de claves de idempotencia. No se borró historial para ocultar el problema. |
| 3.4 Borrador sin foto/extensión | Corregido: se puede añadir descripción a DRAFT y descargar PNG/WebP con su extensión. |
| 3.5 Polling | Corregido: no hay nuevas peticiones periódicas tras 401/403/404; refresh manual vuelve a intentarlo. Readiness tiene backoff y máximo de reintentos. |
| 3.6 Clip | Mitigado: solo avatares animados crean WebGL; avisos estáticos usan ilustración, el toque pausa el movimiento y se evita transición de posición durante la guía. Sigue pendiente perfilar/reducir renders durante scroll. |
| DX / lint | Formato de fuentes editables normalizado, política EOL y Prettier compatible con CRLF. Las integraciones generadas no se reescribieron: solo se excluyen de la regla de formato, no del resto del lint. Persisten avisos de Fast Refresh. |
| DX / archivo legado | No se encontró `AgentClip3D.tsx` en la versión actual; no se eliminó código del usuario por una referencia de una revisión anterior. |
| DX / act | No se reprodujeron advertencias act en la última ejecución de la suite. |
| DX / modo producción | `MEDSIGNAL_DEMO_ENABLED=false` rechaza la configuración demo con JSON/503, sin aceptar sus tokens. **No implementa autenticación productiva**; necesita catálogo y acceso reales antes de producción. |

## Pendiente de base de datos: no resuelto mediante bloqueo en memoria

La condición de carrera entre casos distintos permanece. La caché de ocupación
reduce consultas al preparar propuestas; no proporciona exclusión mutua.

Pedir a Lovable una operación transaccional de programación que:

1. Valide organización, técnico, permisos, aprobación vigente y versión del caso.
2. Reserve el rango `[inicio, fin)` con exclusión por organización/técnico y
   solapamiento, o serialización transaccional equivalente.
3. Guarde reserva y cambio de estado del caso en la misma transacción.
4. Sea idempotente y libere/modifique reservas bajo los mismos controles.
5. Pruebe dos casos concurrentes: solo uno debe confirmar el mismo rango.

No presentar esta demo como sistema productivo con garantía de agenda sin ese
cambio y sus pruebas contra PostgreSQL real. El usuario eligió mantener agenda y
señalar el riesgo en vez de bloquear confirmaciones temporalmente.

## Verificación

Ejecutar `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`.
Las pruebas mockean IA/almacenamiento cuando corresponde: no consumen claves
reales, ni validan un despliegue remoto o atomicidad entre Workers. En despliegue
comprobar manualmente demo → reporte → seguimiento, errores de carga, reanudación,
pausa y satisfacción, y la vista móvil. No hay conexión nueva a un CRM/ERP.
