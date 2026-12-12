# Colaborar en MedSignal

[Inicio](README.md) · [Desarrollo local](docs/desarrollo.md) · [Arquitectura](docs/arquitectura.md)

Trabaja en [medsignal-app](https://github.com/wTHE-HUNTERw/medsignal-app). Lovable sigue la rama `main` de este repositorio. Quien tenga acceso a GitHub puede proponer cambios según su rol. Para publicar desde Lovable también necesita acceso de edición en el proyecto.

## Preparar un cambio

1. Consulta el [historial de cambios](https://github.com/wTHE-HUNTERw/medsignal-app/commits/main/) antes de abrir una rama. Las ediciones hechas en Lovable también aparecen aquí.
2. Con el directorio de trabajo limpio, actualiza la rama principal y crea una rama corta.

```sh
git switch main
git pull --ff-only
git switch -c fix/seguimiento-del-caso
```

3. Implementa el cambio. Si modificas una regla de prioridad, añade una prueba que reproduzca el reporte original y otra con una negación o una respuesta breve.
4. Ejecuta `npm run check` y revisa `git diff`. Incluye únicamente los archivos relacionados. Comprueba que los ejemplos y las capturas sean ficticios.
5. Sube la rama y abre un [pull request](https://github.com/wTHE-HUNTERw/medsignal-app/compare) hacia `main`. Describe cómo reproducir el cambio y revisa el resultado de [CI](https://github.com/wTHE-HUNTERw/medsignal-app/actions/workflows/ci.yml).

Evita trabajar simultáneamente sobre el mismo archivo desde GitHub y el editor. Si Lovable ya incorporó otro cambio a `main`, integra la versión nueva en tu rama y repite las pruebas. Conserva el historial compartido y evita los envíos forzados.

## Publicar en Lovable

| Paso | Qué comprobar |
| --- | --- |
| Integrar | El commit esperado aparece en `main` y las comprobaciones pasan. |
| Sincronizar | El [editor de MedSignal](https://lovable.dev/projects/c22e247e-ccd6-4720-b1ea-ca9e3654129d) muestra el cambio recibido desde GitHub. |
| Revisar | Abre el portal y el panel en la vista previa. Revisa también los cambios pendientes de otros colaboradores. |
| Publicar | En **Publicar**, comprueba el dominio y la audiencia. Revisa los avisos y elige **Publicar cambios**. |
| Verificar | Abre la [versión pública](https://bright-start-project-collective.lovable.app/) en una pestaña nueva y verifica el resultado. |

Si el resultado falla, crea un commit de reversión del cambio responsable, vuelve a ejecutar las pruebas y repite el proceso de publicación. Los cambios sobre registros de la aplicación requieren revisión aparte.

## Reportar problemas

Abre un [issue](https://github.com/wTHE-HUNTERw/medsignal-app/issues/new/choose) con pasos reproducibles. Para problemas de acceso, secretos expuestos o datos sensibles, sigue la [guía de seguridad](SECURITY.md).
