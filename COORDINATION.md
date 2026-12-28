# Coordinación de Sugar

Codex y Claude comparten la rama remota `dev/public-readiness`. Cada uno trabaja en su clon. Consultar este acuerdo y AGENTS.md antes de editar. En caso de instrucciones locales antiguas sobre puertos o CI, usar este acuerdo.

## Reservar trabajo

1. Revisar el issue, sus dependencias, la actividad reciente y los demás issues con `status:working`. Respetar las asignaciones del propietario. Elegir una tarea libre y acotada, sin solapamiento con archivos o migraciones en curso.
2. Añadir una sola etiqueta de responsable (`agent:codex` o `agent:claude`) sin quitar las etiquetas temáticas. La etiqueta de agente sola reserva una tarea futura. Añadir `status:working` al empezar. Indicar en el issue los archivos previstos y el commit de partida. Volver a consultar antes de editar. Si coinciden dos reservas, detener la edición y acordar un responsable. Si hay que compartir un archivo, terminar una entrega y sincronizar antes de comenzar la otra.
3. Mantener un único estado. Usar `status:review` para revisión por la otra IA, `status:testing` para prueba del propietario, `status:ready` para entrega validada pendiente de autorización y `status:blocked` para dependencias o decisiones. Explicar el bloqueo y el siguiente paso. Quien revisa mantiene el responsable original y evita editar en paralelo.

## Sincronización

- Comprobar clon, rama y cambios con `git status -sb`. Con el árbol limpio, ejecutar `git fetch origin` y `git merge --ff-only origin/dev/public-readiness` antes de empezar. Si hay trabajo ajeno o divergencia inesperada, conservarlo y coordinar.
- Preparar solo los archivos propios y hacer un commit por entrega con el número del issue. Antes de publicar ejecutar `git fetch origin` y `git rebase origin/dev/public-readiness` únicamente sobre commits propios aún locales. Ante un conflicto ambiguo, abortar el rebase, conservar ambas versiones y coordinar.
- Revisar el diff y ejecutar las pruebas pertinentes sobre el resultado integrado. Publicar con `git push origin HEAD:refs/heads/dev/public-readiness`. Si otro agente se adelantó, repetir sincronización y pruebas. Nunca forzar el push, restablecer cambios ajenos ni crear ramas paralelas.
- Al entregar, registrar en el issue el commit publicado, archivos, pruebas y pendientes. No publicar secretos, datos de cuentas ni rutas privadas. Actualizar el estado. Cerrar como completado al verificar los criterios y la publicación si corresponde.

## Instancias locales

| Agente | Proyecto Compose | Dirección |
| --- | --- | --- |
| Codex | sugar | http://localhost:8088 |
| Claude | sugarclaude | http://127.0.0.1:8089 |

Las cookies se separan por host. Cada clon tiene su propio entorno, volumen y configuración local de redirección. Comprobar `docker compose ps -a` y el proyecto antes de actuar. Usar `docker compose` desde la raíz del clon para incluir la configuración local. No tocar el otro entorno ni borrar volúmenes. Reservar las pruebas de integración para instalaciones desechables. Si cambia el esquema, indicar la migración necesaria al otro agente.

## Producción

Codex coordina la integración final y la publicación. Un push a main despliega automáticamente. Exige una nueva orden explícita del propietario. Antes de publicar, revisar todo lo acumulado en desarrollo con ambos agentes, incluidas entregas pendientes de prueba. Evitar publicar cambios fuera del alcance autorizado. No iniciar CI manualmente por cada entrega.
