# MedService · Pase de guardia (Community Panel para Deska)

Panel comunitario de Deska (`sdk: 8`, solo lectura) que importa manualmente el JSON descargado desde **Descargar bitácora** (perfil **Seguridad** en MedService Agent), muestra los datos mínimos para pase de guardia y expone la acción MCP `resumir_expediente`.

## Archivos

- `panel.json`: manifiesto del panel (`permissions: ["agent"]`, `network: []`, `sdk: 8`) y esquema de `resumir_expediente`.
- `index.html`, `app.css`, `app.js`, `handoff.js`, `icon.svg`: interfaz y lógica sin dependencias externas ni CDN.
- `handoff.test.mjs`: pruebas unitarias con `node --test`.

## Cargar el panel en Deska

1. Abre Deska de escritorio (`>= 1.26.0` con soporte de paneles MCP `sdk: 8`).
2. Ve a **Marketplace → Tuyos → Mis paneles → Crear un panel → Cargar una carpeta**.
3. Selecciona únicamente la carpeta `integrations/deska/medservice-handoff` (no la raíz del repositorio).

## Probar en local sin Deska

```sh
node --test integrations/deska/medservice-handoff/handoff.test.mjs
```

## Flujo con MedService Agent

1. En MedService Agent, crea un reporte sintético y descarga la bitácora JSON con el perfil **Seguridad** (`demo-seguridad` → **Descargar bitácora**).
2. En este panel dentro de Deska, pulsa **Importar bitácora JSON** y selecciona el archivo descargado.
3. En Deska puedes probar `resumir_expediente` con **Probar una acción** o conectar el panel a una tarea supervisada.
