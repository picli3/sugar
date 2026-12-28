# Coordinación de Sugar

Cada issue tiene su propia rama. `develop` reúne las entregas de Codex y Claude para probarlas en local. `main` publica en producción. Este flujo sustituye las instrucciones de usar `dev/public-readiness` que puedan aparecer en issues anteriores. Esa rama se conserva como historial.

## Reservar trabajo

1. Revisar el issue, sus dependencias, la actividad reciente y los demás issues con `status:working`. Respetar las asignaciones del propietario. Elegir una tarea libre y acotada, sin solapamiento con archivos o migraciones en curso.
2. Añadir una sola etiqueta de responsable (`agent:codex` o `agent:claude`) sin quitar las etiquetas temáticas. La etiqueta de agente sola reserva una tarea futura. Añadir `status:working` al empezar. Indicar en el issue los archivos previstos y el commit de partida. Volver a consultar antes de editar. Si coinciden dos reservas, detener la edición y acordar un responsable. Si hay que compartir un archivo, terminar una entrega y sincronizar antes de comenzar la otra.
3. Mantener un único estado. Usar `status:review` para revisión por la otra IA, `status:testing` para prueba del propietario, `status:ready` para entrega validada pendiente de autorización y `status:blocked` para dependencias o decisiones. Explicar el bloqueo y el siguiente paso. Quien revisa mantiene el responsable original y evita editar en paralelo.

## Una rama y una PR por issue

1. Comprobar el clon y `git status -sb`. Si hay trabajo ajeno, conservarlo. Actualizar las referencias con `git fetch origin`.
2. Crear una rama desde la última integración con `git switch --no-track -c codex/71-acceso origin/develop`. Claude usa el prefijo `claude/`. Sustituir el número y la descripción. Para continuar una tarea ya publicada usar su rama existente.
3. Incluir solo archivos del issue y hacer commits con el número correspondiente. Revisar `git diff --check` y ejecutar pruebas locales. Si develop avanzó, incorporar `origin/develop` en la rama del issue y repetir las pruebas. Resolver conflictos en esa rama antes de integrar. No forzar pushes.
4. Publicar con `git push -u origin HEAD` desde la rama del issue. Abrir una PR con `gh pr create --base develop` incluyendo el issue, pruebas, migraciones y pendientes. Si faltan permisos, conservar los archivos y dejar constancia del bloqueo. Evitar commits parciales.
5. Pasar a `status:review`. Revisar el diff contra develop, el resultado combinado y las dependencias. Codex coordina la integración de las PR en develop. No publicar directamente en develop. Registrar la PR y el commit integrado en el issue.
6. Actualizar la vista integrada, verificar el resultado y pasar a `status:testing`. Tras la validación del propietario usar `status:ready`. Cerrar al verificar los criterios y la publicación si corresponde. No publicar secretos ni datos privados.

## Instancias locales

| Uso | Proyecto Compose | Dirección |
| --- | --- | --- |
| Integración de develop | sugar | http://localhost:8088 |
| Trabajo de Claude | sugarclaude | http://127.0.0.1:8089 |

Las cookies se separan por host. Cada clon tiene su propio entorno, volumen y configuración local de redirección. Comprobar `docker compose ps -a` y el proyecto antes de actuar. Usar `docker compose` desde la raíz del clon para incluir la configuración local. No tocar el otro entorno ni borrar volúmenes. Reservar las pruebas de integración para instalaciones desechables. Si cambia el esquema, indicar la migración necesaria al otro agente.

El puerto 8088 debe mostrar únicamente una compilación de develop. No montar archivos sin integrar ni reconstruir esa instancia desde una rama de issue. La instancia 8089 puede mostrar el trabajo aislado de Claude. Las bases de datos se mantienen independientes.

En el clon de integración, con el árbol limpio, ejecutar `git switch develop` y `./scripts/preview-develop.sh`. Añadir `--migrate` si la entrega requiere migraciones, tras respaldar la base local. El comando actualiza por avance rápido, reconstruye API y web y comprueba la disponibilidad. Anotar el commit probado.

## Producción

Codex revisa el conjunto `origin/main..origin/develop` y confirma que el commit es el probado. Si entraron nuevas entregas, volver a validarlas antes de incluirlas. Con una nueva orden explícita del propietario, promover únicamente la versión aprobada de develop a main. El push a main activa GitHub Actions y el despliegue. Verificar la ejecución y el servicio público. No iniciar CI manualmente por cada PR.
