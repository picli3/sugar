# Acceso con Google, GitHub y X

Validación de la fase 5 (#77) y plan de activación gradual. La configuración de cada proveedor, sus reglas de cuenta y las direcciones de retorno están en [api/README.md](../api/README.md#external-sign-in-protocol-71).

Los tres proveedores están **apagados**. Este documento no autoriza a activarlos, ni a crear aplicaciones, ni a contratar servicios. Cada activación en producción necesita una orden expresa del propietario.

Revisado el 28 de diciembre de 2026.

## Estado por proveedor

| Proveedor | Decisión | Motivo |
| --- | --- | --- |
| Google | Bloqueado | Faltan los requisitos comunes y la prueba con cuentas reales. |
| GitHub | Bloqueado | Faltan los requisitos comunes, la prueba con cuentas reales y confirmar el parámetro `iss`. |
| X | Bloqueado | Lo anterior y, además, la decisión del propietario sobre el coste. |

Cada decisión es independiente. X puede seguir apagado sin retrasar a Google ni a GitHub.

## Evidencias

Ninguna prueba contacta con un proveedor. Los servidores de Google, GitHub y X son dobles locales (`api/test-support/external-providers.js`) y los adaptadores son los reales.

| Comprobación | Google | GitHub | X | Prueba |
| --- | --- | --- | --- | --- |
| Configuración, permisos solicitados y apagado por defecto | Pasa | Pasa | Pasa | `google.test.js`, `github.test.js`, `x.test.js` |
| Alta, regreso, cancelación, revocación y caída, en memoria | Pasa | Pasa | Pasa | `google.flow.test.js`, `github.flow.test.js`, `x.flow.test.js` |
| La caída o retirada de un proveedor no afecta a los otros, en memoria | Pasa | Pasa | Pasa | `providers.flow.test.js` |
| Ciclo completo con dos cuentas en PostgreSQL | Pasa | Pasa | Pasa | `providers.integration.test.js` |
| Independencia entre proveedores y contraseña en PostgreSQL | Pasa | Pasa | Pasa | `providers.integration.test.js` |
| Móvil, tablet, escritorio, español e inglés, con proveedores simulados | No repetida | No repetida | No repetida | `web/test-support/external-access.cjs` |
| Recorrido con cuentas de prueba reales | Pendiente | Pendiente | Pendiente | Manual |

Las cinco pruebas de integración con PostgreSQL desechable pasaron en la revisión de la PR #88. Cubren alta simultánea, acceso, vinculación, MFA, desactivación, recuperación sin el proveedor, cierre y reapertura. También comprueban la separación de proyectos, cuotas y permisos, la independencia de proveedores y las consultas de métricas.

El recorrido de navegador existe desde #72. Tampoco se ha repetido en esta entrega. No cubre la pantalla de Configuración → Métodos de acceso (#73).

### Ejecutar la prueba con PostgreSQL

Solo en una instalación desechable. Necesita la base migrada con la contraseña de administrador que usa CI. La migración y las pruebas se verificaron en una instalación desechable durante la revisión. Los siguientes comandos permiten repetirlas desde la raíz del repositorio con Node.js 22:

```bash
docker run -d --rm --name sugar77-pg -p 127.0.0.1:55432:5432 -e POSTGRES_USER=designer -e POSTGRES_PASSWORD=ci-password -e POSTGRES_DB=sugar_icons postgres:17-alpine
cd api
export DATABASE_URL=postgres://designer:ci-password@127.0.0.1:55432/sugar_icons
until docker exec sugar77-pg pg_isready -h 127.0.0.1 -U designer -d sugar_icons; do sleep 1; done
RUNTIME_DB_PASSWORD=$(printf 'b%.0s' {1..64}) ADMIN_PASSWORD=local-icons-verification-password node src/migrate.js
API_TEST_DATABASE_URL=$DATABASE_URL node --test src/external-identities/*.test.js
docker stop sugar77-pg
```

## Requisitos comunes antes de activar

1. **Credenciales en Compose.** `compose.yaml` y `deploy/compose.yaml` pasan los indicadores `EXTERNAL_*_ENABLED`, pero no los identificadores ni los secretos. Activar un proveedor así detiene el arranque de la API con `SECRET_CONFIG`.
2. **Recuperación por correo.** `ACCOUNT_RECOVERY_ENABLED` está apagado por defecto. Sin recuperación, quien solo usa un proveedor pierde el acceso si ese proveedor se apaga. Debe estar activa, con SMTP probado, antes del primer alta.
3. **Correo para las altas.** GitHub y X siempre necesitan el enlace de verificación de Sugar. Google lo necesita para direcciones que no controla.
4. **Registro.** `REGISTRATION_ENABLED` decide si se crean cuentas nuevas. Con el registro cerrado solo entran las cuentas ya vinculadas, lo que permite un piloto reducido.
5. **Aviso de privacidad.** `web/src/privacyContent.ts` aún no describe el acceso externo. El texto propuesto está más abajo y debe publicarse junto con la activación.
6. **Pruebas pendientes.** El recorrido con cuentas reales de ese proveedor.

## Criterios por proveedor

### Google

Se puede proponer su activación cuando se cumplan los requisitos comunes y además:

- Existan proyectos separados de desarrollo y producción, con el retorno exacto registrado.
- El recorrido real cubra alta con Gmail, alta con otra dirección, regreso, vinculación, cancelación, MFA y revocación.

El modo de prueba de Google **no limita quién entra** en este caso. Según [su documentación](https://support.google.com/cloud/answer/15549945), con solo los permisos básicos (`openid`, correo y perfil) no hace falta estar en la lista de usuarios de prueba. Para limitar un piloto hay que cerrar el registro en Sugar.

### GitHub

Se puede proponer su activación cuando se cumplan los requisitos comunes y además:

- Exista una OAuth App solo para el acceso, distinta de la GitHub App de los repositorios.
- El primer retorno real confirme `iss`. [La documentación](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) no lo menciona. Un valor distinto de `https://github.com/login/oauth` rechazaría todos los accesos.
- El recorrido real confirme que retirar el acceso no desconecta la sincronización, y al revés.

GitHub vuelve a pedir autorización a quien supere diez accesos en una hora.

### X

Se puede proponer su activación cuando se cumplan los requisitos comunes y además:

- El propietario acepte por escrito el coste, el Developer Agreement y quién será titular de la cuenta y la tarjeta.
- Exista un límite de gasto por ciclo y la recarga automática siga apagada.
- El primer acceso real confirme `iss`, la cabecera Basic y el cargo por acceso.

#### Coste según la documentación pública

| Concepto | Lo que publica X |
| --- | --- |
| Modelo | [Pago por uso](https://docs.x.com/x-api/getting-started/pricing) con créditos comprados por adelantado. Sin contrato ni gasto mínimo. No describe un nivel gratuito ni la compra mínima. |
| Lectura de usuario | USD 0.010 por recurso (`User: Read`). |
| `GET /2/users/me` | No aparece en la tabla de precios ni entre las lecturas propias de USD 0.001. |
| Repeticiones | Un mismo recurso se cobra una vez por día UTC. X lo llama «garantía flexible» y admite excepciones. |
| Límite de gasto | Configurable por ciclo. Al alcanzarlo, X bloquea las solicitudes hasta el ciclo siguiente. |
| Recarga automática | Opcional. Requiere una tarjeta guardada. |
| [Créditos promocionales](https://docs.x.com/x-api/getting-started/free-credits.md) | USD 20 tras la primera compra con la primera tarjeta válida, y hasta USD 50 que igualan la primera recarga automática. Caducan a los tres meses. |
| [Límite de uso](https://docs.x.com/x-api/fundamentals/rate-limits) | 75 solicitudes por usuario cada 15 minutos en `/2/users/me`. |

X avisa de que los precios pueden cambiar. Hay que revisarlos el día de la decisión.

Estimación propia para 30 días, suponiendo que `/2/users/me` se cobra como `User: Read`:

| Personas que entran con X cada día | Un cargo diario por persona | Sin agrupar, con tres accesos diarios |
| --- | --- | --- |
| 10 | USD 3 | USD 9 |
| 100 | USD 30 | USD 90 |
| 1000 | USD 300 | USD 900 |

No es un presupuesto. Solo el primer cargo real lo confirma. Conviene tener en cuenta que:

- Sugar hace una lectura por cada retorno completado, también al vincular. Cancelar no genera ninguna.
- **Cerrar el registro no evita el coste.** Sugar necesita leer el identificador para saber si la cuenta existe, así que una persona sin cuenta también genera una lectura.
- Sin créditos o al llegar al límite, el acceso con X falla. Quien solo use X necesitará recuperar la cuenta por correo.

## Métricas

Sin analítica ni datos nuevos. Las consultas se ejecutan con la identidad de mantenimiento y no muestran correos ni identificadores. `providers.integration.test.js` comprueba que funcionan con el esquema actual, así que siguen **sin verificar** hasta que se ejecute esa prueba.

Adopción por proveedor:

```sql
SELECT e.provider, count(*) AS linked, count(*) FILTER (WHERE u.active) AS active,
  count(*) FILTER (WHERE e.linked_at > now() - interval '24 hours') AS linked_last_day
FROM external_identities e JOIN users u ON u.id = e.user_id
GROUP BY e.provider ORDER BY e.provider;
```

Personas que se quedarían sin otro método si se apaga ese proveedor. La última columna cuenta las que tampoco podrían recuperar la cuenta por correo:

```sql
SELECT e.provider, count(*) AS only_method, count(*) FILTER (WHERE u.email_verified_at IS NULL) AS without_recovery
FROM external_identities e JOIN users u ON u.id = e.user_id
WHERE u.active AND u.password_hash IS NULL
  AND NOT EXISTS (SELECT 1 FROM external_identities o WHERE o.user_id = e.user_id AND o.provider <> e.provider)
GROUP BY e.provider ORDER BY e.provider;
```

Resultados de acceso, alta, recuperación y cambios de método por hora:

```sql
SELECT date_trunc('hour', at) AS hour, operation, result, status, count(*) AS total
FROM audit_events
WHERE at > now() - interval '24 hours' AND operation IN ('auth.login', 'auth.registration_request', 'auth.registration_verify',
  'auth.recovery_request', 'auth.password_reset', 'auth.method_link', 'auth.method_unlink')
GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4;
```

**Límite actual:** la auditoría no guarda el proveedor, y `auth.login` reúne la contraseña y el acceso externo. El registro de Nginx del servidor público completa parte del dato sin guardar códigos:

- `GET /auth/external/google`, `/github` o `/x` cuenta los retornos de cada proveedor.
- `POST /api/auth/external/callback` cuenta los resultados de todos juntos. Un 400 incluye cancelaciones, intentos caducados y fallos del proveedor.

Por eso se activa **un proveedor cada vez**: mientras solo hay uno nuevo, sus errores se distinguen. Si el propietario quiere tasas de error por proveedor con varios activos, hay que añadir el proveedor a la auditoría en otro issue, porque cambia su formato y su tabla.

## Activación gradual

El orden propuesto es Google, después GitHub y X solo si se aprueba su coste. Cada paso necesita su propia autorización.

1. **Preparar.** Cumplir los requisitos comunes y los criterios del proveedor. Hacer una copia de seguridad.
2. **Probar en `127.0.0.1:8089`** con la aplicación de desarrollo y cuentas de prueba, en móvil, tablet y escritorio, en español y en inglés. Anotar el resultado en el issue del proveedor.
3. **Piloto en producción.** Activar solo ese indicador con el registro cerrado. Unas pocas cuentas existentes vinculan el proveedor desde Configuración y conservan su contraseña.
4. **Observar siete días.** Revisar las métricas a diario.
5. **Abrir altas** si el registro público está autorizado. Observar otros siete días antes de proponer el siguiente proveedor.

Propuesta de parada, pendiente de que el propietario la acepte: apagar el proveedor si alguien entra en una cuenta ajena o se crea una cuenta duplicada, si más del 20 % de los retornos de una hora falla con al menos diez intentos, o si X supera el gasto previsto.

## Reversión

1. Consultar cuántas personas dependen solo de ese proveedor y comprobar que la recuperación por correo funciona.
2. Poner `EXTERNAL_<PROVEEDOR>_ENABLED=false` y reiniciar la API. El reinicio cancela los intentos pendientes de todos los proveedores. Quien los tenía debe empezar de nuevo.
3. Comprobar que `GET /api/auth/external` ya no lo incluye, que la contraseña funciona y que los demás proveedores siguen.
4. Avisar a las personas afectadas: pueden usar «Olvidé mi contraseña» con su correo de Sugar y crear una contraseña.

No hay que migrar ni borrar nada. Las sesiones abiertas continúan y las identidades quedan guardadas, así que el proveedor vuelve a funcionar al activarlo. Si se sospecha una filtración, revocar también el secreto en el proveedor y cerrar las sesiones afectadas.

## Guía de uso

Lista para publicarse cuando se active algún proveedor.

### Español

- **Entrar.** Pulsa «Continuar con…» en la pantalla de acceso. Si tienes verificación en dos pasos, Sugar te la pedirá igualmente.
- **Crear una cuenta.** Revisa el idioma y las novedades y confirma. Si Sugar te pide un correo, abre el enlace en el mismo navegador antes de diez minutos.
- **Ya tengo cuenta.** Entra primero con tu contraseña y conecta el proveedor en Configuración → Seguridad y sesiones. Sugar nunca une cuentas porque coincida el correo.
- **Retirar un método.** Hazlo en el mismo lugar. Se cerrarán tus demás sesiones. No puedes retirar el último método si no tienes contraseña.
- **Perdí el acceso al proveedor.** Usa la recuperación por correo para crear una contraseña. Conservas la cuenta y los proyectos.
- **Cerrar la cuenta.** Necesitas una contraseña. Si no tienes, añádela primero en Configuración.

### English

- **Sign in.** Choose “Continue with…” on the sign-in screen. If you use two-step verification, Sugar still asks for it.
- **Create an account.** Review the language and news options and confirm. If Sugar asks for an email, open the link in the same browser within ten minutes.
- **I already have an account.** Sign in with your password first and connect the provider in Settings → Security and sessions. Sugar never merges accounts because the email matches.
- **Remove a method.** Use the same place. Your other sessions will be closed. You cannot remove the last method if you have no password.
- **I lost access to the provider.** Use email recovery to create a password. You keep your account and projects.
- **Close the account.** You need a password. If you have none, add one first in Settings.

## Tratamiento de los datos

| Dato | Google | GitHub | X |
| --- | --- | --- | --- |
| Permisos solicitados | `openid email profile` | Ninguno | `users.read tweet.read` |
| Se guarda | Identificador `sub` y fecha | Identificador numérico y fecha | Identificador numérico y fecha |
| Perfil inicial | Nombre y miniatura | Usuario y miniatura | Sin importar |
| Correo del proveedor | Se usa en el alta si Google lo controla | No se usa | No se solicita |
| Token del proveedor | No se guarda | No se guarda | No se guarda |

X exige `tweet.read` para leer el identificador. Sugar no lee ni publica contenido. Desactivar o cerrar una cuenta conserva la identidad para impedir que otra persona la use. La exportación de datos no incluye el identificador.

### Texto propuesto para el aviso de privacidad

Pendiente de revisión legal. Nombrar solo los proveedores activos.

> **ES.** Puedes entrar con una cuenta de [proveedores activos]. El proveedor sabe que usas Sugar y trata esos datos según sus condiciones. Guardamos el identificador de esa cuenta y la fecha de conexión. No guardamos sus tokens ni vemos tu contraseña, y no leemos ni publicamos contenido. Puedes retirar el método en Configuración.

> **EN.** You can sign in with an account from [active providers]. The provider knows that you use Sugar and handles that data under its own terms. We store that account's identifier and the connection date. We do not store its tokens or see your password, and we do not read or publish content. You can remove the method in Settings.
