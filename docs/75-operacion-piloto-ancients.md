# Ancients básico: revisión y operación del piloto privado

Estado: preparación, no autorización de despliegue. El modo candidato actual
solo sirve en loopback con cuentas ficticias. No exponer ese lanzador a Internet
ni desactivar su comprobación de entorno. La revisión local y aceptar invitados
en el VPS son dos decisiones distintas.

## Antes de aceptar la candidata local

- Identificar el SHA, comprobar el catálogo privado con `--candidate --check`
  y conservar el TAP de la regresión. El preflight de los 15 escenarios no
  sustituye cotejar despliegues y reglas con la edición física.
- Ejecutar una partida completa en dos perfiles de navegador. Comprobar el
  resultado en ambos, que la mano sea privada y que el historial público
  pueda consultarse en ambos sentidos. Registrar escritorio y móvil emulado
  por separado de cualquier prueba en teléfono físico.
- Probar reconexión y restauración en otro fichero. Si la partida concreta
  usada para restauración es sintética, mantener esa distinción en el informe.
- Revisar la matriz de [reglas y aceptación](04-matriz-reglas.md), incluido
  el alcance real de la rectificación; no ampliar la autorización de juego
  ni proclamar cobertura completa por haber terminado una partida.

## Puerta de despliegue: aún no habilitada

El piloto necesita una entrada de producción separada, HTTPS, cookies seguras,
altas/revocación de cuentas por operador, invitaciones y límites de recursos.
Ensayar la configuración en un entorno privado con dos cuentas no
administradoras. Comprobar logout y revocación en HTTP/SSE; verificar que el
proxy permite avisos sin publicar rutas de prueba. Registrar errores, latencia,
flujos activos, disco y edad de la última copia; no registrar manos, credenciales
ni tokens. El catálogo, los diarios y las copias deben quedar fuera del
directorio público y con acceso restringido. No usar partidas ajenas como
datos de prueba.

## Actualización y vuelta atrás

1. Anotar versión en ejecución, esquema SQLite y ventana de mantenimiento.
   Verificar espacio libre y probar la actualización sobre una copia aislada.
2. Detener o drenar escrituras. Crear y verificar una copia anterior al
   cambio con la [herramienta de mantenimiento](16-versionado-copias-sqlite-local.md);
   no copiar directamente una base activa en WAL. Guardar la copia y su
   manifiesto juntos, en almacenamiento restringido, cifrado y con retención.
3. Verificar inicio y acceso privado. Hacer una jugada, observar una revisión
   nueva en la segunda sesión y cerciorarse de que la aplicación conserva el
   estado tras volver a entrar.
4. Si el arranque, permisos, revisiones o recuperación fallan, detener
   escrituras. Preservar la base posterior para diagnóstico. Restaurar la
   copia previa en un **fichero nuevo**, revertir a la versión que la produjo
   y comprobar identidad, revisión e historial antes de reabrir el acceso.
   No reutilizar la base migrada con un binario antiguo sin compatibilidad
   demostrada, ni perder jugadas posteriores al respaldo sin evaluarlas.

La copia verificada y la restauración local ya tienen un ensayo reproducible
en [Chromium](70-prueba-recuperacion-navegador.md). Este documento no prueba
todavía el proxy, cuentas reales, monitorización ni rollback en el VPS.

### Alcance de las incidencias antes de abrir acceso

| Incidencia | Garantía de la candidata local | Lo que no debe darse por cerrado |
| --- | --- | --- |
| #20, rectificación | El último movimiento ordinario reversible puede corregirse en su ventana. Tras cerrar el movimiento, pedir rectificación bloquea la partida hasta el acuerdo del rival o la retirada del solicitante. El diario conserva un evento compensatorio. | No hay un deshacer general ni se revierte azar, conocimiento revelado o una acción posterior. |
| #94, aislamiento | El gateway genérico no devuelve estado experimental. En loopback, las vistas privadas e historial se leen con sesión y pertenencia vigentes; las notificaciones transmiten revisiones, no manos. | El modo no está autorizado con cookies de producción; hace falta una entrada diferenciada y ensayada antes de invitados remotos. |
| #97, autoridad de movimiento | Las partidas ensayadas pasan confirmaciones de movimiento por el diario SQLite experimental, con actor derivado de sesión e inspección de la revisión. | Los preflights privados siguen sin conferir autoridad. La evidencia del laboratorio no cierra un contrato de movimiento publicado para el piloto. |

La propuesta para admisión remota es una entrada explícita y cerrada por defecto,
con su propio conjunto mínimo de rutas, sin cuentas de demostración ni atajos.
Debe verificarse en un entorno privado antes de cambiar la puerta actual.
No basta con cambiar el host o poner un proxy delante del modo de laboratorio.

## V85 — Ensayo de preparación con HTTPS local

`scripts/ancients-pilot-local.mjs` abre únicamente `127.0.0.1` con TLS
directo. Requiere un SQLite ya inicializado, cuentas aprovisionadas por el
operador, certificado y clave, y el lote privado validado de 15 escenarios.
No crea cuentas de demostración ni usa cookies de laboratorio. No se ofrece
ningún escenario de demostración; en el modo HTTPS se deniegan el mazo y los
comandos genéricos, y no se permiten partidas cargadas de escenarios ajenos al
catálogo oficial autorizado. Los comandos de juego siguen usando el diario y
sus controles de sesión, pertenencia y revisión.

Ensayo reproducible: `python scripts/e2e/pilot-tls-browser.py ESCENARIOS ID
[--chromium EJECUTABLE]`. Requiere Python con Playwright, Chromium y OpenSSL;
crea certificados y cuentas ficticias efímeros y limita la confianza del
navegador de prueba a la clave recién generada. No subir certificados, bases
ni escenarios. La compatibilidad con un proxy, red privada y controles de
entrada reales se debe verificar antes de abrir acceso externo. El límite
global de flujos local no sustituye los límites y la supervisión operativa.

### V86 — Límites y revocación en el ensayo TLS

El listener local comparte un presupuesto inicial de 12 intentos de inicio de sesión,
repuesto a razón de una entrada cada cinco segundos, y tramita como máximo
dos a la vez. Al superar el límite devuelve 429. No se asigna un contador
a un nombre enviado por el cliente: no se almacenan credenciales ni se
usa cabecera de proxy para calcular el presupuesto. Hay límites de tiempo
para recibir cabeceras y petición. Son límites para el ensayo local, no una
política de rate limiting para Internet ni protección ante saturación del
proxy.

La revocación por el operador usa `sqlite-maintenance.mjs account-revoke`:
invalida las sesiones abiertas de esa cuenta, no desactiva la cuenta. Para
retirar acceso de forma duradera, cortar también el acceso por red y
gestionar la cuenta conforme a la política de admisión del piloto. Las
copias anteriores pueden contener sesiones válidas en el momento de la
copia: volver a aplicar revocaciones antes de reabrir el piloto restaurado.
