# Desarrollo local

[Inicio](../README.md) · [Colaboración](../CONTRIBUTING.md) · [Arquitectura](arquitectura.md)

## Comprobar el entorno

Desde la raíz de un clon de `medsignal-app`, usa las mismas versiones de herramientas que [GitHub Actions](../.github/workflows/ci.yml).

```sh
node --version
bun --version
bun install --frozen-lockfile
npm run check
```

La instalación usa Node.js 24 y Bun 1.4.5. Conserva `bun.lock` como único archivo de bloqueo. Si agregas una dependencia, actualiza el manifiesto y el archivo de bloqueo juntos.

| Comando | Uso |
| --- | --- |
| `npm run dev` | Levanta Vite y muestra la URL local en la terminal. |
| `npm run typecheck` | Verifica los tipos de TypeScript. |
| `npm test` | Ejecuta Vitest una vez. |
| `npm run test:watch` | Vuelve a probar al guardar archivos. |
| `npm run build` | Genera el cliente y el servidor de producción. |
| `npm run check` | Ejecuta tipos, pruebas y compilación en ese orden. |

## Probar sin servicios externos

Las pruebas de conversación simulan el almacenamiento y las respuestas de Gemini. No requieren una cuenta de Supabase ni claves de IA.

```sh
npm test -- src/test/conversation.test.ts
```

## Ejecutar el flujo con persistencia

Utiliza un entorno de desarrollo separado, con la tabla `service_requests` y el contenedor privado `case-photos`. El archivo `.env` que administra Lovable contiene la configuración pública del proyecto. Antes de efectuar escrituras, verifica el destino y usa las variables del entorno de desarrollo tanto en cliente como en servidor.

| Configuración | Origen y uso |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Configuración pública del cliente. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Proyecto Supabase usado en el servidor. |
| `SUPABASE_SERVICE_ROLE_KEY` | Credencial privada del servidor para almacenamiento y acceso a registros. |
| `APP_SIGNING_SECRET` | Secreto de al menos 32 caracteres para firmar accesos. Debe mantenerse estable entre reinicios. |
| `GEMINI_API_KEY` | Opcional. Habilita la extracción de hechos y el resumen de texto en el servidor. |

Configura los secretos en el entorno del proceso o en el gestor de secretos del despliegue. No incluyas valores privados en archivos rastreados ni en variables con prefijo `VITE_`.

## Diagnóstico rápido

- **El portal carga, pero falla al crear un caso.** Comprueba la configuración de firma y el proyecto Supabase del servidor. Revisa que la tabla exista en ese entorno.
- **El resumen se genera con reglas locales.** Comprueba que el servidor tenga acceso a Gemini. Un error de conexión, un tiempo de espera agotado o una respuesta inválida activa el respaldo local.
- **GitHub muestra el cambio, pero la página sigue igual.** Comprueba la rama conectada y el estado de [publicación](../CONTRIBUTING.md#publicar-en-lovable).
