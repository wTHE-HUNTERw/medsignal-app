# Arquitectura de MedSignal

[Inicio](../README.md) · [Configuración local](desarrollo.md) · [Flujo de colaboración](../CONTRIBUTING.md)

## Recorrido de un reporte

```mermaid
flowchart TD
    A["Portal del hospital"] --> B["API de servicio"]
    B --> C{"¿Hay señales de riesgo?"}
    C -->|Sí| D["P1 · Revisión de seguridad"]
    C -->|No| E["Reglas locales y extracción opcional con Gemini"]
    E -->|Riesgo detectado| D
    E -->|Faltan datos| F["Pregunta de seguimiento"]
    F -->|Respuesta del hospital| B
    E -->|Datos suficientes o límite de preguntas| G["Revisión de coordinación"]
    G --> H["Orden aprobada y visita"]
    H --> I["Revisión de cierre"]
```

El servidor valida el acceso y las transiciones del caso. El rol de seguridad decide cómo continuar después de una alerta. En la ruta ordinaria, la orden y el cierre requieren autorización humana.

## Límites entre componentes

| Componente | Responsabilidad |
| --- | --- |
| [React y TanStack Start](../src/routes) | Presentan el portal y el panel. Las vistas usan el [cliente REST](../src/lib/api.ts). |
| [API HTTP](../src/lib/medservice/http.server.ts) | Procesa rutas bajo `/api/v1`, valida las entradas y espera el análisis dentro de la solicitud. |
| [Servicio](../src/lib/medservice/service.server.ts) | Controla permisos, conversaciones, revisiones, órdenes y aprobaciones. |
| [Dominio](../src/lib/medservice/domain.ts) | Define las prioridades, transiciones y detección inicial de peligro. |
| [Agente](../src/lib/medservice/agent.server.ts) | Interpreta las respuestas según la pregunta previa y selecciona el siguiente dato faltante. |
| [Gemini](../src/lib/medservice/gemini.server.ts) | Recibe texto filtrado, sin fotografías. El servidor valida los hechos devueltos y conserva el control de las acciones. |
| [Persistencia](../src/lib/medservice/store.server.ts) | Guarda cada caso como documento JSON en Supabase y usa una versión para detectar escrituras concurrentes. |

## Datos y evidencia

El hospital consulta el seguimiento con el token del caso o una sesión autorizada. El panel usa perfiles de demostración. Las [fotografías](../src/lib/medservice/attachments.server.ts) se almacenan en un contenedor privado. Se admiten JPEG, PNG y WebP de hasta 5 MiB por archivo.

El filtrado de texto no garantiza anonimización. Usa reportes y fotografías sintéticos. Consulta el [esquema OpenAPI](../public/openapi.json) al integrar un cliente y contrasta los cambios con los [contratos TypeBox](../src/lib/medservice/contracts.ts).

## Pruebas de referencia

- [Conversación](../src/test/conversation.test.ts) cubre el seguimiento de P1, respuestas breves y datos extraídos por el modelo.
- [Seguridad](../src/test/safety-explosion.test.ts) comprueba variantes del reporte y un caso ordinario.
- [Gemini](../src/test/gemini-summary.test.ts) comprueba el filtrado, el formato de salida y el respaldo local.
- [Navegación](../src/test/app-routing.test.tsx) comprueba que la ruta de inicio apunte a una página válida.
