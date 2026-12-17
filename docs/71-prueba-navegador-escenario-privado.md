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
