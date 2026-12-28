# Arquitectura del API

El backend sigue usando Express y PostgreSQL. Las rutas se organizan por funcionalidad y comparten políticas de acceso explícitas.

## Arranque y composición

- `src/server.js`: punto de entrada de Docker y `npm start`. Verifica el rol restringido y la versión del esquema sin DDL, obtiene el secreto de sesión, crea la aplicación, inicia explícitamente el sincronizador y abre el puerto HTTP.
- La imagen Docker usa UID/GID 1000; Compose restringe capacidades, escrituras y procesos. Ver [política y compatibilidad de archivos privados](../deploy/containers/README.md). Las migraciones/alta inicial se ejecutan aparte con `npm run migrate`; ver `deploy/database/README.md`.
- `/api` aplica caché privada sin almacenamiento y controles de Origin/Fetch Metadata antes de procesar escrituras. Configurar `PUBLIC_ORIGIN` al usar un dominio/proxy HTTPS; ver [modelo de cookies, CSP y caché](../deploy/headers/README.md). Los cuerpos de escritura deben usar `application/json`; no se habilita CORS.
- `src/app.js`: `createApp({ q, transaction, secret, enqueue, syncOne, callProvider?, sessionSecure? })` configura Express y conecta repositorios, servicios y rutas. No ejecuta migraciones, consultas, `listen()` ni trabajos periódicos. Puede importarse y crear aplicaciones para pruebas con dependencias controladas.
- `src/db.js`: pool PostgreSQL, transacciones, inicialización y secreto persistente. `transaction(fn)` entrega a `fn` una función `tx(sql, args)` ligada a la misma conexión; confirma o revierte y libera la conexión.
- `src/shared/http.js`: adaptación de promesas a Express, errores de dominio con estado HTTP, validación de texto y traducción de errores a las respuestas JSON existentes.

## Dónde añadir código

| Funcionalidad | Rutas HTTP | Reglas y operaciones | Consultas |
| --- | --- | --- | --- |
| Sesiones | `auth/routes.js` | `auth/service.js`; `auth/policies.js` para roles y acceso a proyectos | `users/repository.js` |
| Usuarios y preferencias | `users/routes.js` | `users/service.js` | `users/repository.js` |
| Proyectos, configuración, revisiones y enlaces | `projects/routes.js` | `projects/service.js`; `projects/validation.js` para destinos GitHub | `projects/repository.js` |
| Biblioteca y versiones de bloques | `blocks/routes.js` | `blocks/service.js` | `blocks/repository.js` |
| Galería y contenido público | `images/routes.js` | `images/service.js`; `images.js` para bytes y migración de imágenes incrustadas | `images/repository.js`; la migración usa el `tx` recibido |
| Categorías e iconos | `categories/routes.js` | `categories.js`, `category-icons.js` | Se conserva el módulo existente `categories.js`, con la función de consulta explícita |
| Validación YAML | `documents.js` | `model.js`, `categories.js` | Validación de categorías mediante `q` explícito |
| IA | Registro existente `registerAi()` en `ai.js` | Se conserva `ai.js`, incluido proveedor, contexto e historial | Consultas existentes de `ai.js` con `q` explícito |
| Sincronización GitHub | `github/routes.js` | `github.js`: cola, publicación, reintentos y arranque explícito | Se mantienen las consultas de la cola en `github.js` y la cancelación por cambio de destino dentro de la transacción de configuración del proyecto |

Las rutas convierten entrada/salida HTTP; los servicios principales reciben identificadores, datos y usuarios normales, nunca objetos `req`/`res`. Los repositorios reciben una función de consulta y aceptan `tx` en los métodos que escriben dentro de una transacción. Las funciones existentes de categorías, imágenes, IA y GitHub se reutilizan para evitar capas que solo reenvíen llamadas.

Para una operación nueva, añadir la política/regla al servicio, las consultas al repositorio de su funcionalidad y el adaptador a `routes.js`; registrar el módulo en `createApp` si es una funcionalidad nueva. No importar `server.js` desde módulos de aplicación o pruebas. El registro público va antes del middleware de sesión; el resto después. El contenido de imágenes comprueba acceso incluso en rutas anteriores al middleware de sesión; la galería requiere autenticación y aplica el ámbito personal o compartido.

## Biblioteca personal y catálogo compartido

`library/access.js` centraliza los permisos de bloques y categorías. `owner_id = NULL` identifica el catálogo compartido: todos los usuarios autenticados pueden leerlo y solo `Admin` puede mantenerlo. Un propietario con rol `dev` puede leer y modificar sus recursos personales; otras cuentas reciben 404 y no los ven en listados. `Admin` conserva acceso de administración. La eliminación de bloques sigue reservada a `Admin`; la papelera por propietario pertenece al issue #19.

`POST /api/blocks` y `POST /api/categories` aceptan `scope: 'personal' | 'catalog'`. El valor predeterminado es personal para `dev` y catálogo para `Admin`. El servidor obtiene el propietario de la sesión; nunca confía en un `owner_id` del cliente. El ámbito no se cambia al editar. Los listados incluyen `owner_id` y `permissions: { scope, canEdit }`. Versiones, YAML histórico, diferencias y restauraciones verifican el mismo acceso.

Las categorías personales admiten nombres repetidos entre cuentas y slugs únicos; sus hijos pertenecen al mismo propietario. Un bloque personal puede usar categorías propias o compartidas; un bloque del catálogo solo categorías compartidas. `/api/validate` admite `blockId` para resolver el propietario al editar un bloque existente. Los proyectos conservan sus snapshots y los iconos públicos siguen limitados a los slugs utilizados.

`library/migration.js` agrega propiedad e índices mediante una transacción idempotente. Los registros anteriores permanecen en el catálogo compartido, conservando autores, YAML, slugs, versiones y referencias. La integración prueba esta migración en un esquema temporal aislado y verifica permisos entre dos cuentas, restauraciones y compatibilidad de proyectos.

## Imágenes y adjuntos de diagramas

El único adjunto subido que admite actualmente la aplicación es una imagen PNG/JPEG/WebP; los datasheets y otros enlaces externos siguen siendo URLs y no se descargan al servidor. `images/service.js` valida acceso y registra las asociaciones de `block.image` en `image_references`, dentro de la misma transacción que el bloque/proyecto y su historial. Adivinar un ID ajeno no permite asociarlo a otro recurso. No se altera el YAML ni se guardan credenciales de enlace en él.

- `POST /api/images` acepta `scope: 'personal' | 'catalog'`, predeterminado personal incluso para Admin. El propietario se deriva de la sesión. Solo Admin crea imágenes de catálogo. Las imágenes antiguas conservan bytes/ID/URL y reciben su `created_by` como propietario; las que no tienen autor quedan accesibles a Admin y a los lectores de recursos que las referencian, sin publicación global automática.
- `GET /api/images` lista las imágenes propias y de catálogo; Admin ve todas. La pertenencia a un proyecto no enumera la galería de su autor.
- `GET /api/images/:id/content` permite al propietario, Admin y lectores de bloques/proyectos activos consultar imágenes referenciadas, incluido historial autenticado. Las imágenes de catálogo requieren sesión. Anónimos solo acceden a imágenes **actualmente** usadas por un proyecto público; no a imágenes exclusivas de revisiones antiguas.
- `GET /api/shared/:token/images/:id/content` exige un enlace vigente y una referencia en el diagrama actual de ese proyecto. Nunca amplía acceso a otras imágenes del propietario ni al historial. El frontend resuelve estas rutas solo al presentar la vista compartida; los YAML conservan rutas canónicas.
- Los enlaces privados y sus inserciones comparten una vigencia indefinida por defecto. GET /api/projects/:id/share devuelve el estado sin revelar el token. POST conserva un enlace vigente y su fecha si se omite expiresAt. Una fecha futura UTC (toISOString) fija el vencimiento y null lo elimina. Un enlace vencido se sustituye por uno nuevo. Revocar, cambiar visibilidad o archivar el proyecto anula los accesos correspondientes. La migración inicial de imágenes asignó siete días a enlaces anteriores a esa migración.

**Reutilización:** guardar una imagen a la que se tiene acceso legítimo en otro bloque/proyecto crea una asociación independiente. Revocar el recurso original no elimina esa copia ni el acceso por otras asociaciones válidas. Archivar la imagen bloquea todos sus accesos. La eliminación por propietario se trata en #19.

**Caché y revocación:** bytes, respuestas públicas/compartidas y galería indican `Cache-Control: private, no-store`, `Pragma: no-cache` y `Vary: Cookie`. Los bytes no emiten ETag ni respuestas 304; cada petición verifica permisos y vigencia. Las páginas omiten Referer para no filtrar tokens a enlaces externos. La revocación se aplica a nuevas peticiones; no borra imágenes ya mostradas, descargadas o copiadas. Antes de esta entrega se permitía caché pública de una hora: copias servidas por versiones antiguas pueden sobrevivir ese plazo y no pueden retirarse remotamente. Proxies/CDN deben respetar `no-store` y no añadir caché a estas rutas. Las plantillas Nginx de web y despliegue omiten query strings/Referer y ocultan tokens de `/api/shared/` en access logs. Al liberar, aplicar también la plantilla del proxy externo; esta rama no modifica la VPS.

`images/migration.js` agrega propiedad, referencias y vencimiento mediante una migración transaccional, idempotente y serializada. Reconstruye asociaciones desde revisiones sin modificarlas. Se prueban datos heredados, aislamiento entre cuentas, intentos de asociar IDs ajenos, lectores/miembros, historial, publicación, reutilización, revocación, vencimiento y rollback de asociaciones junto con historial.

## Sesiones revocables

`auth/sessions.js` mantiene identidades de sesión en PostgreSQL. Cada login crea un UUID distinto y un JWT HS256 firmado con `id`/`sid`; no guarda el token bearer en la base. JWT y registro vencen a los siete días sin renovación automática. Cada petición comprueba firma, vencimiento, registro no revocado, versión de credenciales, cuenta activa y rol/preferencias actuales. Reiniciar la API conserva las sesiones. La inicialización es idempotente.

- `POST /api/logout` revoca esa identidad antes de borrar la cookie; una copia del token deja de autenticar. Es idempotente incluso para cookies inválidas o ausentes.
- `GET /api/me/sessions` lista únicamente sesiones activas propias (`id`, `created_at`, `expires_at`, `current`). No devuelve JWT, hashes, IP ni User-Agent.
- `DELETE /api/me/sessions/:id` cierra una sesión propia; un ID ajeno recibe 404. Si es la actual, también borra la cookie.
- `POST /api/me/sessions/revoke-others` cierra todas las otras identidades existentes de esa cuenta, conservando la actual. Se serializa con login y cambios de contraseña; un login legítimo posterior puede crear una nueva sesión.
- Cambiar contraseña invalida **todas** las sesiones, incluida la actual, y exige volver a entrar. El cambio de hash, incremento de `users.auth_version` y revocaciones comparten transacción; se compara el hash esperado para evitar carreras con otro cambio o login. La futura recuperación de contraseña (#17) debe reutilizar esta operación atómica; todavía no existe un flujo de recuperación ni se envían correos.
- Desactivar una cuenta incrementa su versión y revoca sesiones en la misma transacción. Reactivarla no revive tokens viejos. Cambiar el rol se refleja en la siguiente petición sin emitir otro JWT.

Las cookies conservan `HttpOnly`, `SameSite=Strict`, siete días y `Secure` en producción. Login, logout, metadatos de sesiones y errores 401 indican `private, no-store`. Una sesión inválida/caducada produce 401 y borra la cookie; el frontend vuelve al formulario de acceso, sin reintentar automáticamente operaciones. La revocación se aplica a peticiones nuevas; no cancela peticiones ya autorizadas. La recuperación de borradores tras caducar pertenece a #27.

**Liberación:** los JWT antiguos sin identidad `sid` se rechazan: al desplegar esta entrega, todas las cuentas deberán iniciar sesión de nuevo. No se modifican contraseñas ni datos de proyectos. Las sesiones posteriores sobreviven reinicios mientras se conserven PostgreSQL y la clave de firma. La retención/poda de registros revocados o vencidos se tratará con las cuotas de #20.

### Presencia y equipo del proyecto (#93)

`src/presence/` sabe si una persona tiene Sugar abierto, en cualquier pantalla. `session_presence` guarda un único instante por sesión, que cada señal sobrescribe. No hay historial ni se registra la pantalla o el proyecto visitado. Los instantes de más de un día se eliminan. Ejecutar la migración antes de actualizar la API.

- `POST /api/presence` actualiza la presencia de la sesión con la hora del servidor e ignora el cuerpo. La web lo envía cada 30 segundos y al recuperar la conexión o volver a la pestaña. Varias pestañas de la misma sesión producen como mucho una escritura cada 10 segundos.
- Una persona está conectada si alguna de sus sesiones válidas envió una señal hace menos de 120 segundos. Las sesiones revocadas, vencidas o que ya no superan el segundo factor dejan de contar en el acto. Cerrar la última pestaña apaga el estado al cumplirse ese margen. Un navegador que limita las pestañas en segundo plano a un temporizador por minuto conserva el estado aunque pierda una señal. Si suspende la aplicación, el estado se apaga hasta que vuelva.
- `GET /api/projects/:id/team` devuelve `{items,more}` con `id`, `name` (nombre público o nulo), `avatar`, `role` (`owner`, `editor` o `reader`) y `online`. `GET /api/projects/:id/team/status` devuelve las mismas personas solo con `id`, `role` y `online`, para consultarlo periódicamente. Se listan hasta 200 personas activas, con el propietario primero, y las 40 primeras incluyen foto. `more` indica que hay más.
- Pueden consultarlo el propietario y los colaboradores asignados. Una visita a un proyecto público, con o sin sesión, no puede. La lista administrativa con correos sigue en `/members`.

## Límites de acceso y proxies

`security/limits.js` aplica controles en memoria **por proceso de API**, sin consultas extra a PostgreSQL ni esperas activas. No es un contador distribuido: antes de añadir réplicas debe existir un límite compartido en el proxy o almacén central. Reiniciar el proceso reinicia contadores. Las pruebas de ráfagas usan presupuestos explícitos pequeños; las APIs desechables de CI elevan límites de fixtures para no interferir entre suites paralelas.

| Variable | Predeterminado | Ventana y alcance |
| --- | --- | --- |
| `API_IP_LIMIT` | 600 | peticiones API/minuto por IPv4 o subred IPv6 /64 |
| `API_GLOBAL_LIMIT` | 3000 | peticiones API/minuto por proceso |
| `AUTH_IP_LIMIT` | 20 | intentos de login/minuto por IP o /64 |
| `AUTH_GLOBAL_LIMIT` | 120 | intentos de login/minuto por proceso |
| `AUTH_ACCOUNT_LIMIT` | 10 | intentos por email normalizado cada 15 minutos; éxito reinicia ese contador |
| `AUTH_CREDENTIAL_LIMIT` | 5 | cambios de contraseña/creación de cuentas por usuario autenticado cada 15 minutos |
| `AUTH_HASH_CONCURRENCY` | 4 | operaciones de credenciales simultáneas; no hay cola |
| `AUTH_MAX_KEYS` | 20000 | entradas máximas del contador; al llenarse rechaza claves nuevas hasta liberar vencidas |

Tras tres fallos de login se exige esperar 1, 2, 4… segundos hasta 60. Se responde 429 con `Retry-After` entero y `private, no-store`; no se retienen conexiones durmiendo ni se reintentan peticiones. Intentos rechazados no prolongan la ventana de cuenta de 15 minutos: no hay bloqueo permanente. Un aborto de conexión no libera el cupo bcrypt hasta finalizar su trabajo. `/api/health` queda fuera de estos límites para no provocar reinicios por las comprobaciones de salud.

Login, cambio de contraseña y creación de cuentas tienen un cuerpo JSON máximo de 4 KiB. Login exige strings, email con formato/longitud acotados y contraseña de hasta 1024 bytes; se mantiene compatibilidad con credenciales antiguas largas. Las contraseñas nuevas no superan 72 bytes, evitando truncamiento silencioso de bcrypt. Cuentas desconocidas/desactivadas y contraseñas incorrectas usan el mismo error y una comparación bcrypt de coste 12. Los contadores no contienen emails, IP ni contraseñas en claro: sus claves usan HMAC efímero con la clave de firma y no se registran en logs.

`TRUSTED_PROXIES` es una lista explícita de IP/CIDR separados por coma, vacía por defecto (se ignoran cabeceras de IP). Se rechazan booleanos, número de saltos y rutas universales. Al liberar, determinar las IP/redes **de los proxies reales** y configurar solo esas; no copiar indiscriminadamente todos los rangos privados. El proxy frontal sobrescribe `X-Forwarded-For` con su conexión real y el contenedor web añade el salto que observó. Express se detiene en el primer salto no confiable. La API y el puerto del contenedor web deben quedar inaccesibles públicamente por fuera de esta cadena. Véase la [documentación oficial de Express sobre proxies](https://expressjs.com/en/guide/behind-proxies/).

Sin configuración de proxies, el límite por IP agrupa los clientes del proxy: es conservador frente a abuso, pero puede limitar usuarios legítimos juntos. Aplicar la plantilla Nginx frontal y configurar `TRUSTED_PROXIES` son tareas de la liberación autorizada; esta rama no cambia la VPS. Registro y recuperación futuros (#16/#17) deben usar límites equivalentes antes de consultar cuentas, enviar correo o calcular hashes, manteniendo respuestas genéricas. La protección de gasto de IA se trata en #8.

## Presupuestos y reservas de IA

`ai/quotas.js` guarda configuración y un libro de llamadas en PostgreSQL. Las reservas usan una transacción y un advisory lock común: dos procesos no pueden consumir simultáneamente el último cupo, ejecutar dos consultas de un usuario o facturar dos veces el mismo `requestId`. El bloqueo se libera antes de consultar al proveedor. El resultado y su cargo definitivo se confirman en una sola transacción con el análisis. Si falla el almacén no se llama al proveedor.

Admin configura `GET/PUT /api/ai/quotas`. El PUT requiere `expectedVersion` y todos los límites; un cambio concurrente devuelve 409. Valores iniciales: periodo de 24 horas, 100 solicitudes/1.000.000 tokens por cuenta, 1.000 solicitudes/10.000.000 tokens en la plataforma y cuatro consultas simultáneas globales. Cada usuario conserva su contador independiente y como máximo una consulta activa. Un presupuesto cero impide nuevas llamadas. El periodo admite 1–744 horas; son ventanas fijas alineadas al epoch UTC, no meses de calendario. Cambiarlo cuenta las llamadas existentes que caen en la nueva ventana, sin borrar consumo.

`GET /api/ai/usage` devuelve límites, consumo/reservas de la cuenta actual y totales agregados de la plataforma, junto con `resetsAt`. No publica usuarios ajenos, credenciales ni saldos del proveedor. La pestaña IA muestra el disponible y la fecha local de renovación; Configuración permite a Admin ajustar los presupuestos. Se responde 429 con `Retry-After` cuando no alcanza el cupo; no hay reintento automático.

Antes de cada análisis se reserva una estimación conservadora: bytes UTF-8 de los mensajes serializados + 4.096 de margen + 4.000 de salida máxima (16 para probar conexión). El proveedor sigue limitado a 4.000 tokens de salida, contexto de 200 KiB y 120 segundos. Una respuesta exitosa con consumo total entero y válido sustituye la reserva por ese consumo; si no informa consumo se conserva la reserva. Si el proveedor informa más de lo reservado se contabiliza todo y se bloquean nuevas llamadas cuando corresponda. Estos son **presupuestos de tokens y solicitudes, no límites monetarios ni el saldo de DeepSeek**: no se consultan precios ni se estima dinero.

Fallos, timeouts o resultados inciertos conservan su reserva y cuentan como una solicitud, aunque no se guarde análisis. El mismo ID no se vuelve a ejecutar; repetirlo devuelve conflicto o el resultado ya guardado. Un trabajador perdido libera su cupo de concurrencia tras cinco minutos, marcándolo incierto y conservando el cargo. No se reintenta esa identidad. Revisar historial antes de decidir una nueva solicitud. Cambiar límites no cancela llamadas ya iniciadas.

Las pruebas de conexión están sujetas a los mismos presupuestos y concurrencia. `POST /api/ai/test` requiere ahora `{ requestId: UUID }`; la interfaz ya lo envía. Repetir ese ID conserva la operación original; cambiar token/modelo con el mismo ID devuelve conflicto. Clientes externos antiguos deben añadir un ID por operación para proteger las pruebas facturables. Los análisis continúan usando su ID existente.

Al inicializar se incorporan análisis heredados al libro sin modificar sus snapshots/respuestas: se usa su consumo informado o una reserva conservadora de 212.896 tokens si no existe. Esto puede dejar agotado un presupuesto en la primera ventana después de actualizar. Las pruebas de conexión antiguas no tenían historial y no se reconstruye un consumo desconocido. La configuración global del proveedor y los tokens cifrados se conservan. Al liberar, reemplazar todas las réplicas antiguas: las versiones previas no conocen las cuotas. No se ha contactado a DeepSeek para validar esta entrega; las pruebas usan únicamente proveedores simulados y bases desechables.

## Límites transaccionales

- Crear proyecto: proyecto + revisión inicial.
- Guardar/restaurar proyecto: actualización con revisión esperada + historial + encolado GitHub. Restaurar también migra las imágenes incrustadas con el mismo `tx`.
- Cambiar configuración: actualización con versión esperada + historial + invalidación del enlace cuando cambia la visibilidad + cancelación de trabajos anteriores + encolado del nuevo destino.
- Crear/guardar/restaurar bloque: validación de categoría + metadatos con versión esperada + versión histórica; la restauración usa la misma transacción para migrar imágenes.

No usar `q` global en una escritura que forma parte de estos grupos: pasar siempre `tx`, también a `enqueue`, validaciones y migraciones de imágenes. Un fallo de inserción en historial o cola debe revertir todos los cambios. Los reintentos del trabajador no se inician al construir la aplicación: solo desde `server.js` o una acción HTTP explícita autorizada.

## Pruebas

```sh
cd api
npm ci
npm test
```

Esto ejecuta pruebas unitarias y de contratos con un servidor efímero controlado por la propia prueba. No necesita PostgreSQL. Las pruebas de integración se omiten si no se indican las variables de activación. La prueba de construcción ejecuta `createApp` en un proceso que prohíbe listeners, temporizadores y llamadas a las dependencias.

GitHub Actions inicia PostgreSQL desechable, dos bases y dos APIs:

- `sugar_ai`: API con `test-support/deepseek-mock.mjs`, administrador de prueba `local-ai-verification-password`, `AI_TEST_URL` apuntando a esa API.
- `sugar_icons`: API normal, administrador de prueba `local-icons-verification-password`, `ICON_TEST_URL` y `API_TEST_URL` apuntando a esa API. `API_TEST_DATABASE_URL` apunta a esa misma base desechable para las pruebas de rollback real.
- Ambas usan `admin@local` y `AI_ENCRYPTION_KEY` de prueba de 64 caracteres hexadecimales. Los comandos exactos de arranque y ejecución están en `.github/workflows/deploy.yml`.

**Nunca apuntar estas variables a una instalación real**: las pruebas crean cuentas, modifican contraseñas/roles, crean y archivan proyectos/bloques/imágenes e introducen fallos controlados para verificar rollback. Los datos de prueba se eliminan junto con la base desechable.

La suite cubre sesiones/cookies, perfiles, roles, visibilidad privada/pública, enlaces compartidos/revocación, exportaciones y diferencias, actualizaciones concurrentes y conflictos, versiones de bloques, permisos de imágenes/categorías y los análisis IA existentes. Inyecta fallos después de insertar historial/cola para comprobar que PostgreSQL revierte también metadatos, estados de sincronización, enlaces y migraciones de imágenes.

En ramas de desarrollo se puede ejecutar el workflow manualmente con `gh workflow run deploy.yml --ref <rama>`. Ejecutará las pruebas; publicación y despliegue están condicionados a `refs/heads/main`. El despliegue de producción sigue usando el mismo `Dockerfile` y `node src/server.js`.

## Acceso a proyectos

La visibilidad y el permiso de escritura son independientes. Un proyecto público puede leerse sin sesión mediante su URL pública; no concede edición a otras cuentas. El propietario y `Admin` conservan acceso. Los colaboradores explícitos tienen rol `reader` o `editor`; para escribir se requiere además el rol global `dev`/`Admin`. Una cuenta global `view` no puede obtener escritura mediante una membresía.

`project_members` guarda estas concesiones fuera del YAML y de las revisiones. La inicialización crea la tabla e índice sin otorgar acceso nuevo a proyectos existentes. El listado incluye proyectos privados donde la cuenta es colaboradora; al revocar acceso desaparecen si no hay otra autorización.

Solo propietario/administrador gestiona las cuentas existentes desde Configuración del proyecto o mediante:

- `GET /api/projects/:id/members`
- `PUT /api/projects/:id/members` con `{ email, role: 'reader' | 'editor' }`
- `DELETE /api/projects/:id/members/:userId`

Estas rutas no crean cuentas ni invitan a direcciones sin cuenta. La persona afectada recibe un aviso privado (ver más abajo). Los lectores pueden consultar historial/exportar y leer análisis accesibles; crear análisis exige permiso de edición. `GET /api/projects/:id` devuelve `permissions` para que la interfaz muestre controles coherentes, pero el servidor comprueba cada operación.

Guardar/restaurar y modificar accesos se serializan sobre la fila del proyecto. Tras obtener el bloqueo se consulta nuevamente la membresía con una sentencia nueva, evitando usar permisos leídos antes de una revocación concurrente. Las pruebas incluyen este caso y conflictos de revisión con editores autorizados. Administración de biblioteca, imágenes y borrado de recursos mantienen sus reglas actuales; sus cambios se tratan en los demás issues del plan público.

### Avisos de cambios de acceso (#91)

`src/notices/` guarda en `project_notices` un aviso privado cuando cambia de verdad el acceso de un colaborador: `granted`, `changed` o `revoked`. El permiso, el aviso y el correo pendiente se escriben en la misma transacción. Repetir el mismo permiso o la misma retirada no genera nada. Quien cambia su propio acceso tampoco recibe aviso. El nombre del proyecto es el del momento del cambio. Al purgar el proyecto se conserva el aviso sin enlace. Ejecutar la migración antes de actualizar la API.

- `GET /api/notices?before=<next>` devuelve `{items,next}` en páginas de 20, de más reciente a más antiguo. Cada elemento contiene `id`, `kind`, `role` (nulo en retiradas), `project_id`, `project_name`, `actor` (nombre público o nulo), `created_at`, `unread` y `can_open`. Este último refleja el permiso vigente y solo orienta a la interfaz: abrir el proyecto lo comprueba siempre.
- `GET /api/notices/count` devuelve `{unread}`. `POST /api/notices/read` con `{id}` marca un aviso y devuelve el contador. El aviso de otra persona responde 404. No existe una vista administrativa.
- El correo usa el SMTP de Sugar y está desactivado por defecto. `PROJECT_NOTICE_MAIL_ENABLED=true` exige `PUBLIC_ORIGIN` y SMTP configurado al arrancar. Con el correo desactivado los avisos se guardan como `skipped` y no se envían al activarlo después. Se envía al correo de la cuenta activa, que es el dato con el que el propietario comparte, aunque no esté verificado. El enlace `/#project=UUID` lo atiende la interfaz de #92.
- Solo se reintenta cuando el servidor no pudo aceptar el mensaje: sin conexión, credenciales rechazadas o respuesta 4xx. Son cinco intentos como máximo, con esperas de 2, 8, 18 y 32 minutos, y nunca después de un día. Un corte durante la entrega queda `uncertain` y no se repite, para evitar duplicados. `mail_state`, `mail_attempts` y `mail_error` guardan el resultado con un código corto, sin direcciones ni respuestas del servidor.

## Alta inicial y secretos de archivo

`auth/bootstrap.js` crea un único administrador solo con una base sin usuarios, dentro de una transacción con bloqueo entre réplicas. Requiere contraseña explícita de 12 caracteres y máximo 72 bytes; solo registra un mensaje genérico. Si ya existen usuarios, no cambia contraseñas ni crea accesos alternativos a partir de variables de arranque. La recuperación y rotación se describen en `deploy/security/README.md`.

El servidor carga `config/load-env.js` antes de crear el pool PostgreSQL. Admite `_FILE` para DATABASE_URL, ADMIN_PASSWORD, JWT_SECRET, AI_ENCRYPTION_KEY, GOOGLE_CLIENT_SECRET, GITHUB_LOGIN_CLIENT_SECRET y GITHUB_CLIENT_SECRET/GITHUB_USER_ENCRYPTION_KEY. Rechaza archivos no regulares, symlinks, propietarios ajenos a root/UID del proceso, modos distintos de 0400/0600, archivos vacíos o mayores de 64 KiB y conflicto entre valor y archivo. JWT_SECRET explícito requiere 32 bytes y AI_ENCRYPTION_KEY 64 caracteres hexadecimales. La construcción programática de createApp sigue sin leer secretos ni iniciar procesos; su caller inyecta las dependencias. El Compose habitual usa `.env` privada; los archivos deben montarse y configurarse expresamente, no aparecen por indicar su nombre.

Los fallos inesperados HTTP, GitHub y arranque registran códigos permitidos; no se serializan mensajes, detalles, stack, cabeceras o cuerpos ajenos. La cola GitHub guarda códigos de fallo (por ejemplo GITHUB_WRITE_403), sin cuerpos de respuesta. Los errores de dominio que se devuelven a clientes siguen sus contratos habituales. No se eliminan registros históricos: si contenían una contraseña anterior, considerarla expuesta y rotarla únicamente durante una intervención autorizada.

## Liveness y readiness (#23, etapa 1)

`GET /api/health` confirma solo que Express responde. `GET /api/ready` consulta el marcador de esquema con el pool/rol reales y devuelve únicamente `{ok:true}` (200) o `{ok:false}` (503), sin autenticación ni diagnósticos. Tiene deadline HTTP de 1,5 segundos, una comprobación compartida, caché de un segundo y los límites API existentes. Compose y los verificadores de despliegue usan readiness. Ver [alcance, límites y ensayos de fallo/recuperación](../deploy/monitoring/README.md). La auditoría durable y el monitor de alertas están descritos en el mismo documento.

La etapa 2a de #23 añade eventos JSON de seguridad `sugar.audit.v1` a stdout para accesos y escrituras seleccionados, con UUID de actor/recurso y resultado HTTP. Excluye cuerpos, URLs, emails, tokens e IDs de sesión; desconexiones se registran como intento abortado, no como commit SQL confirmado. La etapa 2b los guarda además en `audit_events` (180 días), con el `X-Request-Id` de cada respuesta para correlacionarlos con los registros de fallos; los Admin los consultan en `GET /api/audit` (Configuración → Registro de seguridad) y cada cuenta recibe los suyos en la exportación. Ver [monitoring](../deploy/monitoring/README.md).

## External login identities (#70)

This migration adds persistence only. No provider, callback, public endpoint or new sign-in option is enabled. The existing GitHub repository integration uses separate grants and credentials.

- `users.id` remains the owner of projects, permissions and preferences. Existing accounts keep their hashes. A null `password_hash` means that local sign-in is unavailable.
- `external_identities` keys each account by provider and opaque, case-sensitive subject. Use the stable ID from the trusted issuer for each of `google`, `github` and `x`, never a handle or email. Each Sugar user can hold one identity per provider. Store no provider tokens here.
- Only call `createVerified` after checking registration policy, provider proof and email ownership (#71). Supply all three newsletter choices. The transaction creates a verified dev account, its preferences and its identity together. An existing email returns null without linking. A competing identity insert rolls back with PostgreSQL 23505. Handle it without exposing account details. Binding an existing account requires a separate authenticated flow (#73).
- `activeUserId` is a lookup, not permission to issue a session. Recheck active status and MFA at session creation. Deactivation and closure retain the binding but deny access and prevent reassignment. Administrative reopening restores access to the same ID within the existing window. A physical deletion cascades to the binding. No automatic purge is introduced.

### Credential inventory

| Operation | Behavior without a local password |
| --- | --- |
| Local sign-in, registration and administrative creation | Sign-in performs the dummy comparison and rejects the attempt. Existing registration and admin creation still require a password. |
| Password change and email change, including confirmation | A missing current hash fails verification. No change is made. |
| Recovery | When enabled, the existing single-use link to the verified address can set a first password. It revokes sessions and increments the authentication version. MFA remains enrolled. |
| MFA setup, rotation or removal and GitHub repository authorization | Existing password checks remain mandatory. The external login flow must still challenge enrolled users. |
| Account export | Requires an authenticated session. The archive excludes password hashes and external identity subjects. |
| Account closure | Requires current password and email confirmation. Set a first password in Settings (#73) before closing. |

### Migration and rollback

Run the normal maintenance migration before updating the API. The runtime role can select, insert and, since #73, delete identities. It cannot update them, so an identity never changes owner. Quota accounting includes identities and counts the other user fields even when the hash is null.

Before any external signup, the previous API can run against the additive schema. For an explicit schema downgrade, stop writes, take a backup and run `transaction(rollbackExternalIdentities)` from `src/external-identities/migration.js` using the maintenance transaction from `src/db.js`. Then run the previous version's migration to rebuild quota accounting. The downgrade refuses to discard bindings or restore NOT NULL over passwordless accounts. After adoption keep the schema and fix forward. Never generate replacement passwords.

Run `node --test src/external-identities/identities.integration.test.js` with `API_TEST_DATABASE_URL` pointing to a disposable, migrated PostgreSQL installation. The test creates a separate schema and uses the restricted runtime role for application operations.

## External sign-in protocol (#71)

Profile defaults (#89) require the regular maintenance migration. After successful sign-in (including MFA) or linking, Google’s name claim or GitHub’s login fills an empty public name. Only the stable subject identifies an account. Sugar stores a 96 px WebP thumbnail from the provider’s avatar host. Failed downloads do not block access. No URL or token is retained in the database. Explicit changes and removals are remembered per field. Accounts predating the migration have no deletion history, so an empty field is eligible at the next external sign-in.

The common service is present. Google (#74) and GitHub (#75) have adapters that are **off by default**. X is handled separately in #76. Until each provider is approved, keep `EXTERNAL_GOOGLE_ENABLED`, `EXTERNAL_GITHUB_ENABLED` and `EXTERNAL_X_ENABLED` false. Enabling one without a corresponding trusted adapter and valid `PUBLIC_ORIGIN` fails startup. Issues #74–76 supply server-side metadata, OAuth client authentication and scopes. OAuth-only adapters must resolve the stable subject and any trustworthy verified address from the provider with a bounded profile request. GitHub repository permissions are separate.

Evidence, blockers, X costs, metrics, gradual activation and rollback for each provider are in [docs/acceso-externo.md](../docs/acceso-externo.md) (#77). `providers.flow.test.js` runs the three adapters together in memory. `providers.integration.test.js` repeats the account lifecycle over HTTP with `API_TEST_DATABASE_URL`, and needs the migrated disposable database and administrator password used in CI. Both use the doubles in `test-support/external-providers.js`.

`oauth4webapi` handles the authorization code exchange with S256 PKCE. OpenID Connect adapters request openid and supply issuer and JWKS metadata. The service checks nonce, issuer, audience and signature before reading claims. The callback is fixed per provider. See [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html) and [OpenID Connect ID token validation](https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation).

### Google adapter (#74)

`external-identities/google.js` holds fixed Google endpoints and requests `openid email profile`. It asks for no Drive, Gmail or offline access, and Sugar stores no Google tokens.

| Setting | Value |
| --- | --- |
| `EXTERNAL_GOOGLE_ENABLED` | `false` by default. Only `true` enables Google. It does not affect GitHub, X or local sign-in. |
| `GOOGLE_CLIENT_ID` | Web client ID ending in `.apps.googleusercontent.com`. |
| `GOOGLE_CLIENT_SECRET` | Secret of that client. `GOOGLE_CLIENT_SECRET_FILE` is supported with the file rules above. |

With Google enabled, a missing or malformed value stops startup with `SECRET_CONFIG` and names only the variable. With Google disabled, the credentials are ignored. The Compose files pass the flag but **not yet the two credentials**, so container installations need that change before activation.

Google Cloud setup, by the owner:

1. Create separate projects for development and production, so clients, secrets and consent screens are never shared.
2. On the consent screen, choose external users and add `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. Provide the app name, support address, home page and privacy notice. Keep development in testing mode with named test users. Publish production only after approval.
3. Create an OAuth client of type "Web application" in each project and register the exact redirect address. No JavaScript origins are needed.

| Environment | `PUBLIC_ORIGIN` | Authorized redirect URI |
| --- | --- | --- |
| Integration preview | `http://localhost:8088` | `http://localhost:8088/auth/external/google` |
| Claude clone | `http://127.0.0.1:8089` | `http://127.0.0.1:8089/auth/external/google` |
| Production | the public HTTPS origin | `<PUBLIC_ORIGIN>/auth/external/google` |

Account rules:

- The key is the ID token `sub`. Changing the Google address keeps the same Sugar account and does not change its Sugar email.
- An address skips Sugar's verification mail only when `email_verified` is true and Google controls it: `@gmail.com`, or a Workspace account (`hd`). Google verified other addresses at some point, but their owner may have changed, so Sugar sends its own link. See [Google's guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
- A matching email never links accounts. The person signs in to the existing account and links Google from Settings (#73).
- Enrolled MFA is still required after Google.
- Revoking Sugar in the Google account does not close Sugar sessions, because Sugar keeps no token and receives no notice. The next sign-in asks for consent again and returns the same `sub`. To end access from Sugar, close the sessions or deactivate the account.
- Turning the flag off and restarting removes the option and cancels pending attempts. Identities stay stored and work again if Google returns. Before turning it off, check that people who only use Google can recover access by email.

`google.test.js` covers configuration, scopes and the email rule. `google.flow.test.js` runs signup, return, address change, MFA handoff, cancellation, revoked consent and outages against a local double with synthetic keys. Neither contacts Google. Before proposing activation, integrate #73 and walk through signup, return, linking, cancellation, MFA and revocation in a browser with Google test accounts.

### GitHub adapter (#75)

`external-identities/github.js` only identifies the person. It asks for **no scopes**, so GitHub grants read access to public information: no code, no repositories, no installation and no private email addresses. Sugar reads the numeric `id` once from `GET /user`, discards the token and stores nothing else.

| Setting | Value |
| --- | --- |
| `EXTERNAL_GITHUB_ENABLED` | `false` by default. Only `true` enables GitHub sign-in. |
| `GITHUB_LOGIN_CLIENT_ID` | Client ID of an OAuth app used only for sign-in. It cannot be the same as `GITHUB_CLIENT_ID`. |
| `GITHUB_LOGIN_CLIENT_SECRET` | Secret of that app. `GITHUB_LOGIN_CLIENT_SECRET_FILE` is supported with the file rules above. |

Missing or malformed values stop startup only when the flag is on, and the error names only the variable. The Compose files do **not pass the two credentials yet**, so container installations need that change before activation.

Sign-in and repository synchronization are independent:

| | Sign-in (#75) | Repositories (`github-link/`) |
| --- | --- | --- |
| GitHub registration | OAuth app without scopes | GitHub App installed on chosen repositories |
| Settings | `EXTERNAL_GITHUB_ENABLED`, `GITHUB_LOGIN_*` | `GITHUB_CONNECT_ENABLED`, `GITHUB_CLIENT_*`, `GITHUB_APP_SLUG` |
| Return address | `/auth/external/github` | `/oauth/github/callback` |
| Stored data | Numeric ID in `external_identities` | Encrypted tokens and authorized repositories |
| Disconnect in Sugar | Settings → Sign-in methods | Settings → GitHub |

Turning off or disconnecting one does not change the other. They may even use different GitHub accounts.

GitHub setup, by the owner: create one OAuth app per environment (Settings → Developer settings → OAuth Apps) with the exact callback below, leave device flow and wildcard matching off, and generate a client secret. Do not reuse the repositories app.

| Environment | Authorization callback URL |
| --- | --- |
| Integration preview | `http://localhost:8088/auth/external/github` |
| Claude clone | `http://127.0.0.1:8089/auth/external/github` |
| Production | `<PUBLIC_ORIGIN>/auth/external/github` |

Account rules:

- The key is the numeric `id`. Renaming the GitHub account keeps the same Sugar account. Whoever takes the old username gets no access.
- **Email always goes through Sugar's own verification link**, whether it is private, missing, unverified or public. GitHub does not control the mailboxes, which is the same rule applied to Google's external addresses (#74). Signup therefore needs working SMTP. Signing in to an existing account does not. Reading GitHub's verified addresses would require the `user:email` scope and expose all of them. It would save one step at signup and is a possible owner decision.
- A matching email never links accounts, and enrolled MFA is still required.
- Revoking the authorization on GitHub does not close Sugar sessions. The next sign-in asks for authorization again and returns the same `id`. GitHub may also ask again after more than ten sign-ins in one hour.
- Before turning the flag off, check that people who only use GitHub can recover access by email.

Official documentation, checked on 27 December 2026:

- [Authorizing OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps): endpoints, exact callback, PKCE with S256, ten-minute codes and token limits.
- [Scopes for OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps): access without scopes and `user:email`.
- [Best practices for OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/best-practices-for-creating-an-oauth-app): identify by `id`, never by username or email, and ask for minimal scopes.
- [Get the authenticated user](https://docs.github.com/en/rest/users/users#get-the-authenticated-user), [email addresses](https://docs.github.com/en/rest/users/emails) and [API versions](https://docs.github.com/en/rest/about-the-rest-api/api-versions).

These pages do not mention the `iss` return parameter. Sugar accepts its absence and, if present, requires `https://github.com/login/oauth`. Confirm the real value in the first test with a GitHub account: a different one would reject every sign-in.

`github.test.js` and `github.flow.test.js` cover configuration, separation from repositories, signup, return, rename, linking, MFA handoff, cancellation, revocation and outages with local doubles. `access.integration.test.js` checks in PostgreSQL that unlinking sign-in keeps the repository connection. No test contacts GitHub. Before activation, the owner must create the OAuth apps, pass the credentials in Compose, update the privacy notice and walk through the same cases in a browser with GitHub test accounts.

### Browser contract for #72

Use same-origin JSON requests with cookies. All paths below are relative to `/api/auth/external`.

1. GET the base path for `{providers}`. Only show providers in that list. POST `/start` with `{provider}` and navigate to the returned URL. This starts sign-in only. Linking uses a separate authenticated flow, described below.
2. The SPA at `/auth/external/<provider>` must read the query once, clear it from history immediately and POST `/callback` with the provider from the path, state and code (or error) and iss if present. Never forward a destination URL. Keep a validated internal destination in the initiating tab. Never log the callback or persist query values.
3. A linked account can sign in with registration closed. HTTP 200 returns the standard user and a session cookie. HTTP 202 with mfaRequired uses the existing MFA screen and endpoints. The callback cannot create a session until the challenge is completed.
4. New accounts require open registration. For 202 with next=email, POST `/email` with email and language. A 202 with next=verify means the mailbox link must be opened in the same browser. Read the proof from `/#external-verify=...` and remove the fragment immediately. No GET confirms signup.
5. For next=confirm or after receiving the email proof, request explicit signup confirmation and POST `/confirm` with language, all three boolean news preferences and proof only for email verification. Handle sign-in or MFA as above. On 409 externalSignInToLink, ask the person to sign in to their existing account before linking. Do not disclose which identifier conflicted. Restart after cancellation, invalid proof or expiration.

The HttpOnly flow cookie is restricted to the API path. Single-use attempts are held in one API process, capped at 5000 with a ten-minute lifetime. Verification mail starts a fresh ten-minute window. Starting again replaces the browser cookie. Restarting the API cancels pending attempts. Before scaling to multiple replicas, move attempts to shared storage with atomic consumption. Provider tokens are never saved. No schema change beyond #70.

### X adapter (#76)

**Off by default and blocked until the owner decides on its cost.** The code in `external-identities/x.js` is ready, but nobody has created an X app, bought credits or tried it against X.

Official documentation, checked on 27 December 2026:

| Topic | What X documents | Effect on Sugar |
| --- | --- | --- |
| [Access](https://docs.x.com/x-api/getting-started/getting-access) | Sign in to the Developer Console with an X account, accept the Developer Agreement, describe the use case and create an app. | Only the owner can do it. |
| [App type](https://docs.x.com/fundamentals/developer-apps) | "Web App" is a confidential client. Exact callbacks, at most 10 per app, and `127.0.0.1` instead of `localhost`. | The `localhost:8088` preview cannot be registered as documented. Test on `127.0.0.1`. |
| [Authorization](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) and [token](https://docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token) | Authorization code with PKCE (S256), HTTP Basic client authentication and codes valid for 30 seconds. | A slow return must start again. |
| [`GET /2/users/me`](https://docs.x.com/x-api/users/get-my-user) | Requires `users.read` and `tweet.read`. `confirmed_email` is optional and has its own `users.email` scope. | Both read scopes are requested. Nothing allows posting, and `offline.access` is not requested. |
| [Limits](https://docs.x.com/x-api/fundamentals/rate-limits) | 75 requests per user every 15 minutes on that endpoint. No limit is listed for the token endpoint. | One read per sign-in, no retries. |
| [Price](https://docs.x.com/x-api/getting-started/pricing) | Prepaid credits, no free tier described. "User: Read" costs USD 0.010 per resource, normally charged once per resource and UTC day. The spending limit is configurable. | See the estimate below. |
| [Errors](https://docs.x.com/x-api/fundamentals/response-codes-and-errors) | 402 without credits, 403 without access, 429 over a limit, 503 overloaded. | Sign-in with X fails without a session. Everything else keeps working. |

**Estimated cost.** The price list does not name `/2/users/me`, and it is not among the discounted "Owned Reads". If it is billed as "User: Read", each person who signs in with X costs about USD 0.01 per UTC day: 100 people signing in daily for 30 days would be about USD 30. This is an estimate, not a quote. X offers [promotional credits](https://docs.x.com/x-api/getting-started/free-credits.md), but they require a card and a first purchase.

**Owner decisions before activation:**

1. Whether X is worth a paid, prepaid service. The alternative is to leave it off, with no effect on the other methods.
2. If so, who holds the X developer account and the card, the spending limit, and whether automatic recharge stays off. Running out of credits locks out people who only use X, so they need account recovery or another method.
3. Acceptance of the X Developer Agreement and the matching privacy notice.

| Setting | Value |
| --- | --- |
| `EXTERNAL_X_ENABLED` | `false` by default. Only `true` enables X. |
| `X_CLIENT_ID` | OAuth 2.0 client ID of a "Web App". Not the API key. |
| `X_CLIENT_SECRET` | OAuth 2.0 client secret. `X_CLIENT_SECRET_FILE` is supported with the file rules above. |

Missing or malformed values stop startup only when the flag is on, and the error names only the variable. The adapter is created in `app.js` from the injected `externalEnv`. The Compose files do **not pass the two credentials yet**. Use one app per environment, with the callback `<PUBLIC_ORIGIN>/auth/external/x`.

Account rules:

- The key is the numeric `id`, kept as text. Changing the alias keeps the account and its projects. Whoever takes the old alias gets no access.
- X's email is not requested. The person writes an address and Sugar verifies it before creating the account, so signup needs working SMTP. This follows the rule for addresses that the provider does not control (#74).
- A matching email never links accounts, and enrolled MFA is still required.
- Sugar discards the X token after reading the `id`. Revoking Sugar on X does not close Sugar sessions. The next sign-in asks for authorization again and returns the same `id`.

X's pages do not mention the `iss` return parameter. Sugar accepts its absence and, if present, requires `https://x.com`. Confirm that value, the Basic header and the real charge in the first authorized test.

`x.test.js` and `x.flow.test.js` cover configuration, scopes, signup without email, alias change, collision with a local account, linking, MFA handoff, cancellation, revocation, provider limits and outages with local doubles. No test contacts X.

## Sign-in methods in Settings (#73)

`external-identities/access.js` holds the rules and `access-repository.js` the locked transactions. Authenticated endpoints, relative to `/api/me/access`:

| Request | Result |
| --- | --- |
| GET base path | `{password, mfa, recent, methods: [{provider, available, linkedAt, removable}]}`. Lists enabled providers and any already linked. Never returns subjects. |
| POST `/link` with `{provider, ...proof}` | `{url}` and an HttpOnly `external_link` cookie. |
| POST `/link/complete` with the provider return | `{linked}`. Same fields as the sign-in callback. |
| POST `/unlink` with `{provider, ...proof}` | `{unlinked}`. |
| POST `/password` with `{newPassword, code?, recovery?}` | First password only. Rotates the session cookie. |

- **Proof.** Accounts with a password send `currentPassword`. Accounts without one need a session started less than 10 minutes ago. Otherwise the API answers 403 `accessRecentRequired` and the person signs in again with a linked provider. Enrolled accounts also send `code` (and `recovery: true` for a backup code). It is counted, limited and spent as in the other MFA changes. A provider may reuse its own browser session, so a recent sign-in proves control of that session, not that the person typed the provider's password.
- **Ownership.** A link attempt belongs to one Sugar account and session, is used once and expires in ten minutes. Sign-in attempts and link attempts are not interchangeable. The email is ignored. An identity held by another account returns 409 `accessIdentityTaken` and is never moved.
- **Last method.** Removal needs a password or another linked provider that is enabled on this server (409 `accessLastMethod`). The account lock serializes simultaneous removals.
- **Sessions.** Unlinking closes the other sessions and cancels a pending MFA challenge. It does not change `users.auth_version`, because a trigger on that column deletes the GitHub repository connection. Setting the first password does change it, like any other password change.
- **Notices.** Each change is audited (`auth.method_link_begin`, `auth.method_link`, `auth.method_unlink`, `auth.password_set`) and mailed to the verified address. A mail failure does not undo the change.

**If a provider stops working**, sign in with another method or use account recovery: with `ACCOUNT_RECOVERY_ENABLED=true` and SMTP configured, the link sent to the verified address sets a password and keeps MFA. Before turning off a provider, enable recovery or ask people who only use that provider to set a password first. Without either, those accounts cannot get in while it is off. Their identities are kept and work again when it is enabled.

**Migration.** Run the normal maintenance migration before updating the API. It adds no tables. It grants DELETE on `external_identities` to the runtime role. Without it, unlinking fails and nothing else changes.

`access.test.js` runs without PostgreSQL. `access.integration.test.js` needs `API_TEST_DATABASE_URL` on a disposable installation.

## Registration and application email

Public registration is **off by default** (`REGISTRATION_ENABLED=false`). The owner must approve activation after the public-readiness blockers in #2 pass. Configure a canonical `PUBLIC_ORIGIN` (HTTPS outside loopback) and run the maintenance migration first. Registration has its own capability marker; the additive tables/column retain the compatible base marker so older releases can still roll back with registration disabled.

`GET /api/registration` exposes only `{enabled}`. `POST /api/registration/request` accepts `{email,language?}` (es/en, ASCII email, max 254 characters) and uniformly responds 202/`{ok:true}` for accepted requests, including existing/inactive accounts, cooldown and simulated delivery failures. It never creates a user or accepts a password/role. A 32-byte random token is sent only to that address; PostgreSQL stores its SHA-256 hash for 30 minutes. A resend after 60 seconds rotates the token. Expired rows are deleted on subsequent requests; pending storage is capped at 10,000 rows, not an absolute time-based retention guarantee.

The link uses `/#verify-email=...`. The client removes the fragment before API calls and keeps it only in memory; GET/link previews cannot activate accounts. `POST /api/registration/verify` accepts `{token,password}`; 12+ characters, <=72 UTF-8 bytes. A transaction consumes the token once and creates a verified `dev` account with a fresh bcrypt hash and light theme. No automatic login. Existing/inactive users and their credentials are never replaced. Legacy/Admin-created accounts retain their current access policy; recovery for legacy unverified addresses remains #17.

Only Admin can read/save `/api/mail` or POST `/api/mail/test`. Configuration includes host, port (587 STARTTLS or 465 TLS), username and sender. SMTP password is AES-256-GCM encrypted with independent `MAIL_ENCRYPTION_KEY` (64 hex characters), random IV and purpose-bound AAD. Generate that key once, supply it through Compose or a protected `MAIL_ENCRYPTION_KEY_FILE`, and preserve it separately with backups. The API returns only `password_configured`; blank preserves the saved password, explicit `clearPassword:true` removes it. Concurrent blank saves preserve credential replacement. Database settings take precedence over optional `SMTP_*` environment fallback; SMTP_PASSWORD_FILE is supported. Changing configuration does not enable registration.

Connection tests use SMTP verify/authentication, not message delivery. Both operations require verified TLS, a fixed sender, bounded timeouts and a 15-second total deadline, without automatic retries or provider diagnostics in responses/logs. Actual outbound SMTP/credentials and DNS sender policy must be validated by the owner; automated checks use only injected transports. Request controls: 3 requests per client IPv4/IPv6 /64 per 15 minutes, 3 per email per hour, 20 verification attempts per client per 15 minutes and 30 combined requests per process per minute. Email/IP buckets are HMAC-derived. Shared pending cooldown/capacity use PostgreSQL; in-process rate/send limits still require shared enforcement before horizontal scaling. Mail concurrency is 2 per process and bcrypt shares the existing credential semaphore.

`npm test` runs registration/mail units. With `API_TEST_DATABASE_URL` pointing **only to disposable PostgreSQL**, the registration integration suite creates/drops an isolated schema and tests duplicates, rotation, expiration, concurrent consumption, rollback, legacy/inactive accounts, authorization, encrypted SMTP credentials and mock delivery. It never contacts SMTP. No real email account or production data belongs in these tests. Owner email-service credentials must remain outside the repository.

## Account recovery and email changes (#17)

`ACCOUNT_RECOVERY_ENABLED=false` independently gates recovery/email mutations; it does not open signup. Enable only with owner approval, canonical PUBLIC_ORIGIN, saved SMTP and the maintenance migration (`recovery_schema_version=1`). The base schema marker stays compatible with older releases. GET `/api/recovery` returns only `{enabled}`; authenticated GET `/api/me/email` returns the caller's email, verification status and availability.

POST `/api/recovery/request` accepts `{email,language?}` and returns uniform 202/`{ok:true}`. The same mail/token flow runs for active verified, unknown, inactive and unverified addresses; only a uniquely matched active verified account is eligible to reset. Requests never change passwords or revoke sessions. Tokens have 256 bits of entropy, SHA-256-only storage, 15-minute expiry, 60-second resend cooldown, rotation and a 10,000-row shared pending capacity. Expired actions are lazily deleted on subsequent requests, not on a guaranteed wall-clock retention schedule. A hash is bound to purpose, identity and credential version; credential/email changes make older actions unusable.

POST `/api/recovery/reset` accepts `{token,newPassword}` (12+ characters, <=72 UTF-8 bytes). Token consumption, bcrypt password update, auth_version increment and revocation of every session share a transaction/user lock. No automatic login. Another account's sessions remain valid. SQL failure rolls back consumption and credentials together. Duplicate/concurrent/expired/version-stale/ambiguous legacy-address attempts receive a generic failure.

Authenticated POST `/api/me/email` accepts `{email,currentPassword}`. Every role can manage its own address; the caller cannot supply a user id or privileges. The current password is checked before issuance and again on confirmation through POST `/api/recovery/confirm-email` with `{token,currentPassword}`. A previously verified, different old address requires **both** the old-address authorization and the new-address verification; either order works and each side is single-use. `{ok:true,pending:true}` confirms one side without changing identity/sessions. Completion atomically updates email/email_verified_at/auth_version and revokes all sessions. Conflicting addresses never overwrite/reactivate accounts. Unverified legacy accounts can verify a deliverable address (including replacing an unusable bootstrap address) by proving their existing password and the target inbox; they are not marked verified by migration. Links/GET never mutate data; tokens live in fragments removed before API calls, never in storage or query strings.

Public request budgets are 3/client per 15 minutes and 3/recipient per hour. Reset/confirmation attempts share 20/client per 15 minutes and 10/secret link across client addresses; all registration/recovery/change requests share 30/process per minute. Authenticated email requests additionally use the credential budget and 3/target/hour. SMTP messages across features share 2 concurrent sends per process; bcrypt uses the existing semaphore. These process counters still need shared enforcement before horizontal scaling. Pending lifecycle/capacity is PostgreSQL-coordinated.

Password changes/resets notify the verified address; confirmed email changes notify old/new deliverable addresses. Notices contain no password/token and are **best effort after commit**: delivery failure produces only a fixed diagnostic and never reports a committed credential change as failed. They are not a durable outbox and are not automatically retried. Durable alert/audit delivery remains an operational follow-up under #23. If issuing either required email link fails, its pending action is discarded. No real emails are used in automated tests. See the OWASP [forgot-password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [authentication/email-change](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#changing-a-users-registered-email-address) guidance informing the flow.

The Node integration suite uses `API_TEST_DATABASE_URL` only on disposable PostgreSQL, creates/drops an isolated schema, and uses injected SMTP. It covers HTTP cookies, concurrent token use, stale/expired/rotated/purpose-bound tokens, rollback, notices/failures, legacy verification, dual-inbox changes in both orders, conflicting identities, inactive users, capacity and audit redaction. Do not point this variable at the local user installation or production.

## Bounded gallery listing (#20, stage 1)

Authenticated GET `/api/images/page?limit=30&cursor=...` returns `{items,nextCursor}`. Default 30, maximum 100; invalid/array/noncanonical parameters fail before SQL. Keyset order is `(created_at DESC,id DESC)`; opaque base64url cursors preserve PostgreSQL microseconds and are not authorization grants. Personal/catalog/Admin filters and soft deletion apply to every page, including a cursor obtained from a different account. Only metadata/normal content URLs are returned; internal cursor fields are omitted. No snapshot isolation is promised across requests: later inserts before the cursor appear on refresh; deleted records disappear. The existing `/api/images` contract remains unchanged. The gallery UI now loads 30 records at a time, appends on request, shows the number loaded, and retries failed pages without dropping loaded metadata. Refresh/upload/delete reset the cursor; account/role changes invalidate pending responses. Maintenance adds three partial date/id indexes. Personal and catalog scans are disjoint and each capped before joining creator metadata; Admin uses a capped global scan. PostgreSQL tests check index eligibility on synthetic data, not production latency guarantees. Other listings and storage quotas remain pending in #20; this gallery delivery does not complete global resource limits.

## Bounded project listing (#20, next stage)

Authenticated GET `/api/projects/page?limit=30&cursor=...` returns metadata-only `items/nextCursor`. The current account's favorites come first, oldest project creation first. The other projects keep newest creation first. Owners, other public projects and private memberships form disjoint capped candidates before the creator join. Every page rechecks membership, visibility and deletion. The name-ordered `/api/projects` array remains for compatibility.

`PUT /api/projects/:id/favorite` accepts `{"favorite":true}` or `{"favorite":false}`. Any signed-in account with project access can set its own mark, including readers. The mark does not affect project revisions or public and shared responses. Refresh pagination when changing a mark. Account exports include the requesting account's currently accessible favorites.

The project screen uses 30-item pages with a translated load-more control and loaded count. Refresh/create/import/delete reset the page cursor; account/role transitions synchronously invalidate pending lists. Older responses cannot overwrite a newer account's projects. Gallery and projects use independent instances of the shared paging helper. Category fetches remain legacy for now, with an actor check before assigning delayed responses. Other lists/histories and configurable storage quotas remain outstanding; neither project nor gallery pagination alone completes #20.

## Bounded revision and version metadata (#20, history stage)

Authenticated GET `/api/projects/:id/revisions/page` and `/api/blocks/:id/versions/page` return `{items,nextCursor}`. Limits default to 30 with a maximum of 100. Cursors are canonical positive SQL-integer revision/version numbers; subsequent pages use strictly lower numbers in descending order and the existing composite primary keys. Each request checks current project/library access and soft deletion before reading metadata. No historical YAML is selected or returned. A cursor from another item never grants access. Newer revisions added between requests appear on refresh, without shifting the older-page boundary. Existing array endpoints retain their contracts and remain unbounded pending legacy hardening.

Both history panels append on demand, show loaded counts in Spanish/English, preserve rows/cursors after errors for explicit retry, and expose loaded older entries in comparison controls. Context/account changes invalidate pending pages and clear comparison selections/diffs. The shared loader accepts stable revision/version keys and computes each item's endpoint at request time. PostgreSQL integration tests use disposable schemas with synthetic fixtures to cover multi-page traversal, intervening inserts, revoked access, private/catalog/public/Admin cases and metadata-only reads. Browser checks use the compiled app with intercepted synthetic APIs; no production database or real providers are contacted. Library/category lists, other histories, legacy array bounds and configurable storage quotas remain pending in #20.

## Bounded library pages (#20, library stage)

Authenticated GET `/api/blocks/page?limit=30&cursor=<uuid>` returns `{items,nextCursor}` with at most 100 items. Canonical lowercase UUID boundaries order by immutable block id ascending; renames/new versions cannot move an existing block across the boundary. This differs from the old name-ordered array. Personal/catalog candidates are disjoint and capped before joining current versions; Admin sees all live blocks. Partial global/owner/catalog indexes are maintenance-created. Every page checks live ownership/deletion in SQL. New insertions may sort before or after the current cursor; refresh restarts traversal. Full current YAML is still returned for each visible block so existing block previews, search and drag/drop remain compatible. The row count is bounded; whole-item pages now have the source-byte budget described below; this does not promise constant query latency. The legacy `/api/blocks` array now retains its shape/name order only within the bounded compatibility budget described below; larger results fail explicitly.

Library and palette share 30-item pages, load-more controls, loaded counts and a notice that search covers loaded blocks. Failed pages retain the current list for retry; account/role changes invalidate pending results. Authenticated GET `/api/blocks/:id` returns one current block with current access checks and no-store headers. Selection/save/restore and project block updates can fetch a block outside the currently loaded page. Out-of-order selection responses are discarded. PostgreSQL and compiled-browser fixtures cover separate owners, catalog/Admin/view reads, deletion/ownership changes, multi-page traversal, renamed/versioned blocks, retries, selection outside the first page, palette insertion, stale selections/accounts and mobile Spanish/English themes. Category lists, other histories, legacy bounds and configurable concurrent quotas remain outstanding.

## Bounded project settings history (#20)

Authenticated GET `/api/projects/:id/settings/history/page?limit=30&cursor=<bigint>` returns `{items,nextCursor}`, newest id first, default 30 and maximum 100. Positive decimal cursor strings preserve PostgreSQL bigint precision through its full signed positive range; no JavaScript-number conversion is used. Current project access/deletion is checked before reading history, without loading project YAML. The `(project_id,id DESC)` index is created by maintenance. Newer changes appear on refresh. The old array endpoint remains for compatibility, pending legacy bounds. The already bounded sync status panel continues to show its 10 most recent jobs.

The settings panel loads more changes on request, counts loaded entries, retains them for retry on failure and discards pending results on project/account/role changes. Stable ids distinguish entries with identical timestamps. Opening or saving settings restarts the history cursor. Tests use synthetic bigint ids beyond JavaScript's safe integer range, concurrent inserts, separate projects, private/public/member/Admin access and deletion. Compiled-browser checks cover retry/refresh, stale project responses and mobile English/dark display without document scrolling. Later sections describe storage quotas, legacy guards and category listing pagination.

## Document size and complexity budgets (#20)

The server enforces 2,000,000 UTF-8 bytes per YAML document, 32 levels of effective value nesting and 200,000 AST/effective values. Alias conversion failures are client errors; cycles, excessive effective depth and expanded string/key bytes above the same byte budget are rejected. Limits apply before model loops and embedded-image conversion; nothing is silently truncated. Projects allow 500 blocks, 2,000 connections and 10,000 ports total, with 128 ports per block. Exact boundaries, multibyte input, alias amplification/cycles, deep documents and over-limit creation before persistence are tested. Project validation now checks parsed blocks directly, avoiding reserialization/reparsing of each embedded block.

Authenticated GET `/api/document-limits` exposes these authoritative constants with no-store headers. Project and library YAML editors display translated limits; saving/importing/applying/creating/restoring still validates server-side. A rejected YAML application leaves the diagram unchanged. These are structural safety budgets, separate from the configurable per-account storage/revision quotas described below. Existing stored documents are not rewritten or deleted; over-budget legacy documents may require manual reduction before parsing, conversion or restoration, and raw stored YAML reads remain available under their existing permissions. This is not a guarantee about database allocation, memory usage or latency.

## Image storage admission quotas (#20, first storage stage)

Maintenance creates `image_storage_config` and an owner index without changing existing image bytes. Defaults are 1,000 retained files/100,000,000 B per personal account and 10,000 files/1,000,000,000 B for the platform. Only Admin may GET/PUT `/api/image-storage`. PUT requires all four safe integer fields (`userFiles`, `userBytes`, `platformFiles`, `platformBytes`) and `expectedVersion`; stale updates return 409. Zero closes the respective budget. Lowering capacity never deletes data; existing over-limit installations stop admitting new image bytes until capacity is raised or data is permanently purged through a separately authorized maintenance path.

Authenticated GET `/api/me/image-storage` returns only the caller's personal limits/usage. Account summaries use the owner index; they do not disclose or scan global usage. Decimal-string counters retain bigint precision. Shared catalog images count toward platform capacity, while personal files count toward both their owner and the platform. **All retained images count, including soft-deleted files.** Archive is not a storage refund. Quotas measure logical BLOB bytes and file counts, not database/index/WAL/backup allocation or disk headroom; YAML, revisions, AI results and sync payloads are outside this first storage stage.

A PostgreSQL advisory transaction lock coordinates capacity checks, configuration changes and image insertion across API processes. Usage is calculated from stored rows (no drifting counter cache). The lock/check/write share one transaction; exact capacity is accepted, concurrent excess fails with an actionable 409, and rollback leaves no debit or partial image. Uploads and legacy embedded-image conversions during runtime restores use the same admission path; multiple conversions roll back with the enclosing document transaction when a later image exceeds capacity. Maintenance conversion preserves legacy data and may put an installation over quota; subsequent runtime admissions are blocked rather than deleting/truncating historical content. Platform aggregate work can grow with retained rows, so no constant-latency claim is made.

Admin settings expose versioned capacity editing. The gallery shows personal usage and explicitly explains retained archived bytes; upload/delete refresh the usage display. View users can read their own counters. Tests use disposable PostgreSQL, separate service instances/accounts, exact byte/file boundaries, cross-account platform races, zero/lowered budgets, optimistic conflicts, archive retention and transaction/conversion rollback. Browser checks use synthetic intercepted APIs for Admin editing/conflict recovery, quota rejection without lost rows, capacity increase/upload refresh and mobile English/dark/view display. Configurable block/revision/whole-application storage budgets, category listing and legacy list bounds remain pending before #20 can close.

## Project and image collection views (#37)

`GET /api/projects/browse` and `GET /api/images/browse` expose authorized metadata with `items/nextCursor`, up to 100 items and the existing 4 MiB metadata budget per page. Both support `sort=default|name|created|modified|size`, `direction=asc|desc`, a literal `name` substring, inclusive UTC date ranges `createdFrom/createdTo` and `modifiedFrom/modifiedTo` (YYYY-MM-DD), and inclusive `minBytes/maxBytes`. Filtering precedes pagination. Changing filters requires restarting from the first page. Favorites retain their leading position and oldest-project-first order.

Metadata migration adds stored byte lengths and modification timestamps. Project sizes measure the current YAML, image sizes the normalized stored file. Existing project modification dates use the latest creation, revision or settings-history timestamp. Images begin with their upload timestamp. Database triggers track later content/settings/trash changes. The migration is repeatable and preserves revisions. UI view preferences are stored in the browser separately for projects and images.

## Document counts, revisions and retained text quotas (#20)

`document-storage/` separates config, SQL repository, service, routes and maintenance migration. Admin GET/PUT `/api/document-storage` configures per-account/platform project, block, combined revision/version and retained-text budgets, plus per-project revisions and per-block versions. PUT requires all ten integer fields and `expectedVersion`; stale changes fail with 409. Defaults: 100/1,000 projects, 500/5,000 blocks, 10,000/100,000 combined historical records and 100,000,000/1,000,000,000 text bytes per account/platform; 100 revisions per project and 100 versions per block. Zero closes that budget. Config changes never delete/truncate data; retained legacy overages block new content writes until capacity is raised or a separately implemented purge releases records.

Text accounting includes current project YAML/names, block names and every retained project revision/block version YAML and summary. The current project copy and its revision count separately because both are stored. Archived documents/history retain all counts. Shared edits debit the project owner's account, rather than the editing member. Catalog/null-owner resources debit platform capacity. This excludes image BLOBs (separate image budgets) and category/settings metadata and PostgreSQL physical allocation; a whole-application volume guard remains outstanding. Aggregates are truthful stored-row reads with indexed owner paths; their cost can grow with retained history, so constant latency is not promised.

Creation/save/restore of project and block content acquires a PostgreSQL advisory transaction lock before business writes; final count/byte checks share that transaction. Concurrent calls cannot both exceed capacity. A rejection rolls back version increments, revisions, image conversions/references and queued sync jobs together, preserving previous content. Membership/settings/archive operations stay available independently of content budgets. Maintenance seeding/conversion preserves legacy data outside runtime admission, with subsequent use reflected in aggregates. No process-local accounting cache is authoritative.

Authenticated `/api/me/document-storage` exposes only the caller's retained usage, personal limits and per-item revision/version limits. Admin settings edit capacity; other roles see their own counters and explainable limits. Quota forms are keyed by identity/role and discard pending responses on unmount. Errors preserve unsaved editor content and permit explicit retry after capacity changes. Disposable PostgreSQL tests cover races, ownership billing for shared edits, exact UTF-8 accounting, per-item/account/platform limits, optimistic conflicts, archive retention, sync/image rollback and idempotent migrations. Browser fixtures cover Admin conflict recovery, rejected save preserving YAML/diagram/revision, successful explicit retry and view/mobile English/dark counters. These stages still do not close #20: account/settings metadata and the coordinated whole-application volume guard remain outstanding; later sections describe completed category and legacy-list work.

## Bounded metadata (#20)

New block/project content rejects overlong metadata instead of truncating it: names/models/port labels 800 UTF-8 bytes, functions 8,000, node/edge/port/category identifiers 256, protocols 400, root property names 200 bytes with at most 256 root properties, and at most 64 links per block. Revision/version summaries accept text up to 8,000 UTF-8 bytes; blank summaries use the existing default. Create/save validates summaries before transactional business writes or image attachment. Embedded project blocks share these checks without reparsing each block. GitHub repository/branch settings are limited to 200/256 UTF-8 bytes before history/job writes. These are application budgets, not statements about provider limits.

`/api/document-limits` and the translated YAML hints expose the name/summary budgets alongside structural limits. Tests cover exact ASCII/multibyte boundaries, types, field/property/link counts, identifiers, summary creation/save rejection before persistence, and GitHub destinations. Existing stored metadata is preserved; over-budget content must be reduced before a new version can be accepted. Later sections describe legacy-list bounds; remaining storage scopes still keep #20 open.


## Library source-byte and legacy-array bounds (#20)

`/api/blocks/page` packs whole current blocks in immutable-id order within 4 MiB of combined YAML/name UTF-8 source bytes, in addition to the requested row maximum. A nonterminal page may contain fewer than 30 items; its cursor still points to the last whole record, so subsequent pages do not omit or truncate blocks. SQL computes the cumulative budget over capped candidates and does not return over-budget YAML to Node. JSON escaping/metadata add wire overhead; 4 MiB is a source-text budget, not an exact serialized-response size or a latency guarantee. A single legacy block above the budget returns 413; its permission-checked single-block endpoint preserves access for repair/export rather than deleting or cutting content. New validated blocks fit individually.

Legacy GET `/api/blocks` remains a name-ordered array only when all visible records fit 100 items and the same source-byte budget. Otherwise it returns an explicit 413 directing callers to the paginated library, never a partial array. Personal/catalog/Admin filters, current-version existence and deletion still apply, and internal budget flags never leave the service. Both endpoints use no-store. Other legacy list bounds and category pagination remain pending. PostgreSQL tests cover short pages, exact byte boundaries, oversized old records, ACL filtering, complete traversal and count/byte excess; HTTP tests verify explicit legacy failure and cursor-bearing whole-item pages. The frontend loader supports short nonterminal pages with its existing retry/append controls.

## Quota schema readiness (#20)

The bounded, read-only readiness probe checks the base schema marker plus both image/document quota singleton rows, positive configuration versions and valid integer limits. Missing tables/columns/rows, an older schema or corrupt config fail closed with the existing generic 503/Retry-After response; diagnostics stay private. Zero budgets are valid configuration and do not mark a readable installation unavailable. The base marker remains unchanged for compatibility with previous releases. Quota migration is required before running this release. One statement snapshot, the existing 1-second SQL deadline, cached checks and in-flight guard prevent readiness polling from building an unbounded query queue. Liveness remains independent. Disposable PostgreSQL tests cover missing/corrupt schema/config and recovery without data rewrites; HTTP tests preserve the independent registration/recovery capability gates.

## Category pages and bounded display context (#20)

Authenticated `/api/categories/page` uses canonical UUID cursors, default 30/max 100, disjoint owner/catalog candidates, active-row indexes and live ACL/deletion filters. Admin can page all active categories. `POST /api/categories/resolve` accepts only `{slugs}` (at most 64, each a valid identifier within 256 UTF-8 bytes), returns authorized matches plus their authorized immediate parents, and never enumerates a private catalog. It may return archived metadata for historical icons, with `canEdit:false`. Each response has at most 128 rows. Missing/foreign slugs are omitted. Legacy `/api/categories` preserves its array/order/deleted metadata only within 1,000 records; larger results explicitly return 413 rather than truncating. All category read/context endpoints use no-store.

The library, palette and category/block forms load category pages on request. Context resolution supplies missing block categories/ancestors without fetching every category page; notices explain that selectors/tree show loaded options. Existing category edits survive append/retry; refresh restarts the catalog and edit baselines. Newly created categories and restored/selected blocks outside the initial page resolve their own context. Identity/role resets invalidate pending pages and context requests, stop later packets and discard old errors/results. Client packets are capped at 64 slugs. TypeScript allows `.ts` import extensions for the Node22 test runner while Vite keeps the production bundle.

Authenticated `GET /api/projects/:id/category-icons?baseRevision=N` checks current project access and optionally rejects a changed base revision with 409, then returns only icon IDs for slugs already present in that project. Collaborating readers can display owner-category icons without receiving category names or catalogs. Icon contexts are capped at 1,000 identifiers; the raw project/export endpoints remain available independently. Public/share behavior is unchanged. The editor merges the project map with visible library metadata and guards delayed responses even when returning to the same project. Category icon changes still create no block versions/project revisions and enter no YAML, GitHub payload or AI context.

Disposable PostgreSQL tests cover paging, hidden/archived/changed owners, ancestors outside a page, inaccessible legacy parents, reader/Admin permissions, project membership/revocation/deletion, exact base revisions, icon updates without content revisions and legacy excess. Frontend units cover bounded packets and reset/error isolation. Compiled-browser fixtures cover context/tree/selectors, retry preserving edits, metadata reload, reader icons, late same-project/other-account responses, and mobile English/dark without document scrolling. Remaining volume scopes keep #20 open; additional legacy-array guards follow below.

## Remaining legacy metadata arrays (#20)

Legacy project/gallery listings, project revision and settings histories, and block version histories now return complete arrays only within 1,000 visible records and 4 MiB of selected user-controlled metadata source text. Larger results explicitly return 413 directing clients to paginated endpoints. ACLs, existing fields and ordering stay intact; timestamps retain their Node/ISO representation and internal bigint ordering IDs never enter the old response. No-store applies to these private reads. Library and category legacy limits remain their separately documented budgets.

The repository helper caps candidates in SQL, computes count/UTF-8 source bytes in one statement snapshot, and conditionally aggregates JSON only after the budget succeeds. PostgreSQL EXPLAIN tests verify that the JSON aggregate is not executed for a failed budget. JSON escaping adds wire overhead; this is a source-text bound, not an exact response-byte limit or constant query-cost guarantee. Whole legacy entries are rejected rather than silently truncated. Modern clients already use pages. These changes do not bound every existing paginated metadata response against oversized legacy fields; that follow-up remains open, together with other administration lists and unaccounted storage scopes.

## Metadata page source-byte budgets (#20)

Project/gallery pages and project revision/settings/block-version pages now pack whole metadata records within 4 MiB of selected UTF-8 source text and the requested maximum of 100 rows. Oversized legacy text can shorten a nonterminal page; cursors still reference its last complete record, with no omissions or truncated fields. A single over-budget record returns 413 for explicit repair. JSON aggregation only processes the accepted prefix. Source text and wire bytes differ because of JSON escaping/metadata overhead; no fixed-latency claim is made. Candidate queries remain capped at limit+1, including the disjoint project/gallery ACL scans.

Public timestamp formatting is preserved; keysets retain PostgreSQL microseconds. Settings-history bigint identifiers are cast to text before JSON construction and ordered numerically, preserving values beyond JavaScript's safe integer range. Context/account guards and load-more/retry controls work with short pages. Nine disposable PostgreSQL suites cover traversal, exact bigint/microsecond cursors, ACLs/revocation, indexes, large legacy text/JSON, legacy-array rejection and source-byte limits. This does not yet paginate every administration/AI list or cover all retained storage scopes.


### Retained GitHub synchronization capacity (#20)

Document byte budgets now include every retained `sync_jobs` YAML and destination repository/branch, plus a fixed 1 KiB allowance for bounded job metadata. Project jobs debit their project owner, legacy block jobs their block owner, and orphan/unknown-kind rows still debit the platform. Pending, successful and skipped jobs retain capacity. This is conservative logical accounting, not PostgreSQL allocated size; no rows are removed or rewritten by migration. Existing data may put an installation over budget.

Save/restore and newly configured GitHub destinations enqueue within the same quota transaction as revisions/settings/history. Capacity rejection rolls back the settings version, history and job together, including concurrent admissions from different accounts/API processes. Disabling synchronization and changing visibility remain available over quota; retry reuses existing jobs rather than adding another payload. Settings-history metadata is a separate outstanding scope. A platform/account total and retained-job counter are exposed through the existing authorized quota APIs and translated settings panel.

Worker commit metadata has a 128-byte/type bound; failed operations persist only existing redacted error codes. Retry backoff clamps the exponent before evaluation. Disposable PostgreSQL fixtures cover exact capacity, races, owner billing, legacy/orphan jobs, retention, rollback and idempotent migration; worker tests use only mocked GitHub responses. These changes do not complete the remaining AI/metadata/whole-application volume scopes of #20.

### AI analysis history pages (#20)

GET `/api/projects/:id/analyses/page` uses the existing project/date/id index, default 30 and maximum 100 rows, and the same strict `limit`/`cursor` contract as project/gallery pages. Descending date/UUID keysets retain PostgreSQL microseconds; a new analysis does not shift an in-progress traversal. Only metadata is returned, with complete records packed within 4 MiB of selected source text; a single oversized legacy record fails with 413. Snapshot/response remain permission-checked detail reads. Every request rechecks current project permissions and private responses use no-store.

The previous offset endpoint remains available for existing clients, capped at offset 1,000 with strict canonical validation and the same source-byte budget. It explicitly rejects continuation beyond that bound and directs clients to keysets. It is a compatibility path, not a stable traversal under concurrent insertion.

The AI inspector uses the shared paged-list loader: retry preserves loaded rows, refresh restarts the cursor, and a translated count reports loaded analyses. Provider-status failures do not suppress saved history. Project/account/role/edit-permission lifecycle changes discard late page/detail/provider-status results; history and results remain safe text. Read-only users do not request spending quotas or receive execute controls. Disposable PostgreSQL/HTTP tests cover timestamp ties, concurrent insertion, ACL/revocation/deletion, whole-record byte limits and legacy boundaries. Compiled-browser fixtures cover pagination/retry/refresh, escaped response text, late page/detail responses and mobile English/dark layout without screenshots or real provider calls. Retained AI-storage accounting and reservations are described below.

### Admin accounts and project collaborators (#20)

Admin GET `/api/users/page` and owner/Admin GET `/api/projects/:id/members/page` use immutable ascending UUID keysets (30 default, 100 maximum), existing user/member primary indexes and 4 MiB whole-record metadata pages. Renaming or deactivating an account does not move its cursor; inactive accounts/members remain visible. Account pages expose only id/email/role/active/date, never password hashes or session state. Collaborator pages retain their user_id/email/role/active contract. Access is rechecked before metadata reads, including each continuation; editor/reader or public project access alone cannot enumerate collaborators. Private list responses use no-store.

Legacy account/collaborator arrays keep their email ordering within 1,000 records/4 MiB and reject excess with 413, directing consumers to pages. The Admin table and project settings now load more explicitly, count loaded rows and offer refresh. Failed continuations preserve current rows and unfinished form input; role/access changes reload the first page after the mutation. Identity/role/project lifecycle resets discard obsolete responses. PostgreSQL/HTTP tests cover immutable cursors, access isolation, archive visibility, legacy count/byte rejection and absence of private credential fields. Compiled-browser fixtures cover Admin role changes, inactive controls, collaborator removal, retries with preserved input, late project responses and mobile English/dark layout. No real accounts, emails or infrastructure are used for these tests.

### Bounded historical comparisons (#20)

Project/block comparisons validate each stored input before calling jsdiff: at most 2,000,000 UTF-8 bytes and 50,000 logical lines per version, then at most 10,000 insert/delete edits and 1,000 ms inside the diff algorithm. The installed jsdiff abortable patch API returns `undefined` on excessive work; Sugar translates that into an explicit 413 with instructions to download the versions for external comparison, never an empty 200. These are comparison budgets, not new save limits or a hard end-to-end response deadline: database reads, tokenization, formatting and scheduling add work outside the algorithm timer.

Both histories share the helper and retain their existing permissions and raw version endpoints. No stored YAML is rewritten, and byte/line excess is rejected before diff tokenization. Authoritative limits are included in `/api/document-limits` and translated hints alongside both comparison controls. Tests verify applicable patches, exact UTF-8/line boundaries, unrelated large texts, permission checks before comparison, and continued raw access after rejection. Compiled-browser fixtures verify that an error preserves history, selected versions and project revision, an explicit retry renders a patch, and mobile English/dark layout remains fixed. Account/settings metadata and the coordinated whole-application volume guard remain pending.


### AI storage reservations before provider calls (#20)

Document byte budgets include retained analysis snapshot/response/focus/provider metadata and usage, plus 1 KiB of fixed record allowance. The durable AI call ledger adds 1 KiB plus its actual payload-hash bytes per call and any active storage reservation. Project analyses/calls debit the project owner even when an editor executes them; connection tests debit the caller. Null-owner projects and legacy/orphan analysis rows still count globally. Archived resources and failed/uncertain/successful call records retain usage; no migration deletes content. This is conservative logical accounting, separate from PostgreSQL allocated bytes and the remaining whole-application guard.

Before contacting DeepSeek, one transaction reserves the token/request budget and storage for the exact PostgreSQL JSONB representation of the planned analysis, up to 1 MiB of response and 256 bytes of sanitized usage. No snapshot copy is added to the call ledger. Admission shares the document-capacity advisory lock with normal content writes, including concurrent accounts/API processes. Insufficient/corrupt storage configuration fails before contacting the provider and rolls back the call/token claim. Lock order is AI budget then document capacity; document/image writers never acquire the AI lock. Readiness now also verifies the bigint/non-null AI reservation column, so migration is required before rollout.

Settlement stores the successful analysis and releases the reservation atomically. Already admitted results can settle when an administrator lowers limits meanwhile; their actual stored size must fit the original reservation. Failed calls release reserved payload capacity while retaining their call record and conservative token debit. Uncertain/crashed calls retain their storage reservation for a potential late result and are never automatically reissued; manual recovery/purge is a separate outstanding operation. Idempotent replay does not reserve another payload or call the provider again. Connection tests reserve only their retained ledger overhead.

Provider JSON is limited to 2 MiB while streaming (oversized declared bodies are cancelled), with an additional 1 MiB UTF-8 response-text ceiling alongside the existing 4,000-token output limit and 120-second timeout. Excess or invalid output fails explicitly, without truncation or automatic retries. Usage retains only nonnegative safe integers for the three supported token fields. Admin and personal storage panels display retained analyses/calls and reserved bytes in both languages; admission errors preserve the current canvas/focus for an explicit retry.

Disposable PostgreSQL/HTTP tests cover pre-provider rejection, owner billing, exact account/platform capacity, races between AI admissions and document writers, failure rollback/release, legacy/archive retention and migration, uncertain reservations, duplicate IDs, maximum response storage and settling after capacity is lowered. Provider tests use bounded/mock streams, including invalid JSON, oversized headers/body/text and redacted usage. Node22 API/frontend, compiled-browser admission/retry/counters and isolated Compose validate the integration without real provider calls or emails. Account/settings metadata and a coordinated total including image BLOBs still keep #20 open.


### Category metadata capacity (#20)

Retained category names, normalized keys, slugs and icon IDs now debit the same per-account/platform document byte budgets, plus 512 bytes of fixed row allowance. Null-owner/catalog categories debit only the platform; archived and legacy rows retain capacity. Missing legacy text fields count as zero text bytes while retaining the fixed allowance. The storage panel exposes the retained-category count in Spanish and English. Existing limits are preserved; no new quota field or automatic deletion is introduced.

HTTP category creation/renaming uses the shared capacity lock and the same transaction/query function for permission checks, metadata writes and admission. Rejection rolls back name/icon/row changes together. Competing owners and document/AI writers cannot spend the same remaining capacity. Archive remains available over quota and does not release retained bytes. Parent ownership, subcategory icon inheritance and catalog permissions remain unchanged; icon/name changes still create no block versions or project revisions. Migration adds an owner index covering retained/archived rows.

Disposable PostgreSQL/HTTP fixtures verify exact UTF-8 accounting, zero/exact account/platform boundaries, simultaneous writers, rollback, scoped ownership, archived/null legacy records, inheritance and unchanged content histories. Compiled-browser fixtures verify that a rejected creation retains name/icon and an explicit retry succeeds, plus Admin/reader counters and mobile English/dark layout. Account/settings metadata and the coordinated total across document/image budgets still remain outstanding for #20.

### Coordinated total storage guard (#20)

`storage-total/` adds a logical total across every retained table: image bytes, documents and their histories/settings history, AI analyses/calls (including reserved `ai_calls.storage_bytes`), GitHub jobs, categories, and account/configuration metadata (users, collaborators, sessions, image references, registrations, recovery actions and settings tables). It complements, and does not replace, the existing image/document/AI budgets. Counts are logical UTF-8/BLOB bytes, not PostgreSQL pages, indexes, WAL or disk allocation.

Admin configures `platformBytes`, `aiBytes`, `userAiBytes`, `syncBytes`, `projectSyncBytes`, `categoryBytes` and `configBytes` through `GET/PUT /api/total-storage` (optimistic `expectedVersion`; stale saves return 409). Zero is valid; lowering a limit never deletes data.

Enforcement lives in PostgreSQL: one deferred constraint trigger per counted table maintains `total_storage_usage` (one row) and per-account AI / per-project sync rows in `total_storage_scopes`. Because triggers are `DEFERRABLE INITIALLY DEFERRED`, the shared counter row is locked only at COMMIT, after every feature lock, so lock order stays global and acyclic; immediate triggers deadlocked writers that take an advisory/row lock after their first write. Over-budget transactions fail at COMMIT with `PZ001` (HTTP 409) and roll back completely; a missing configuration raises `PZ002` (503).

Every write is counted, including migration/maintenance writes, so counters do not drift; only the `sugar_runtime` role is rejected. Sessions and account-recovery actions are counted but never rejected, so sign-in, recovery and raising the quota keep working when storage is full. Settled AI analyses are also unenforced: their bytes were admitted with the reservation before the billable provider call, and the reservation is released in the same transaction. Migration recomputes all counters under table locks and is idempotent; readiness fails closed unless configuration, the counter row and all deferred triggers are present.

The disposable PostgreSQL test covers exact boundaries, concurrent writers, COMMIT-time rollback, scoped AI/sync races, reservation-before-settlement, unenforced sessions, maintenance writes and the write-then-lock ordering that deadlocked the immediate version. HTTP verification against a migrated scratch database confirmed 409 without persistence, stale-version 409, sign-in over quota and recovery after raising the limit.

### Final total-quota flow checks (#20)

The shared quota/migration failures now include stable public `code` values (`storageQuotaExceeded` and `storageUnavailable`) alongside their existing status and safe `error` text. The AI client translates these into actionable Spanish/English storage errors without retrying a billable operation. Database diagnostics remain private. The total guard reserves nine status bytes for each AI call, so a connection test can transition from `reserved` to `succeeded` at exact capacity or after an administrator lowers limits; measurement, scope counters and migration use the same allowance.

A disposable Compose stack with the active total guard and restricted runtime was exercised through its real compiled UI/API: optimistic Admin conflict/reload, zero budget, exact usage display, rejected project YAML/settings, AI reservation, library version/category, image upload and account creation, with drafts retained and no partial writes. Raising capacity allowed an explicit successful save. Both Spanish/light and English/dark mobile panels retained the fixed viewport and all seven controls. Existing PostgreSQL fixtures also cover exact connection-test settlement and recomputation. No real users, emails, provider requests, production settings or screenshots were used. Production usage versus the defaults remains an owner review, separate from technical validation.

### Uploaded image decoding and normalization (#21)

New uploads and runtime embedded-image restores keep PNG/JPEG/WebP, with canonical base64/signature checks followed by full decoding and re-encoding through pinned Sharp 0.35.5/libvips. Limits exposed by `/api/document-limits`: 1,000,000 input/stored bytes, 4,096 pixels per side and 4,000,000 pixels total. Static images only: animated WebP/APNG are explicitly rejected rather than silently flattened. A valid compact input whose normalized output exceeds 1 MB is rejected without truncation, resizing or automatic quality retries.

EXIF orientation is applied to pixels; alpha and dimensions are retained (swapped by orientation as needed). Output is sRGB, with original EXIF/ICC/XMP/IPTC/orientation metadata removed. Encoder-generated technical fields can remain. PNG remains lossless; JPEG/WebP are re-encoded at quality 90. Native warnings/truncation, corrupt content, MIME mismatch and limits return fixed Spanish/English errors without decoder diagnostics. Two active operations per API process, no application wait queue, one libvips thread per operation, disabled cache and a five-second processing timeout bound this work; these are not a hard whole-request memory/latency guarantee or a distributed gate.

Authorization precedes decoding. Quotas debit the actual normalized bytes, with the same transactional admission/references/publication rules. Existing gallery rows/URLs/BLOBs and historical YAML are never rewritten by this feature. Maintenance alone can transport legacy embedded bytes under the previous signature/byte checks, preserving data that a new strict decoder would reject; no HTTP parameter enables this exception. Runtime restoration of corrupt embedded content fails and rolls back. External HTTPS image URLs are not downloaded or normalized by the server.

Use Node22 and install dependencies on the target platform; do not reuse a host glibc `node_modules` tree in Alpine/musl. The lock contains optional native packages for both platforms; production Docker `npm ci`, native module loading and the actual restricted Compose runtime were verified. npm audit reported no advisories at this checkpoint; CI also scans final images. See the primary Sharp docs for [untrusted-input constructor limits](https://sharp.pixelplumbing.com/api-constructor/), [metadata/output defaults](https://sharp.pixelplumbing.com/api-output/) and [cross-platform installation](https://sharp.pixelplumbing.com/install/).

Tests cover all accepted formats, EXIF rotation, stripped private metadata, alpha pixels, corrupt/truncated files, MIME/signature failures, exact dimensions/pixel limits, animations, bounded concurrency/release, output-byte expansion, maintenance conservation and pre-decode authorization. Full CI-style integration was reproduced against disposable PostgreSQL with two real runtime-role APIs and mocked DeepSeek: 222 tests passed without skips. Real compiled-browser/API checks cover normalized quota accounting, private/shared/revoked/public image permissions, image rendering and PNG/SVG exports (verified image pixels), plus mobile English/dark errors and explicit WebP retry. No screenshots, real emails/providers or production data were used.

### MFA (#18, enrollment defaults off)

`mfa/` contains protocol helpers, maintenance migrations, transactional repositories and HTTP adapters. Enrollment defaults off and no account is enrolled automatically. Keep enrollment disabled until the complete UI/recovery checks and owner key/backup preparation are approved. Owner key/recovery setup and a separately authorized release remain required before offering or requiring MFA in production.

The production TOTP profile is SHA1 HMAC, six ASCII digits, 30 seconds and at most one step of skew each way, using a generated 160-bit Base32 seed. Matching returns the consumed step; the verification transaction stores it to prevent reuse. Independent Node crypto implementation tests the public [RFC 4226](https://www.rfc-editor.org/rfc/rfc4226.txt) and [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238.txt) vectors, including 64-bit counters and times beyond 2038. Provisioning URIs use fixed Sugar issuer/profile and an escaped account label following the [Authenticator URI format](https://raw.githubusercontent.com/wiki/google/google-authenticator/Key-Uri-Format.md); no remote QR service receives secrets.

A seed envelope uses AES-256-GCM, fresh 96-bit nonces, authenticated version/account context and a dedicated 256-bit `MFA_ENCRYPTION_KEY`. Missing keys/corrupt envelopes fail closed with fixed errors. No existing AI/mail key is reused; protected `_FILE` loading and both Compose variants support it; malformed or reused AI/mail keys fail configuration validation. Recovery helpers generate ten 128-bit random codes and account/purpose-separated SHA256 hashes; no slow password hash is needed for these high-entropy random values. Hash verification does not require the encryption key, supporting future key-loss recovery. Single-use semantics still require atomic database consumption and are not provided by these pure helpers.

Maintenance creates one `mfa_credentials` row at most per existing account (none are automatically enrolled). PostgreSQL checks bound encrypted envelopes, at most ten distinct recovery hashes, a replay watermark, five failed attempts, and complete pending-enrollment/challenge tuples including credential versions. Ciphertexts/hashes/counters survive repeated migrations; account deletion cascades to its MFA metadata. A unique partial index prevents challenge-hash collisions. The schema alone does not validate proofs or mint sessions; the internal repositories below implement those transaction boundaries.

MFA metadata contributes its ciphertexts, recovery hashes and challenge digest plus a fixed 256-byte structural allowance to `configBytes` and the platform total. Like sessions/recovery, its bounded writes are counted but never rejected at full capacity, preserving future recovery access. Deferred accounting, full recomputation, runtime-role updates/deletes and readiness are covered in disposable PostgreSQL tests. The total guard now covers 21 tables; existing account documents and preferences remain intact. A future release requires the explicit maintenance migration before the new readiness probe can pass.


The internal `createMfaChallenges` repository now issues a five-minute opaque challenge after rechecking a preverified password hash against the locked, active account. Only its SHA256 digest is stored. Rotation never resets the account-wide failure budget: five failures lock verification for fifteen minutes from the first failed attempt; counters persist across repository instances. Database time is read after acquiring account → MFA locks. Expired/superseded challenges, inactive accounts and changed credential versions fail closed.

`consume` verifies TOTP and advances its replay watermark, or removes exactly one recovery hash without requiring the encryption key. Factor consumption, challenge invalidation and a required internal completion callback share one PostgreSQL transaction. The future authentication integration must create its verified session in that callback and issue a cookie only after commit. Callback failure rolls consumption/session writes back; invalid-factor results are thrown only **after committing** their failure counter. Two simulated replicas cannot consume the same TOTP/challenge or recovery code twice. HTTP adapters below use these foundations; the frontend provides matching setup/login/recovery flows.


Internal enrollment requires a preverified current password hash, a live account/session checked under lock, and the current Admin role. It returns a new seed/URI only for a ten-minute pending enrollment; restarting does not reset failures. Confirmation checks the enrollment ID, credential version, TTL and TOTP before enabling anything. The consumed step and ten recovery hashes are persisted atomically, the account credential version advances, all other sessions are revoked, and a NEW verified session/cookie replaces the rechecked current session. Every previous session ID is revoked, including copies of the current cookie. Recovery codes are returned once after commit. A revoked/expired current session cannot be resurrected by confirmation. Existing unenrolled accounts retain password-only login.

`user_sessions.mfa_verified` defaults false. A database INSERT/identity/verification-update trigger rejects unverified sessions for enrolled accounts (`PZ003`), including old API replicas; session lookup/listing independently require the flag for an enrolled account. The normal session repository also refuses password-only creation, while its internal `createVerified` must run inside the challenge-consumption transaction with the matched account version. Readiness requires the boolean NOT NULL column and enabled database guard. Migration is explicit and preserves existing sessions/accounts. Tests cover concurrent activation versus repository/old-style SQL login, revoked sessions, changed credentials, rollback after partial activation, repeated migrations, and real session creation through recovery after losing the encryption key. The HTTP adapters now verify passwords through the bounded credential worker, limit requests and audit outcomes; UI/browser verification covers setup/login/recovery in both languages and themes.

## Trash and owner-managed resources (#19)

`trash/` owns the lifecycle of projects, blocks and images after creation. `DELETE /api/projects/:id`, `/api/blocks/:id` and `/api/images/:id` move a resource to the trash (`deleted_at`) for its owner (project creator, library/gallery owner) or Admin; the shared catalog remains Admin-only and `view` accounts get 403. Resources the caller cannot manage answer 404, so trash routes never reveal another account's items.

- `GET /api/trash` pages the caller's trashed items (Admin: all, with owner email) by `(deleted_at,id)` cursor, newest first, with `purgeable` and `purge_after`.
- `POST /api/trash/:kind/:id/restore` (`kind`: `project|block|image`) restores while the item is in the trash.
- `DELETE /api/trash/:kind/:id` with `{ confirm: <exact name> }` purges permanently, only after 30 days in the trash. Nothing is purged automatically. Purges run in one transaction under the resource row lock and delete dependants explicitly (foreign keys are `NO ACTION`): project revisions, settings history, members, analyses, sync jobs and image references; block versions and references; image references. AI call ledger rows keep their budget history with `project_id` set to NULL. Concurrent restore/purge never both succeed.

Owner decisions (5 November 2026): 30-day minimum before permanent deletion, manual purge by owner or Admin, and trashed resources keep working where already used. Concretely, a trashed image keeps serving its existing block/project references and private-share readers (only the open catalog grant and gallery listings require an untrashed image), but cannot be attached to a new resource; after a purge those references return 404 and documents that still mention the URL stay editable (unknown image IDs grant nothing). Trashed blocks disappear from libraries; projects keep their block snapshots. A trashed project is hidden from collaborators, public and shared routes, revokes its private link (restoring does not revive it) and pauses GitHub sync until restored. Trashed data keeps counting toward quotas until purged; purges release document, image and total-storage usage through the existing row-based accounting and triggers.

Previously archived (Admin-deleted) projects, blocks and images now appear in their owners' trash. Archived images, which used to be blocked for every reader, again serve their existing references.

Unit tests cover permissions, retention, confirmation and transaction use; the PostgreSQL/HTTP suite covers cross-account isolation, collaborator/link/sync effects, pagination, restore, purge cascades, counter accuracy and restore/purge races.


The internal management repository disables an existing factor or regenerates all ten recovery codes only for the caller's live verified session, with a freshly preverified current password plus TOTP or one recovery code. It shares persistent attempt limits with login/enrollment, consumes proofs under the account/MFA locks, rotates the credential version and invalidates other sessions/pending login challenges. Regeneration replaces every old recovery hash and displays new codes once after commit; disable wipes encrypted seeds, pending setup, replay and recovery material, rotating to a new password-only session and cookie. A demoted Admin can still manage their own existing factor. Key-loss recovery can regenerate/disable without decrypting a seed. Rollback and concurrent regeneration preserve one-use semantics. Authenticated HTTP adapters verify the submitted password with the bounded credential worker before passing its checked hash, and audit success/failure without credentials.


MFA HTTP contracts (all private/no-store; proof bodies capped at 4 KiB):

- `POST /api/login`: unchanged 200 user/cookie for unenrolled accounts; 202 `{mfaRequired,challenge,expiresAt}` and a cleared browser cookie for an enrolled account. Never grants a session on the first factor alone.
- `POST /api/login/mfa`: `{challenge,code,recovery?}` completes proof and session creation atomically; cookie only after commit. IP/global/per-challenge gates plus persistent per-account failures.
- `POST /api/login/mfa/recover`: explicit lost-authenticator recovery using a password-verified challenge and one unused recovery code. Atomically wipes the factor, invalidates all old sessions/challenges, advances credential version and grants one new password-only session. Works with the last code and without the encryption key; it is never an automatic fallback from ordinary login.
- `GET /api/me/mfa`: only `{enabled,recoveryCodesRemaining,keyAvailable,canEnroll}` for the current account.
- `POST /api/me/mfa/enroll`: `{currentPassword}`; Admin only, requires `MFA_ENROLLMENT_ENABLED=true` and independent key. Returns setup seed/URI/id once for a ten-minute confirmation window.
- `POST /api/me/mfa/confirm`: `{enrollmentId,code}`; confirms setup. Enrollment flag must still be enabled.
- `POST /api/me/mfa/recovery-codes` and `/api/me/mfa/disable`: `{currentPassword,code,recovery?}`; own current verified session and both proofs, credential gate, no override of another account.

Unknown fields cannot inject role, target account or verification status. Wrong authenticated proof is 400 (keeps the current valid browser session); public proof failure is 401. Counter exhaustion is 429; missing/corrupt key is fixed 503, without decryption diagnostics. Enrollment disabled returns 403; disabling enrollment never bypasses an existing factor or disables its login/recovery routes. Events `auth.mfa_enroll`, `auth.mfa_confirm`, `auth.mfa_verify`, `auth.mfa_recover`, `auth.mfa_recovery_regenerate`, `auth.mfa_disable` follow the closed audit schema and omit passwords, seeds, URIs, cookies, challenge strings and recovery codes.

Recovery rehearsal on a disposable installation: enroll a synthetic Admin; save the displayed recovery codes offline; remove its MFA key and disable new enrollment; sign in with its password, choose explicit lost-authenticator recovery and use one code; confirm all old sessions and proof material were invalidated; restore a **new independent** key and allow a fresh enrollment. The HTTP test covers the final single remaining code, unknown-field rejection and audit redaction. This does not configure an actual account or key. If both the authenticator and all unused recovery codes are lost, do not offer an HTTP bypass; a separately authorized owner intervention is needed. Preserve the key in the separately encrypted backup key package; no package/service is automatically provisioned here.


Frontend: Settings contains the account MFA panel (Admin enrollment; existing enrolled accounts can manage their own factor). Manual Base32 setup and an `otpauth:` authenticator link, confirmation, one-time recovery-code display/download, regeneration and explicit disable are translated in Spanish/English. Login handles the 202 challenge separately from a logged-in user, supports normal backup sign-in and an explicit lost-authenticator reset with a clear warning. Seeds, challenges, password inputs and backup codes stay transient, never in localStorage/sessionStorage; closing/unmounting clears them. Responses after unmount cannot reopen secret views. Invalid proofs retain the pending form and do not retry automatically. Shared/public diagrams do not show these controls.

Browser testing found a security defect in retaining the current session ID at activation: a copied pre-MFA cookie inherited verification. Activation, regeneration and disable now revoke **all** old identities and mint a fresh session/cookie only after proof and transaction commit. Do not reintroduce an in-place upgrade for convenience. PostgreSQL/HTTP tests reject old current-cookie copies, and the real-browser suite verifies cookie-copy revocation.

The internal management repository disables an existing factor or regenerates all ten recovery codes only for the caller's live verified session, with a freshly preverified current password plus TOTP or one recovery code. It shares persistent attempt limits with login/enrollment, consumes proofs under the account/MFA locks, rotates the credential version and invalidates other sessions/pending login challenges. Regeneration replaces every old recovery hash and displays new codes once after commit; disable wipes encrypted seeds, pending setup, replay and recovery material, retaining only the reauthenticated current session as password-only. A demoted Admin can still manage their own existing factor. Key-loss recovery can regenerate/disable without decrypting a seed. Rollback and concurrent regeneration preserve one-use semantics. These methods remain internal; authenticated HTTP adapters must verify the submitted password with the bounded credential worker before passing its checked hash, and audit success/failure without credentials.

## Public identity (#24, stage 1)

Owner decision (5 November 2026): each account may set an optional public name; private email is shown only to the account itself and Admin. `users.display_name` (NFC, whitespace-collapsed, 1–60 code points, no control/format/separator characters, enforced by the API and a PostgreSQL check) is edited with `PATCH /api/me { displayName }` (empty or null clears it) and returned by `/api/me`. It counts toward `configBytes` and the platform total.

Repositories return `<role>_id`, `<role>_name` and `<role>_email` for every person shown in a response, and `shared/identity.js` serializes them per viewer into the existing `creator`/`author` fields: the public name when set; otherwise the email only for that person or Admin; otherwise `null`, which the UI renders as “Sugar user”. This covers public and shared projects (always anonymous: name or `null`), project lists/pages and details, revisions, settings history, block versions, gallery listings and AI analyses (which keep `author_id`). Byte-bounded metadata pages count both identity columns. Owner-only collaborator management and Admin user/trash views keep emails because those callers invite or administer accounts by email. Earlier releases exposed the creator email in public/shared project responses and catalog image listings; that leak is closed.

### Profile photo (#64)

`profile/avatar.js` stores one optional photo per account in `user_avatars`, as a 96×96 WebP data URL of at most 40,000 characters. `GET`, `PUT { mime, data }` and `DELETE /api/me/avatar` always act on the session account and any role may use them. Uploads reuse the gallery checks (`imageBytes`, `normalizeImage`: PNG, JPEG or WebP, 1 MB, 4096 px per side, no animation), then keep only the re-encoded thumbnail: the original and its metadata are never stored. Bytes count toward `configBytes`; the quota trigger uses a name outside the original prefix so the previous image keeps passing readiness after migration. Closing the account erases the photo permanently (reopening does not restore it), and the account export includes it as `avatar.webp`.

### Text authorship (#65)

A text on the board is still the `annotation.kind === 'text'` node; there are no comment objects, tables or endpoints. It gains two optional fields: `showAuthor` (boolean, the visible signature) and `author` (the creator's account ID). `projects/text-authorship.js` decides `author` on every save under the project lock, so the value in the YAML is only a claim:

- A text already in the current revision keeps its stored author, or stays unsigned if it predates this feature.
- A new text, a copy (new node ID) or an imported file belongs to the session user.
- A new node that is not claimed by the session user may be an undone deletion: its author is recovered from the 200 newest revisions of the same project.
- Restoring a revision keeps the authors stored in it. Image annotations never carry an author.

Only the project team (owner, collaborators and Admin) receives author IDs. `GET /api/projects/:id` adds `text_authors` for them: public name, photo and a tag that distinguishes unnamed people inside that project; never an email. A closed account keeps only the tag. Saves with texts also return `annotation_authors` so the open editor adopts what was stored. Public and shared views, visitors of public projects, revisions and diffs read by them, YAML downloads, account exports and GitHub receive the same document without `author`.

The board draws the signature (#66) inside the same text box, above the message, only when `showAuthor` is true and the viewer received that author. “Mostrar autor / Show author” in the text properties grows the box by the signature height. It is off by default. SVG and PNG exports remove the signature and keep the text.

## Account export (#24, stage 2)

`GET /api/me/export` streams a ZIP of the requester's own data, built with Node's `zlib` (deflate + CRC-32; classic non-ZIP64 archive bounded by the existing quotas). It is read in one `REPEATABLE READ, READ ONLY` transaction and written with response backpressure, so the API never buffers the archive or uses its 16 MiB `/tmp`. One export may run per account and two per process (`429` with `Retry-After` otherwise); errors before the first byte use the normal JSON path, and later failures or client disconnects abort the response instead of producing a truncated archive that looks complete.

Contents (owner decision, 5 November 2026: everything, as ZIP): `README.txt`; `account.json` (profile and session timestamps without identifiers); `collaborations.json` (other owners' projects the requester belongs to, metadata only); `categories.json`; per owned project `project.json`, `current.yaml`, `revisions/<n>.yaml` + `revisions.json`, `settings-history.json`, `members.json` and `analyses/<id>.json`; per personal block `block.json`, `versions/<n>.yaml` + `versions.json`; personal images plus `images/images.json`. Trashed items are included with `trashed_at`. Entry names use resource IDs, never user-supplied names. Password hashes, session IDs, auth versions, MFA secrets/recovery hashes and private share tokens are excluded; other people appear through the public-identity serializer, except the collaborators the owner invited (`members.json`), whose emails the owner already manages.

## Account closure (#24, stage 3)

Owner decision (5 November 2026): closing moves the account's resources to the trash for 30 days. `POST /api/me/close { currentPassword, confirm: <own email> }` (any role; 4 KiB body and credential rate limits) verifies the password outside the transaction, then under the account row lock requires the same hash, refuses the last active Admin (all active Admin rows locked in id order), sets `active=false`, `closed_at=now()` and a new `auth_version`, revokes every session, deletes pending recovery/email-change actions, and moves owned projects (revoking private links), personal blocks and personal images to the trash with `deleted_at = closed_at`. Items trashed earlier keep their own timestamps. Login and recovery already require an active account.

`POST /api/users/:id/reopen` (Admin) works only within 30 days of `closed_at`: it restores exactly the resources whose `deleted_at` equals `closed_at` (compared in SQL to keep PostgreSQL microseconds) and reactivates the account; the person signs in again and private links stay revoked. After the window the account stays closed and its trash follows the #19 purge rules (owner decision: manual purge only). Admin user listings expose `closed_at` and `display_name`. Emails of closed accounts remain reserved; closure does not anonymize or purge data automatically.

## Privacy, AI disclosure and support (#25)

`web/src/privacyContent.ts` holds the informational privacy/help text (Spanish and English), rendered by `PrivacyHelp.vue` at `/?privacy` with or without a session and linked from sign-in and Settings. Owner decisions (5 November 2026): maintained by Maykol Rey; support at maykolrey@gmail.com; vulnerabilities through GitHub private vulnerability reporting (enabled on the repository, see `SECURITY.md`); the text is explicitly informational and pending legal review, not binding terms. It describes only enabled features: data kept, visibility/links/public identity, exactly what is and is not sent to DeepSeek, GitHub sync and SMTP, the session cookie and local UI preferences (no analytics), retention (trash and closure 30 days, manual purge, recovery 15 min, registration 30 min, share links indefinite by default with optional expiration, pre-update backups that are never deleted automatically) and self-service export/closure. `web/tests/privacyContent.test.mjs` keeps both languages aligned and fails if a stated period, the AI provider endpoint or the omitted AI fields drift from the API code. Pending owner/legal work: binding terms, content ownership/licensing, controller details beyond the maintainer name and any jurisdiction-specific rights.

## Accessibility review (#28)

Audited on 5 November 2026 against a disposable Compose stack with representative data (project with two blocks, a connection, library image, public project), in Spanish/light/1366 px and English/dark/390 px. Results are reported as text; no screenshots are published.

- **axe-core 4.10.2, WCAG 2.1 A/AA:** 0 violations on sign-in, privacy, public view, projects, editor, library, gallery, trash and settings. Fixed along the way: canvas zoom/fit/lock buttons had no accessible name (`CanvasControls.vue` now names them and exposes the lock state with `aria-pressed`); the light theme accent (`#c95016`, 4.27:1 on the page background) became `#b54711` (≥4.5:1 on backgrounds, surfaces and with white text); in-text links on the privacy page are underlined so they do not rely on color.
- **Keyboard:** every screen is traversable with Tab and every focus stop has a visible indicator and an accessible name. Added a skip link to the main content; canvas nodes show a focus outline (Vue Flow removed it). On the canvas, Tab reaches blocks, Enter/Space selects, arrow keys move and Escape deselects; keyboard selection now opens the block in the inspector like a click (`canvasSelection.ts`, previously only pointer clicks did). Editor export buttons announce their action (“Export YAML”, “Download SVG/PNG”) instead of just the format.
- **Exports/imports:** YAML export keeps nodes and connections and re-imports to an identical structure; PNG and SVG exports produce valid files containing the blocks. Verified in Playwright Chromium and Google Chrome 156.

Known limits: creating a connection between ports requires pointer dragging; the keyboard alternative is editing `edges` in the YAML panel. Firefox and Safari were not automated (no Playwright builds available here), no screen-reader session (NVDA/VoiceOver) was run, and confirmations still use native browser dialogs. Automated rules do not cover every WCAG criterion.

### Per-account GitHub authorization foundations (#22, not connected yet)

`github-link/` supplies the account-bound authorization, persistence, destination grants, HTTP adapters and worker described below. Shared installation credentials are no longer consumed.

The new client accepts only GitHub App **user** tokens (`ghu_`), never an installation/PAT token. Web authorization uses random state and S256 PKCE with a fixed same-origin `/oauth/github/callback`; client secrets and authorization codes are sent only in JSON to GitHub's fixed token endpoint. Access/refresh/verifier envelopes use AES-GCM with distinct account, connection-generation and purpose context; an independent key is required by the future bootstrap.

Before a revision write, the client rechecks user-accessible installation/repository membership, write permission, suspension/archive status, namespace/ID/name and an existing branch using that same user token. Only `projects/<uuid>/revision-<integer>.yaml` is writable. Matching existing blob content is success without another commit; different content is a conflict, never overwritten automatically. Requests have one combined 10-second deadline, a 4-MiB streamed response budget, no redirects and no automatic retries. Catalogs are bounded at 1,000 rows/20 pages with explicit excess errors. Provider errors are fixed codes; bodies/headers/network diagnostics never become public errors.

Reference contracts: [GitHub App user authorization and PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app), [user-accessible installations/repositories](https://docs.github.com/en/rest/apps/installations), [refresh](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens), [single-token revocation](https://docs.github.com/en/rest/apps/oauth-applications#delete-an-app-token), [Git blob identity](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects). No credentials or external repositories were used for tests.

## Getting started, templates and editor help (#26)

New accounts see a **Getting started** guide on the project list (five steps from creating to exporting/sharing); once projects exist it collapses behind a “Getting started” button. Editors can create a project from three templates (`web/src/projectTemplates.ts`: empty, sensor node, power supply) or pick one in the new-project form. Templates are self-contained diagrams with block snapshots and no image, category or library references, created through the normal `POST /api/projects` path as a private project of the caller, so they grant no access and expose nothing; `view` accounts see the guide without template actions. `web/tests/projectTemplates.test.mjs` validates every template in both languages with the API's own `validateProject`.

The editor inspector gains a **Help** tab (`helpContent.ts`, Spanish/English) covering blocks, ports, connection rules, the YAML structure with an example, saving and revisions, publishing/sharing and export/import, linking to the privacy page. Connection validation errors in `model.js` are now actionable and bilingual: they name the block and port (`MCU · SPI → IMU · I2C`), state the rule and how to fix it, while keeping their Spanish prefixes. The palette “add” button announces its action in the interface language.

#### GitHub stage 2: internal account/session persistence

The internal link repository/service now binds a ten-minute one-use OAuth state and encrypted PKCE verifier to the authenticated account, exact session, credential version and configured App client. State is claimed durably before code exchange; a superseded flow cannot overwrite a newer link. Completion rechecks the current session/account, stores only account/generation/purpose-bound ciphertext and exposes a sanitized GitHub identity. Disconnect removes local state first; single-token revocation is best effort and never revokes an entire shared App grant. Password, MFA/credential-version, role, activation and account-closure changes discard links and pending state through a database trigger.

Single-use refresh uses a durable intent committed before its provider request. Other replicas see busy/interrupted state rather than reusing the same refresh token. Verified refreshed credentials are committed separately before catalog reads, so a later read error cannot roll them back. An ambiguous refresh requires explicit reauthorization, including after process/DB interruption; there are no automatic refresh HTTP retries. Connection data reserves 8192 logical bytes and the pending state 2048 before authorization, within the total configuration quota (23 counted tables). Encrypted fields and metadata are constrained to fit those slots. Finishing OAuth/refresh has no positive quota delta; cleanup/disconnect release slots. Existing account data is preserved by repeated migrations.

`GITHUB_CONNECT_ENABLED` defaults false. Future HTTP/bootstrap uses `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, an independent `GITHUB_USER_ENCRYPTION_KEY`, canonical `PUBLIC_ORIGIN` and the fixed callback path. Secret-file loading is supported; reusing AI/mail/MFA keys is rejected. Both Compose variants carry these optional inputs. No real key, App registration or authorization has been configured. The following stages integrate this service into HTTP, the scoped worker and the interface. External App configuration and real authorization remain pending.

## Unsaved work, session expiry and save conflicts (#27)

Policy: unsaved project edits are kept as a **local draft in the browser** (`web/src/drafts.ts`), keyed by account and project, written about a second after each change and kept for 7 days. Drafts are removed when the revision is saved, when the user discards them, on explicit sign-out and on account closure; they are kept when a session expires so the work can be recovered after signing in again. Raw, not-yet-applied YAML text is preserved as such. Nothing is stored on the server and other accounts on the same browser never see them. The privacy page states this and a test ties its 7 days to the code.

Opening a project with a draft shows **Recover / Discard**, warning when the project moved to a newer revision meanwhile. Saving still sends `expectedRevision`; a recovered draft based on an older revision sends that older base, so it can never silently overwrite newer work. On a `409` the draft is kept and the editor asks for an explicit choice: save my version as a new revision on top of the latest one, download my version as YAML, or discard mine and load the server version. API errors now carry their HTTP status to the UI. Floating notices moved to the bottom-right so they no longer cover the save/export actions.

Verified in a browser against a disposable stack: reload recovery and save cleanup, discard, session expiry keeping the draft, another account on the same browser not seeing it, concurrent revisions with all three conflict choices, an outdated draft forcing a decision, and sign-out cleanup (19/19). The library block editor does not keep drafts yet.

## Multiple AI providers (#30)

Admin chooses one provider in Settings → AI: DeepSeek, OpenAI, Claude (Anthropic), Google Gemini, OpenRouter, Kimi (Moonshot), Z.ai (GLM), Grok (xAI) or MiniMax (`api/src/ai/providers.js`). All but Claude use their OpenAI-compatible chat-completions endpoint with bearer auth (OpenAI and MiniMax with `max_completion_tokens`, DeepSeek keeps `thinking: disabled`); Claude uses the Anthropic Messages API (`x-api-key`, `anthropic-version: 2023-06-01`, separate system prompt) and its usage is normalized to `prompt/completion/total_tokens` for the existing budgets. Endpoints were checked against provider documentation on 5 November 2026. The model ID is free text validated by pattern, because catalogs change; existing DeepSeek configurations keep working unchanged.

An API key belongs to its provider: switching provider never reuses the stored key, so enabling a new provider requires its own key (still AES-256-GCM encrypted with `AI_ENCRYPTION_KEY`). The connection test (16 tokens) only proves the key and endpoint: truncated or empty replies from reasoning models count as reachable. 401/403 map to an invalid key, 402 to balance, 429 to rate limit.

Per the owner, the provider is transparent to users: the board and AI messages say “the AI provider” and analysis responses and account exports omit `provider`/`model` except for Admin. The privacy page lists every selectable provider (a test checks it matches the registry) and states that data goes only to the one the administrator chose. Production `egress` has no host allowlist, so no network change is required. Real-provider calls were not exercised (no keys); requests and responses are covered with mocks and the existing DeepSeek mock suite.


#### GitHub stage 3: scoped destination grants and worker

The shared installation worker and its SDK have been removed. Both Compose variants omit legacy App ID, installation ID and private key inputs; the container policy rejects them. The release runner stops the old API before migrations (including rollback safety) so an older worker cannot continue using credentials already held in memory. Existing destinations and historical jobs are preserved; unbound pending jobs become `blocked/GITHUB_AUTHORIZATION_REQUIRED`. A database trigger prevents legacy clients/retries from rearming unbound jobs.

Only a project's actual owner may issue a fresh destination grant, including when the caller is an Admin of another owner's project. The grant binds owner, encrypted connection generation, installation/repository IDs, canonical target and existing branch. Public repositories require explicit consent; a formerly private repository becoming public stops publication until renewed consent. Saving the target, grant, settings history and queue snapshot is atomic. Legacy raw target metadata grants no publishing access.

The new worker leases the account/connection, project and job in that order, rechecks the current grant and owner, then verifies live GitHub rights using the same user token before every write. Revoked or replaced connections and changed targets block old jobs without rebinding them. Parallel replicas cannot publish a job twice; unknown prior writes are reconciled by immutable path/blob identity. Trashed projects pause until restored. Fixed error codes and bounded backoff replace provider diagnostics. Each queue row reserves at least 1024 logical bytes for outcome/capability metadata before remote writing; settlement remains possible at full capacity. Grants reserve 2048 configuration bytes; 24 tables are counted, including accurate migration and counter recomputation. Readiness checks schema marker 2 and the enabled queue guard.

Validation uses disposable PostgreSQL and mocked GitHub HTTP only: cross-account/Admin denial, legacy rearm rejection, grant/queue rollback, duplicate workers, stale grants/retries, revocation isolation, public-target consent, runtime DB permissions and quota settlement. The connection routes/callback and selection UI are documented in the completed integration below; keep new enrollment disabled until owner configuration. #22 remains open with owner App setup and real authorization verification pending. No production or real provider changes have been made.


## GitHub account authorization (#22)

The complete flow is available in Settings → GitHub account (all roles can read status; `dev`/`Admin` can connect). Beginning or disconnecting requires the current Sugar password and live session. The browser follows GitHub's web authorization with PKCE S256, then consumes `/oauth/github/callback` once: query/fragment are removed immediately, code/state remain in memory only, and completing OAuth requires the exact originating Sugar session. An expired session, denied consent or replay requires starting again; no automatic callback/provider retries occur. Password/MFA/role/activation/closure changes discard local credentials and pending state. Disconnect erases local tokens before best-effort single-token revocation; if GitHub is unavailable, users are told to review their authorized App manually. Already published files are not deleted.

Project settings offer an owner-only catalog of writable installations/repositories and an existing-branch field. The selected target is verified server-side on save and before each revision write. Public destinations require explicit confirmation; replacing a connection or destination never rebinds historical jobs. It authorizes and queues the current revision, retaining older blocked/skipped history. Other Admins may administer project visibility but cannot authorize/retry another owner's GitHub capability. Readers and shared/public pages expose no GitHub configuration controls. The interface and errors are Spanish/English and support the existing themes/mobile layout.

Authenticated endpoints (no-store, origin/session protection):

- `GET /api/me/github`: sanitized status and optional installation link; no ciphertext/token/verifier/refresh state.
- `POST /api/me/github/authorize`, `/complete`, `/disconnect`: bounded 4 KiB bodies; fresh password where applicable, credential and provider budgets.
- `GET /api/me/github/installations`, `/installations/:id/repositories`: bounded own-account catalogs.
- `GET /api/projects/:id/github-target`: owner/Admin metadata, with target identifiers only for the actual owner.
- `PATCH /api/projects/:id/settings`: optional `sync_installation_id`, `sync_repository_id`, `sync_confirm_public` grant protocol, plus existing expected settings version. Raw legacy repository metadata never grants access.

A per-process gate admits four provider operations globally and one per account, retaining the slot until cleanup finishes. Durable SQL leases/refresh intent also protect across replicas. Provider calls use fixed hosts, no redirects and combined ten-second deadlines. Public failures and audit events are closed codes/fields, never provider messages or OAuth secrets. `github.json` in the private account export contains only the requester's GitHub identity and owned destination metadata; all OAuth/credential state is excluded.

Owner setup pending (do not use production for integration tests): create a GitHub App with Contents read/write and selected repository installation access; enable user authorization and configure the exact callback `${PUBLIC_ORIGIN}/oauth/github/callback` (HTTPS except loopback). Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, a fresh independent 32-byte hexadecimal `GITHUB_USER_ENCRYPTION_KEY` and optionally `GITHUB_APP_SLUG` (public slug for the installation link); only then enable `GITHUB_CONNECT_ENABLED=true`. The secret and key support protected `_FILE` inputs when explicitly mounted. Global App ID/installation/private key inputs are ignored and omitted from Compose. App/client-secret changes, encryption-key rotation and migration of old authorizations require a reviewed owner maintenance operation and reauthorization; do not copy tokens between users or projects. No real App, key or provider credentials have been activated by these tests.

Validation: disposable PostgreSQL/HTTP and transport mocks exercise sessions/replay, permissions, independent users, grant rollback, revoked installation/token, public consent, provider bounds, refresh ambiguity, counter/quota settlement and replica races. Browser checks use a synthetic GitHub redirect and mocked remote HTTP, including real callback/API, destination selection/branch/public consent, disconnect/reconnect, translated installation errors, callback replay, readers/public pages and mobile themes. The test-only `github-mock.mjs` is copied only into the disposable check image; production has no fake-provider switch. Real GitHub verification and owner configuration remain pending, so #22 stays open for owner review/configuration.

## Board badges: notes and outdated blocks (#32, #33)

Block headers on the board show small badges (`web/src/nodeBadges.ts`):

- **Notes (#32):** any block whose `properties.notes` is non-empty shows a notes badge, on the editor board and on public/shared views. Its tooltip and accessible name start with the note (whitespace collapsed, up to 140 characters); the full note stays in Properties. Editing the note in the inspector updates the badge immediately.
- **Outdated (#33):** an instance whose `libraryVersion` is lower than its library block's current version shows an “outdated” badge (`v1 → v2`). The editor asks `POST /api/blocks/latest-versions { ids }` (at most 500 unique UUIDs) when a project opens; the API answers only for untrashed blocks the caller can read (own personal blocks, the shared catalog, or everything for Admin), so it never reveals other accounts' libraries. The inspector button, previously labelled “Updated”, now reads “Update to version N” and works even when that block's library page was not loaded. Public and shared views show no version state, because anonymous readers cannot read the library.

Badges meet WCAG AA contrast in both themes (axe clean on the board in light and dark). Unit tests cover the helpers and the endpoint's validation; the HTTP suite checks cross-account isolation, catalog visibility, version bumps and trashed blocks; the browser check covers both badges, live notes, updating from the inspector and the public view.


## KiCad design blocks (#34)

When creating or editing a library block, select a single `.kicad_sch` file up to 1 MB and save the block. The library detail, board badge and block inspector offer the download. Sugar stores the original bytes and writes a same-server `design_block_kicad` URL into the YAML. Replacing or removing the file affects the new block version. Existing project snapshots and earlier block versions keep their original attachment. A schematic that references additional hierarchical sheets still needs those files in KiCad.

`POST /api/blocks` and `PUT /api/blocks/:id` accept optional `designBlock: { name, data }` with standard base64 data. A save with this field replaces the YAML URL with the new attachment. Omit the YAML key to remove it. The file, references and block version commit together. Downloads use the existing library and project access rules. Anonymous and private share views can download files referenced by the current project revision.

Run the usual database migration before starting this version. Schematic bytes count toward total storage, the account export includes schematics referenced by owned blocks and projects, and permanent deletion releases a file once no retained block or project references it.


## Automatic block catalog (#35)

Authenticated GET `/api/blocks/catalog/page?limit=100&cursor=<uuid>` uses the same visibility and 4 MiB source-byte budget as the YAML listing. Its `{items,nextCursor}` response contains names, current versions, category, image, KiCad indicator, and model, function and port search terms. Existing YAML endpoints retain their contracts. The palette fetches the current block detail on add or drop.

Library and palette share an account-scoped catalog that starts loading at sign-in. Sequential pages resolve only their referenced categories, and failed pages can be retried at the same cursor. An additive migration backfills the current previews in bounded batches and keeps earlier versions intact. The preview is written with each new version in the same transaction and counts toward total storage. Older YAML that cannot be parsed remains listed by name.

## Novedades y correo (#50–54)

Ejecutar la migración antes de actualizar la API. Las tablas news_* contienen preferencias, publicaciones, lecturas, historial de cambios, campañas, entregas y huellas de los enlaces de baja. No eliminar estas tablas al volver a una versión anterior. Las cuentas antiguas y las altas administrativas no se suscriben automáticamente. La verificación de registro guarda los tres valores explícitos en la transacción de alta. El cambio de dirección restablece las preferencias y anula enlaces anteriores. Las cuentas inactivas no reciben novedades.

- En Configuración → Notificaciones se eligen las categorías de correo. Las bajas se confirman por POST desde el enlace del mensaje sin iniciar sesión. El fragmento se retira de la barra del navegador. Los mensajes de seguridad y la campana funcionan por separado.
- En Configuración → Administración → Novedades se guarda un borrador, se previsualiza y se publica para usuarios autenticados. Cada entrada admite texto en un idioma, párrafos, un enlace HTTPS y una portada independiente de hasta 1 MB con texto alternativo. No hay traducción automática. La campana recupera las últimas entradas al abrirse. Un enlace /#news=UUID abre el detalle después de iniciar sesión.
- El correo está desactivado por defecto. Antes de habilitarlo, revisar el mecanismo de autorización para casillas premarcadas, la política de privacidad, límites y credenciales SMTP, dominio remitente y PUBLIC_ORIGIN de la instalación. En pruebas usar exclusivamente una instalación desechable y transporte simulado. Las pruebas de conexión SMTP y los mensajes de prueba de campaña son operaciones distintas.
- Solo tras autorización, configurar NEWS_MAIL_ENABLED=true y reiniciar la API con la configuración actualizada. Revisar primero las campañas pendientes, ya que las vencidas se procesarán al arrancar. Usar una sola réplica del trabajador. Cada proceso atiende como máximo una entrega cada diez segundos, aparte del correo transaccional. Una prueba explícita se dirige al propio administrador y usa un enlace de baja de demostración sin efecto.
- Revisar número de destinatarios, idioma y versión. Confirmar el envío inmediato o programado con fecha y hora local, guardada como instante UTC. Solo se admite una campaña por versión. Una nueva revisión de contenido o retirada omite las entregas pendientes. Si cambia la audiencia antes de aprobar, repetir la revisión. Tras aprobar se excluyen cambios de preferencias o dirección. Una entrega ya en curso puede completar su envío.
- Cancelar pendientes desde el historial. En Configuración → Correo → Novedades por correo, un administrador puede pausar el canal sin reiniciar la API. La pausa persiste, bloquea pruebas y aprobaciones y conserva la cola. Los envíos en curso pueden terminar. Al reanudar, confirmar los pendientes, incluidos los programados. Para bloquear el canal desde el servidor, desactivar NEWS_MAIL_ENABLED y recrear la API. Una respuesta SMTP de aceptación no prueba entrega final. Un rechazo temporal explícito permite dos reintentos tras 5 y 10 minutos. Los resultados ambiguos o envíos sin finalizar en cinco minutos pasan a inciertos. Revisar con el proveedor antes de considerar cualquier nuevo envío. No registrar direcciones, tokens ni contenido en los informes de incidentes.
