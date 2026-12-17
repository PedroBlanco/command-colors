# Aceptación de escenarios privados en navegador

`python scripts/e2e/candidate-browser.py DIRECTORIO ID [--chromium EJECUTABLE] --opening`

Requiere Node.js con SQLite, Python con Playwright, Chromium y el directorio
privado autorizado del lote básico. No incluye ni descarga escenarios. Abre
el lanzador en loopback con una base y dos cuentas ficticias temporales.

El controlador usa dos perfiles independientes (escritorio y móvil emulado).
Crea la partida, invita al segundo jugador, selecciona el escenario y usa los
controles de cartas, órdenes, tablero y combate. No manda comandos por una API
alternativa: comprueba las respuestas de las peticiones del propio navegador.
Ambas vistas deben recibir cada revisión y las manos proyectadas deben ser
distintas. El servidor aplica las reglas, el reparto y los dados normales.

`--opening` exige al menos dos turnos acabados y un combate resuelto. Se
verificó esta modalidad con un escenario del lote básico sin alterar su
despliegue. El recorrido varía con el barajado; no es una simulación táctica
ni una prueba del equilibrio. Sin `--opening`, el controlador busca terminar
la partida y falla si se queda sin una decisión que sepa tomar. Ese modo aún
no acredita la aceptación completa de #21, ni sustituye un teléfono físico.

## Resultado de la partida larga

V82 alcanzó la victoria de un escenario autorizado en la revisión 373 de
SQLite; ambos navegadores mostraron victoria o derrota según su bando.
Se verificaron manos y sincronización durante la partida. Una combinación
de cuatro órdenes de flancos fue rechazada sin cambiar la revisión; el
controlador redujo su selección y continuó sin cambiar las reglas. Las
decisiones de defensa incluyeron respuesta al combate, evasión y retirada.

El primer intento de comprobar la paginación se detuvo por un carácter de
control en la expresión de la prueba, aunque el navegador mostraba la
entrada correcta. Esta evidencia acredita el final jugable, no todavía
la paginación desde ambos navegadores.

## Trazabilidad de aceptación (#21)

| Requisito | Evidencia actual | Pendiente |
| --- | --- | --- |
| Dos jugadores e invitación; órdenes y combate autoritativos | `candidate-browser.py`, partida larga V82; rechazo de flancos sin escritura | Confirmar alcance de las combinaciones y escenarios aún no recorridos en navegador |
| Manos e historial público separados | Manos comprobadas en V82; `section-history-http-isolation.test.mjs` verifica aislamiento, sesiones y avisos SSE de revisión | Paginación comprobada en ambos navegadores en V83; faltan otras combinaciones de navegador |
| Copia, restauración y recuperación | `defensive-browser.py` y la [prueba V80](70-prueba-recuperacion-navegador.md), partida sintética hasta victoria | Ensayo operativo con despliegue privado, sin exponer el laboratorio |
| Reproducción del diario y rectificación | Reapertura y replay con SQLite en las pruebas; límites de rectificación en [la matriz](04-matriz-reglas.md) | Revisión de alcance y autorización de #20 y #97 |
| Preparación del piloto | [Guía de operación](75-operacion-piloto-ancients.md) | Lanzador apto para el piloto, identidad, permisos y HTTPS, no probado en VPS |

V83 completó un segundo escenario autorizado (220 revisiones, 15 turnos
terminados y 24 resoluciones de combate). En ambos perfiles se comprobó
victoria/derrota, navegación a la página anterior del historial, regreso a
la más reciente y coincidencia de todas las entradas de esa última página.
La ejecución de las dos suites de aislamiento HTTP/SSE y SQLite pasó
85 pruebas, sin fallos ni omisiones. No equivale a certificar un acceso por
Internet ni a cerrar las demás comprobaciones de #21.

## V84 — Restauración de un escenario autorizado finalizado

Añadir `--restore` al comando de partida completa, sin `--opening`.
En 422 revisiones, ambos perfiles llegaron al resultado de la partida. Se
tomó una copia SQLite validada, se detuvo el proceso y se abrió la copia
restaurada en otro fichero. Los dos navegadores recuperaron conexión sin
recargar. Coincidieron las proyecciones privadas de cada participante, el
resultado y las páginas de historial antes y después. Una tercera cuenta,
autenticada pero no invitada, no pudo abrir el tablero ni ver una mano.

La regresión nativa pasó 1.156 pruebas en 75 suites. El ensayo fue local;
no habilita acceso remoto ni verifica un proxy del VPS.
