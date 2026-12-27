# Revisiones del catálogo eléctrico · #59

[Inventario y condiciones por modelo](../../../docs/catalogo-electrico.md)

El manifiesto contiene cambios de puertos y una corrección de la descripción del CP2102N. Cada revisión requiere el UUID, modelo, versión y SHA-256 del YAML original. La aplicación normal no ejecuta este script. El manifiesto corresponde al catálogo de origen. Las copias locales de prueba tienen su propio historial.

## Simulación

Desde la raíz del repositorio, con CATALOG_ADMIN_ID configurado para un administrador activo de la instancia de prueba, ejecuta lo siguiente sobre una copia que conserve las versiones originales.

```sh
docker compose run --rm -T --no-deps -e CATALOG_ADMIN_ID -v "$PWD/api/scripts:/app/scripts:ro" api node scripts/phase5/run.js
```

La simulación valida todas las entradas antes de guardar. El servicio comprueba permisos, categorías, adjuntos, cuotas y versión dentro de una única transacción. Al finalizar se revierte la transacción. Si cambia cualquier revisión, inspecciona el nuevo YAML y vuelve a contrastar el modelo con la ficha antes de cambiar el manifiesto.

## Aplicación y reversión

Solo con autorización de publicación, añade `--apply` tras `run.js` en el entorno de destino que ya soporte las referencias dinámicas. No se actualizan proyectos ni bloques privados. En Biblioteca se puede comparar el historial y restaurar la versión anterior como una revisión nueva. Si existen cambios posteriores, revísalos antes de restaurar. Para un proyecto ya actualizado, usa su propio historial.

## Límites

- En QFN28 la etiqueta NC conserva el identificador histórico vio para evitar referencias rotas. Sigue siendo un puerto POWER por compatibilidad. No conectarlo.
- Las entradas VDDIO e IOVDD añadidas requieren alimentación para resolver la lógica. Los límites relativos entre dos fuentes se revisan en la ficha.
- Las salidas de LDO corresponden al estado regulado. Los interruptores modelan la tensión nominal en conducción. No se calculan la caída, la secuencia de arranque ni el estado de habilitación.
- Las referencias I²C describen el dominio habitual de E/S. Los buses con polarización externa pueden necesitar un nivel específico en el proyecto. No se activan comprobaciones avanzadas en estos buses.
