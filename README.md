<p align="center">
  <img src="docs/assets/medsignal.svg" width="100%" alt="MedSignal · Gestión de servicio técnico para equipos médicos" />
</p>

<p align="center">
  <a href="https://bright-start-project-collective.lovable.app/"><strong>Abrir la demo</strong></a>
  &nbsp; · &nbsp;
  <a href="docs/arquitectura.md">Arquitectura</a>
  &nbsp; · &nbsp;
  <a href="CONTRIBUTING.md">Guía de colaboración</a>
  &nbsp; · &nbsp;
  <a href="https://lovable.dev/projects/c22e247e-ccd6-4720-b1ea-ca9e3654129d">Editor en Lovable</a>
</p>

<p align="center">
  <a href="https://github.com/wTHE-HUNTERw/medsignal-app/actions/workflows/ci.yml"><img alt="Estado de las pruebas en main" src="https://github.com/wTHE-HUNTERw/medsignal-app/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
</p>

# MedSignal

Cuando falla un equipo médico, el hospital necesita saber qué reportar y quién dará seguimiento. **MedSignal reúne la conversación, la prioridad y la orden de servicio en un solo caso**, desde la lectura del QR hasta el cierre de la visita.

> [!IMPORTANT]
> Esta aplicación es una demostración con perfiles compartidos. Usa solo datos ficticios. El chat no contacta a los servicios de emergencia.

## Prueba el flujo con un ultrasonido

1. Entra al [portal del hospital](https://bright-start-project-collective.lovable.app/equipo) e identifica el **UltraGo 200** con la serie `UG2-001847`.
2. Escribe *«El equipo no enciende»*. Cuando el agente pregunte si hay otro equipo disponible, responde *«No»*.
3. El caso queda en **P2**. Conserva el folio y ábrelo en el [panel de servicio](https://bright-start-project-collective.lovable.app/panel) con el perfil de coordinación para revisar la orden.

Los reportes de la demo se guardan en una bandeja compartida. Para probar sin crear casos allí, ejecuta [las pruebas locales](src/test/conversation.test.ts).

## Cómo se determina la prioridad

| Prioridad | Situación reportada | Siguiente paso |
| --- | --- | --- |
| **P1 · Crítica** | Hay una señal de riesgo, como humo o una descarga eléctrica. | Se detienen las preguntas rutinarias y la programación hasta la revisión de seguridad. |
| **P2 · Alta** | El equipo está fuera de servicio y no existe respaldo. | Coordinación revisa la intervención. |
| **P3 · Media** | La falla es parcial o hay un equipo de respaldo. | Coordinación evalúa la visita. |
| **P4 · Baja** | La solicitud no afecta el funcionamiento, como un mantenimiento preventivo. | El equipo revisa la solicitud ordinaria. |

El servidor comprueba primero las señales de peligro. Para otros reportes, Gemini puede extraer datos del texto filtrado. Si faltan datos, el agente hace hasta dos preguntas y deja lo que siga pendiente para revisión humana. [Ver las reglas y sus pruebas →](docs/arquitectura.md)

## Integración con Deska (panel comunitario y acción MCP)

El panel comunitario aislado [MedService · Pase de guardia](integrations/deska/medservice-handoff) importa un archivo JSON de bitácora exportado desde MedService Agent, muestra una instantánea mínima de qué queda pendiente y expone la acción MCP de solo lectura `resumir_expediente` (`sdk: 8`).

1. **Cargar el panel en Deska:** abre Deska de escritorio (`>= 1.26.0`), ve a **Marketplace → Tuyos → Mis paneles → Crear un panel → Cargar una carpeta** y selecciona **únicamente** la carpeta `integrations/deska/medservice-handoff` (no la raíz del repositorio).
2. **Obtener un JSON de demo:** en MedService Agent crea un reporte sintético (por ejemplo con `UG2-001847`), entra al [panel de servicio](https://bright-start-project-collective.lovable.app/panel) con el perfil **Seguridad** (`demo-seguridad`), abre el caso y pulsa **Descargar bitácora**.
3. **Importar y conectar a una tarea:** dentro del panel en Deska, pulsa **Importar bitácora JSON** y elige el archivo descargado. Prueba la acción desde **Probar una acción** (`resumir_expediente`) o conecta el panel a una tarea supervisada con la instrucción:
   > *«Usa `resumir_expediente` del panel MedService y redacta un pase de turno de tres líneas. Indica qué está pendiente sin aprobar ni programar nada.»*
4. **Pruebas locales del panel:**
   ```sh
   node --test integrations/deska/medservice-handoff/handoff.test.mjs
   ```

## Desarrollo local

Usa **Node.js 24** y **Bun 1.4.5**. Bun instala las versiones de `bun.lock` y npm ejecuta los scripts.

```sh
git clone https://github.com/wTHE-HUNTERw/medsignal-app.git
cd medsignal-app
bun install --frozen-lockfile
npm run check
npm run dev
```

La verificación local ejecuta TypeScript, Vitest y la compilación sin claves privadas. Para trabajar con casos y fotos, consulta la [configuración del servidor](docs/desarrollo.md).

## Guía del repositorio

| Para trabajar en… | Empieza aquí |
| --- | --- |
| Portal, panel y navegación | [Vistas](src/views) · [Componentes](src/components) · [Rutas](src/routes) |
| Conversación y prioridad | [Agente](src/lib/medservice/agent.server.ts) · [Reglas](src/lib/medservice/domain.ts) · [Gemini](src/lib/medservice/gemini.server.ts) |
| API y persistencia | [Rutas HTTP](src/lib/medservice/http.server.ts) · [Servicio](src/lib/medservice/service.server.ts) · [Almacenamiento](src/lib/medservice/store.server.ts) |
| Pruebas y entrega | [Vitest](src/test) · [GitHub Actions](.github/workflows/ci.yml) · [Publicación](CONTRIBUTING.md#publicar-en-lovable) |
| Panel Deska (MCP) | [MedService · Pase de guardia](integrations/deska/medservice-handoff) |

**GitHub y Lovable** sincronizan la rama `main` en ambos sentidos. La versión pública cambia cuando un editor elige **Publicar cambios** en Lovable.
