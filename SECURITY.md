# Seguridad y uso de datos

MedSignal es una demostración. Los perfiles del panel son compartidos. Usa información sintética y fotografías sin identificadores personales. La aplicación no está preparada para gestionar datos clínicos reales.

## Si detectas un problema

Comunícalo por un canal privado a la persona responsable del repositorio. Incluye el componente afectado, la versión o commit, el impacto observado y los pasos mínimos para reproducirlo con datos ficticios.

No publiques en issues, pull requests o capturas credenciales, enlaces firmados, tokens de seguimiento, registros sin filtrar ni datos de pacientes. Si una credencial quedó expuesta, avisa de inmediato al responsable para que pueda revocarla, sustituirla y revisar su uso.

## Al trabajar con el proyecto

- Conserva las credenciales de servicio, de firma y de Gemini en el servidor. Todo valor con prefijo `VITE_` puede llegar al navegador.
- Usa un proyecto de desarrollo separado para probar escrituras. Los ejemplos del [entorno local](docs/desarrollo.md) distinguen las claves públicas de los secretos del servidor.
- Para modificar acceso por rol, adjuntos o revisión de seguridad, incluye pruebas del caso autorizado y del acceso rechazado.
- Al revisar un despliegue, comprueba el dominio, la audiencia y los cambios pendientes en Lovable.
