# MedSignal

Portal de demostración para reportar fallas de equipos biomédicos, revisar su prioridad y coordinar el servicio técnico.

[Abrir la aplicación](https://bright-start-project-collective.lovable.app/) · [Editar en Lovable](https://lovable.dev/projects/c22e247e-ccd6-4720-b1ea-ca9e3654129d) · [Consultar OpenAPI](public/openapi.json)

> Usa datos sintéticos. El panel tiene perfiles de demostración. El chat registra reportes y no llama a emergencias.

## Colaborar desde GitHub

Este es el repositorio privado que sincroniza el proyecto de Lovable en ambos sentidos. El repositorio de instalación vacío se utiliza únicamente para limitar permisos.

1. Clona el proyecto, actualiza `main` y crea una rama para tu cambio.
2. Ejecuta las pruebas y compila. Abre un pull request hacia `main` y revisa el resultado con el equipo.
3. Al integrar el cambio, Lovable actualiza la vista previa. Los cambios hechos desde su editor también llegan a GitHub. Evita reescribir el historial de `main`.
4. Para actualizar el sitio público, alguien con permiso de publicación debe revisar la vista previa y elegir **Publicar → Publicar cambios** en Lovable. El acceso al repositorio y los permisos de Lovable se administran por separado.

## Desarrollo local

El proyecto utiliza React, TanStack Start y TypeScript. Para instalar y probar con Node.js 24 y npm, ejecuta lo siguiente.

```sh
git clone https://github.com/wTHE-HUNTERw/bright-start-project-collective.git
cd bright-start-project-collective
npm install --legacy-peer-deps --no-package-lock
npm test
npm run build
npm run dev
```

Las pruebas de conversación usan almacenamiento simulado. Para ejecutar el servicio completo se necesita un entorno de desarrollo con la configuración de Supabase y `APP_SIGNING_SECRET`. Configura los secretos solo en el servidor. No incluyas claves privadas en el código, en variables `VITE_*` ni en commits.

## Dónde hacer cambios

| Área | Ruta |
| --- | --- |
| Seguimiento, reportes y panel | [src/views](src/views) |
| Componentes compartidos | [src/components](src/components) |
| Reglas de seguridad y prioridades | [domain.ts](src/lib/medservice/domain.ts) |
| Conversación y análisis | [agent.server.ts](src/lib/medservice/agent.server.ts) y [service.server.ts](src/lib/medservice/service.server.ts) |
| Resumen y extracción con Gemini | [gemini.server.ts](src/lib/medservice/gemini.server.ts) |
| Pruebas | [src/test](src/test) |

El servidor comprueba las señales de peligro antes de consultar al modelo. Ante un riesgo conocido, detiene las preguntas y escala a P1 para revisión humana. En reportes ordinarios, Gemini recibe texto filtrado y propone hechos estructurados. Si falta `GEMINI_API_KEY` o falla la consulta, se usan reglas locales. Las fotos quedan fuera de esa consulta.
