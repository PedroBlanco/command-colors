# I2 — Sesiones de navegador para laboratorio local (CCW-007 y CCW-009)

**Incremento de pruebas, no aplicación de producción.** La pasarela puede funcionar en dos modalidades: la interfaz antigua de pruebas HTTP con `Authorization: Bearer` (sin cambios), y una nueva modalidad **solo de navegador** con cookies HttpOnly y comprobaciones de origen. No se ha fusionado la PR del tablero SVG ni se ha implementado el reglamento de *Ancients*.

## Primera prueba autónoma en Windows 11

Requiere Node.js 22.16.0 o posterior compatible con el módulo experimental `node:sqlite`. Desde PowerShell, situarse en la rama de laboratorio que contiene esta documentación:

```powershell
node --test packages/local-api/browser-session.test.mjs packages/local-api/browser-gateway.test.mjs
node scripts/browser-lab.mjs
```

La **primera ejecución**, si no existe `.local-data/browser-lab.sqlite`, crea **solamente dos cuentas ficticias** (`alice` y `bob`) con contraseñas aleatorias que aparecen una sola vez en PowerShell. Deben guardarse para futuras pruebas. No se crean cuentas desde la web, no se usan datos personales ni credenciales reales, y la base se guarda exclusivamente en `.local-data/`, ignorada por Git.

Abrir `http://127.0.0.1:8788` en dos **perfiles de navegador diferentes**, por ejemplo una ventana normal y otra privada. Dos pestañas de un mismo perfil **comparten la misma cookie** y por tanto no representan dos jugadores diferentes.

1. Iniciar sesión con `alice` en el primer perfil y `bob` en el segundo.
2. `alice` crea una partida y copia el identificador; invita al identificador `bob` y comparte el token de invitación de prueba.
3. `bob` pega el token, acepta y consulta la partida. `alice` puede actualizarla con su identificador.
4. Comparar las manos privadas y los números de cartas. El botón de turno es **ficticio** y no aplica reglas de juego.
5. Cerrar sesión y comprobar que el acceso privado queda denegado. Detener el proceso con `Ctrl+C`.

## Gestión de cuentas y recuperación sin perder partidas (rama de integración V68)

El operador local puede gestionar las cuentas de una base CCWB inicializada (esquema v1) sin borrar ni restaurar la base, incluso mientras el servidor loopback está funcionando. En PowerShell nativo:

```powershell
node scripts/sqlite-maintenance.mjs account-list .local-data/browser-lab.sqlite
node scripts/sqlite-maintenance.mjs account-create .local-data/browser-lab.sqlite carol
node scripts/sqlite-maintenance.mjs account-reset .local-data/browser-lab.sqlite bob
node scripts/sqlite-maintenance.mjs account-revoke .local-data/browser-lab.sqlite carol
```

- `account-list`: muestra únicamente los identificadores de inicio de sesión.
- `account-create`: crea una cuenta nueva con contraseña aleatoria; no reemplaza cuentas existentes.
- `account-reset`: genera una contraseña nueva e invalida todas las sesiones anteriores de esa cuenta, en la misma transacción; conserva su ID, invitaciones, pertenencia a partidas, mano y diario. Es la alternativa a borrar la base por pérdida de contraseña.
- `account-revoke`: cierra las sesiones existentes de esa cuenta sin cambiar su contraseña; quien conozca la contraseña puede volver a iniciar sesión.

Las contraseñas nuevas de alta y recuperación se muestran **una sola vez** en la salida JSON, nunca se pasan como argumento ni se escriben en un archivo. Guardarlas de forma privada; no capturar esta salida en registros compartidos ni compartir el archivo SQLite. El operador necesita acceso autorizado al archivo local. La herramienta rechaza archivos ausentes, vacíos, no regulares y esquemas no reconocidos; no inicializa otras bases. No se publica ninguna ruta HTTP de administración. La autenticación vuelve a comparar las credenciales bajo el bloqueo de escritor después de calcular su hash, para impedir que un inicio de sesión concurrente con una recuperación cree una sesión a partir de la contraseña anterior.

Las cuentas siguen siendo de prueba. No sustituye un mecanismo de recuperación autoservicio, autorización administrativa para un servicio público, HTTPS o endurecimiento contra intentos de acceso.

## Protección implementada en este experimento

- En modalidad web, las credenciales se almacenan exclusivamente en una cookie `HttpOnly`, `SameSite=Strict`, `Path=/`, con caducidad acotada en base de datos. El token no aparece en el JSON de la respuesta ni se almacena en `localStorage`.
- El inicio de sesión, cierre de sesión y todos los cambios requieren cabecera `Origin` exactamente igual al origen autorizado y `X-CCW-Request: 1`. Se rechaza `Sec-Fetch-Site: cross-site`; no se habilita CORS para terceros.
- En **HTTPS** el nombre es `__Host-ccw_session` y la cookie lleva `Secure`. En **HTTP para laboratorio**, el nombre cambia a `ccw_lab_session` y **no lleva Secure**. Esta excepción requiere la opción explícita `insecureLoopback:true`, origen `http://127.0.0.1:PUERTO` y peticiones desde loopback; **nunca debe utilizarse en una red pública**.
- Una petición en modo navegador no acepta `Authorization: Bearer`; la identidad procede de la sesión del servidor. La API continúa derivando el actor A/B de los participantes registrados y no del JSON del cliente.
- Las respuestas API llevan `Cache-Control: no-store`. La página tiene CSP y se sirven solamente los archivos de interfaz previstos.
- Aprovisionamiento administrativo por consola en el primer arranque y mantenimiento local V68; no existe endpoint público para dar de alta cuentas.

## Pruebas automáticas

```powershell
node --test packages/local-api/browser-session.test.mjs packages/local-api/browser-gateway.test.mjs
.\scripts\test-local.ps1
```

La nueva batería de 13 pruebas comprueba cookies, rechazo de origen y CSRF, protección contra suplantación, aislamiento de manos, acceso de terceros y cierre de sesión; las pruebas HTTP usan servicios sintéticos simulados para controlar las respuestas y se ejecutan solo en `127.0.0.1`.

**Pendiente:** repetir la prueba completa sobre navegador físico y con SQLite real en esta rama; efectuar análisis de amenazas, auditoría de dependencias, protección contra intentos de acceso, cookies HTTPS reales, expiración/rotación, registro y recuperación autoservicio de cuentas para producción, uso de PostgreSQL si procede, pruebas de accesibilidad y control de errores de la interfaz.

## Límites

Este lanzamiento HTTP local usa **cookies sin Secure**, por lo que es inseguro si se expone fuera de este equipo. No utilizar contraseñas personales ni jugadores reales. El sistema no es todavía un servicio web multijugador de producción y sigue sin lógica de escenarios, cartas oficiales, movimientos ni combates. La interfaz SVG de la PR #27 se validará de manera independiente cuando el propietario pueda probarla.
