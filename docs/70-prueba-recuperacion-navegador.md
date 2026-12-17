# V80 — Recuperación de una partida desde una copia verificada

Ejecutar `python scripts/e2e/defensive-browser.py [ruta-a-Chromium]` con Node.js,
Python y Playwright. Solo usa un servidor local, dos perfiles independientes de
Chromium (escritorio y móvil emulado) y datos sintéticos temporales.

1. Los dos navegadores abren la partida y se suscriben a los avisos. El ataque
   deja pendiente Primer golpe; solo el defensor puede jugarlo.
2. El comando de mantenimiento toma una copia SQLite mientras el servidor sigue
   abierto. Se detiene el proceso y los dos navegadores muestran «Reconectando».
3. El comando de mantenimiento verifica y restaura la copia en **otro fichero**.
   El nuevo proceso sirve esa copia en el mismo puerto. Ambos navegadores vuelven
   a conectarse sin recargar la página ni consultar manualmente la partida.
4. El defensor conserva su carta privada, juega Primer golpe y declara la
   tirada. El otro jugador la acepta. Ambos reciben su resultado final sin
   recargar. Esto comprueba que la partida restaurada admite nuevas acciones,
   no solo que se puede abrir el fichero.

No sustituye una partida completa en escenario autorizado (#21), una prueba en
teléfono físico ni una restauración operativa en el VPS. Para el procedimiento
de copias y sus límites, ver [la guía SQLite](16-versionado-copias-sqlite-local.md).
