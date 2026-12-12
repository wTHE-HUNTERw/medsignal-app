# Seguimiento hasta resolución

- El hospital tiene tres acciones en seguimiento: confirmar resolución y satisfacción, buscar otra alternativa o solicitar mantenimiento.
- «Me quedó clara» no confirma reparación. La conformidad usa una acción explícita y requiere orientación verificada o reporte técnico completado. El cierre conserva la aprobación humana y los bloqueos de seguridad.
- Una respuesta como «sigue igual» después de la orientación solicita alternativas. Se reutiliza Gemini y la búsqueda fundamentada existentes, con el presupuesto compartido de tres consultas web por caso; no se inventan instrucciones ni se hacen búsquedas ilimitadas.
- Sin alternativa verificada, se registra una solicitud interna de mantenimiento. El flujo de clasificación genera el borrador con reporte y la ventana compatible más próxima encontrada. Si faltan datos, se siguen solicitando; no se inventan técnicos ni citas.
- El reporte incluye equipo, folio, prioridad, conversación, orientación y fuentes. Las órdenes programadas se conservan y el técnico recibe una notificación interna cuando el hospital informa que la falla persiste.
- Tras intervención del técnico se solicita conformidad nuevamente. Una nueva incidencia revoca el consentimiento anterior y las aprobaciones de cierre.

## Límites explícitos

La solicitud, las aprobaciones y las notificaciones son internas de MedSignal. No hay llamadas, correo ni WhatsApp reales conectados. La cita sigue requiriendo aprobación y programación por coordinación; una propuesta no es una reserva confirmada. No se cambiaron credenciales ni el proveedor de IA, ni se agregó esquema de base de datos. Sigue pendiente el control atómico de doble reserva documentado en la auditoría y aceptado temporalmente por el usuario.

La orientación no autoriza reparaciones invasivas ni liberación clínica. Las condiciones peligrosas siguen el circuito de seguridad. La resolución remota confirmada queda documentada para revisión y aprobación de cierre, no se cierra automáticamente por decisión del modelo.
