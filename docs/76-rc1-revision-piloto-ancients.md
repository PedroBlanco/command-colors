# Ancients básico: RC1 para revisión del piloto privado

Estado: **lista para revisión local**, no para abrir acceso externo. La
[PR #187](https://github.com/PedroBlanco/command-colors/pull/187) permanece en
borrador. El código ejecutado corresponde a V86
(`a0a60d543fccad37b326885ab4e947f26e0e191b`); el cierre RC1 solo añade esta guía.
No incluye Napoleonics, espectadores ni publicación de escenarios.

| Qué se comprobó | Evidencia y límite |
| --- | --- |
| Invitación, inicio, órdenes, combate y resultado | Dertosa y Akragas completados de principio a fin en dos sesiones de Chromium en loopback HTTP, con escritorio y tamaño móvil emulado. Las acciones se hicieron desde la interfaz, el servidor aplicó las reglas y ambos lados vieron su resultado. No fueron dos personas independientes ni un teléfono físico. |
| Privacidad e historial | Manos separadas; ambos jugadores pudieron recorrer el historial público y coincidieron sus últimas entradas. Una tercera cuenta autenticada pero no invitada no pudo abrir el tablero. |
| Recuperación y diario | Una partida completa se restauró desde copia SQLite verificada en otro fichero. Los dos navegadores recuperaron conexión sin recargar y conservaron resultado, proyecciones privadas e historial. La regresión comprueba reapertura y replay; no implica deshacer general ni reconstrucción desde una fuente externa. |
| Entrada de piloto | Chromium comprobó HTTPS directo en loopback, cookie segura, invitación, manos separadas y sincronización tras jugar la primera carta. También verificó la revocación en vivo de una sesión y que el otro jugador mantuviera acceso. No fue una partida HTTPS completa ni un ensayo de acceso remoto. |
| Regresión y catálogo | 75 suites, 1.157 pruebas, sin fallos ni omisiones. Los 15 JSON del lote privado coinciden con el archivo autorizado y superan la carga del catálogo; esto no certifica cada escenario contra el libro ni concede permiso de redistribución. |

Reproducción desde una copia limpia de la revisión probada:

- `node scripts/run-test-suite.mjs`
- `node scripts/browser-lab.mjs --candidate --scenarios ESCENARIOS --check`
- `python scripts/e2e/pilot-tls-browser.py ESCENARIOS akragas-v1 --chromium CHROMIUM`
- Para partidas completas y copia/restauración: [comandos y alcance](71-prueba-navegador-escenario-privado.md).
  Usar únicamente una copia local autorizada. No subir escenarios, datos de
  jugadores, certificados ni copias de la base al repositorio.

## Qué debe pasar antes de abrir el piloto

1. Revisar la [matriz de reglas](04-matriz-reglas.md) y el alcance de
   [#21](https://github.com/PedroBlanco/command-colors/issues/21).
   Mantener abiertos #19 (catálogo/autorización), #20 (rectificación),
   #94 (aislamiento) y #97 (contrato de movimiento). El ensayo local no
   resuelve por sí solo sus criterios generales. Distinguir la revisión de
   reglas del ensayo operativo; una partida automatizada no reemplaza
   la prueba de uso por dos personas y en un teléfono físico.
2. Elegir y validar una vía de acceso privado con TLS confiable y admisión
   de cuentas por identidad. No exponer el laboratorio ni ponerlo detrás
   de un proxy público como atajo. Verificar fuera del host que un invitado
   entra, un tercero no puede acceder y una baja de cuenta se mantiene
   incluso después de restaurar una copia.
3. En ensayo aislado, actualizar sobre una copia y probar la vuelta atrás
   con una base restaurada, incluyendo revocaciones, estado e historial.
   [Guía de operación](75-operacion-piloto-ancients.md).
4. Solo con aprobación, decidir la integración en `main` y la apertura
   del piloto en el VPS. Ninguna de las dos se ha hecho en esta RC1.
