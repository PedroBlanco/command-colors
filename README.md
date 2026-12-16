# Command & Colors Web

Aplicación web no comercial de juegos por turnos para **dos jugadores humanos**. Primero *Command & Colors: Ancients* básico; después *Napoleonics* básico y ampliaciones.

**Estado:** desarrollo experimental. `main` conserva la base integrada; la rama de integración de la [PR #187](https://github.com/PedroBlanco/command-colors/pull/187) reúne el candidato V57 (código funcional V56), pendiente de regresión integral, validación de escenarios y seguridad. **No es un servicio preparado para Internet.**

En la rama candidata se ha retirado el laboratorio aislado de combate CCRL, sustituido como ruta de juego por el diario CCWB. La batería actual consta de 75 suites. Los apartados históricos que siguen describen incrementos anteriores, no el inventario actual. Véase [matriz de cobertura y retirada de CCRL](docs/04-matriz-reglas.md).

## Candidato de integración V57 (no certificado)

La rama `integration/ancients-ranged-v10` reúne V45–V56: modalidades de dados acordadas y comprobaciones físicas auxiliares, historial público verificable, correcciones de resolución, condiciones de escenarios y consolidación de previsualizaciones privadas. El protocolo de reglas persistido sigue siendo V50; V57 identifica el candidato de desarrollo, no un nuevo esquema. Los 15 documentos de escenarios básicos se prepararon fuera del repositorio y deben importarse localmente; no están instalados por defecto. No confundir la inicialización de escenarios con una partida reglamentaria completa.

La regresión futura se ejecuta en PowerShell nativo con Node.js 22.16 o superior, sobre el SHA exacto de la PR #187:

```powershell
git fetch origin
git switch --detach origin/integration/ancients-ranged-v10
git rev-parse HEAD
node scripts/check-test-inventory.mjs
.\scripts\test-local.ps1 -Log .local-test-reports/v57.tap
```

La ruta del informe debe ser nueva. No se requiere ejecutar estas pruebas por parte del propietario en esta etapa. Se mantienen pendientes la regresión de las 75 suites, seguridad/privacidad SQLite–HTTP–SSE, revisión reglamentaria, importación real del lote y aceptación PC/móvil. No desplegar ni fusionar a `main` hasta cumplir los criterios.

## Primera prueba local en Windows 11 (rama `main`)

El backend de laboratorio (cuentas ficticias, invitaciones, SQLite, copias y SSE) y la máquina de fases **sintética** ya están integrados en `main`. No existe todavía una partida reglamentaria jugable de *Ancients* ni un servicio seguro para Internet.

Con Git, PowerShell y Node.js **22.16.0 o posterior compatible con `node:sqlite`**, desde una copia del repositorio:

```powershell
git fetch origin
git switch main
git pull --ff-only
node scripts/check-browser-lab.mjs
.\scripts\test-local.ps1
node scripts/browser-lab.mjs
```

El servidor escucha **solo en `http://127.0.0.1:8788/`**. La primera vez crea dos usuarios ficticios (`alice` y `bob`) y muestra contraseñas aleatorias **una sola vez**. Usar dos perfiles de navegador distintos y nunca copiar credenciales o bases SQLite a GitHub. No usar WSL ni es necesario instalar un VPS o ejecutar Actions.

El tablero SVG de la [PR #27](https://github.com/PedroBlanco/command-colors/pull/27) continúa **separado, pendiente de validación visual**. La [guía de primera validación](docs/18-guia-primera-validacion.md) explica cómo probarlo sin mezclar ramas. La batería local contempla ahora **18 suites**; en incrementos anteriores pasaron 99 pruebas de I2 y 15 del módulo sintético de fases por separado. **La batería conjunta de 18 suites y la interfaz visual deben verificarse en Windows.**

## Decisiones confirmadas

- Navegadores de escritorio y móviles, partidas síncronas y asíncronas.
- Servidor autoritativo con estado persistente, validación estricta y turnos recuperables.
- Cada jugador ve únicamente su mano, información pública y el número de cartas del contrario.
- Tiradas digitales calculadas por el servidor o dados físicos cuyos resultados introducen los jugadores.
- Deshacer acciones no aleatorias sin información revelada; rectificaciones irreversibles por acuerdo.
- Usuarios registrados e invitaciones privadas; instalación en servidor propio o VPS.
- Uso no comercial, con acceso restringido; el propietario posee cajas físicas de ambos juegos.

## Documentación

- [Estado integrado y procedimiento de prueba en `main`](docs/22-estado-integracion-main.md)
- [Requisitos](docs/01-requisitos.md)
- [Modelo de dominio y estados](docs/02-dominio-y-estados.md)
- [Arquitectura y decisiones](docs/03-arquitectura.md)
- [Matriz de reglas Ancients](docs/04-matriz-reglas.md)
- [Plan iterativo](docs/05-plan-iterativo.md)
- [Pruebas](docs/06-pruebas.md)
- [Fuentes y derechos](docs/07-fuentes-y-derechos.md)
- [Decisiones pendientes](docs/08-decisiones-pendientes.md)
- [Backlog de tareas](backlog.csv)
- [Maqueta HTML de tablero](prototipo/tablero.html) — abrir localmente en el navegador; interactiva, **sin reglas ni servidor**

Diagramas PlantUML en diagrams/ y escenario de ejemplo **sintético** en scenarios/.

## Límites

No incluir imágenes, cartas, mapas, PDF o transcripciones de materiales originales sin permiso aplicable. El uso no comercial y la posesión de juegos físicos no conceden por sí solos una licencia de redistribución. Proyecto independiente, no afiliado a GMT Games.

La rama principal se modifica tras revisión mediante PR. Las pruebas deben poder ejecutarse localmente; no introducir dependencias de GitHub Actions hasta justificarlas.

## Laboratorio de integración I2

La [PR #31](https://github.com/PedroBlanco/command-colors/pull/31), ya fusionada en `main`, consolidó los contratos experimentales de persistencia (#28), identidad e invitaciones (#29) y API (#30), junto con las pruebas de integración HTTP. Las PR individuales #28–#30 se cerraron sin volver a fusionarlas para evitar duplicaciones.

Ejecutar desde PowerShell, con Node.js 22 o posterior (sin WSL ni Actions):

```powershell
.\scripts\test-local.ps1
```

La [guía de integración](docs/14-prueba-integrada-local.md) explica el alcance y las limitaciones. La persistencia SQLite y las sesiones web de laboratorio ya están en `main`. Faltan una solución de producción, una revisión de seguridad y el motor reglamentario. **No utilizar este laboratorio con jugadores ni en redes externas.**

## Persistencia de laboratorio con SQLite (I2)

Se ha añadido una prueba de persistencia **en archivo SQLite real**, usando `node:sqlite` (experimental en Node.js 22.16.0). Conserva usuarios ficticios, sesiones, invitaciones, estado privado, eventos e idempotencia tras cerrar/reabrir la base de datos. Incluye pruebas con un proceso nuevo, concurrencia entre conexiones, rollback y tres flujos HTTP contra la base de datos.

```powershell
node --test packages/sqlite-store/sqlite.test.mjs packages/local-api/sqlite-compose.test.mjs
```

También se ejecutan desde `.\scripts\test-local.ps1`. Consulta [guía SQLite local](docs/15-sqlite-desarrollo-local.md). **No es un despliegue ni sustituye PostgreSQL como opción prevista.** No usar con partidas o datos reales; faltan HTTPS, cookies seguras, CSRF, límites de intentos, backups y migraciones.


## Copia y restauración SQLite (solo laboratorio)

La [guía de versión de esquema y copias](docs/16-versionado-copias-sqlite-local.md) introduce una marca de esquema v1, una copia coherente de SQLite en WAL y restauración verificada mediante integridad + SHA-256. La copia se publica en formato autónomo (sin archivos `-wal/-shm`). Para probarlo en Windows 11 con Node.js >=22.16.0:

```powershell
node --test packages/sqlite-store/lifecycle.test.mjs
node scripts/sqlite-maintenance.mjs backup .\datos\prueba.sqlite .\copias\prueba-copia.sqlite
node scripts/sqlite-maintenance.mjs verify .\copias\prueba-copia.sqlite
node scripts/sqlite-maintenance.mjs restore .\copias\prueba-copia.sqlite .\datos\prueba-restaurada.sqlite
```

**No utilizar con datos reales**, no exponer el laboratorio en la red ni considerar estas copias como respaldo de producción. La herramienta exige destinos inexistentes; la restauración requiere parada de la aplicación.

## Sesiones de navegador (nuevo laboratorio I2)

La versión integrada en `main` incorpora un modo **solo local** de acceso a partidas sintéticas por navegador con cookie `HttpOnly`, `SameSite=Strict` y comprobación de origen para las operaciones de escritura. En HTTP se activa expresamente un modo inseguro que solo admite `127.0.0.1`; **nunca se debe exponer a una red**.

Con Node.js 22.16.0 o posterior compatible con `node:sqlite`, ejecutar desde PowerShell en `main`:

```powershell
node --test packages/local-api/browser-session.test.mjs packages/local-api/browser-gateway.test.mjs
node scripts/browser-lab.mjs
```

El primer arranque crea cuentas de prueba `alice` y `bob` con contraseñas aleatorias (mostradas una sola vez). Abrir `http://127.0.0.1:8788` en **dos perfiles de navegador diferentes** (normal/privado); las pestañas del mismo perfil comparten sesión. Consultar la [guía de uso y seguridad](docs/17-sesiones-navegador-laboratorio.md).

En la rama de integración V68, el operador local puede recuperar las credenciales perdidas sin eliminar la base ni las partidas:

```powershell
node scripts/sqlite-maintenance.mjs account-list .local-data/browser-lab.sqlite
node scripts/sqlite-maintenance.mjs account-create .local-data/browser-lab.sqlite carol
node scripts/sqlite-maintenance.mjs account-reset .local-data/browser-lab.sqlite bob
node scripts/sqlite-maintenance.mjs account-revoke .local-data/browser-lab.sqlite carol
```

Las contraseñas nuevas se generan y muestran una sola vez; la recuperación revoca todas las sesiones de la cuenta sin cambiar sus partidas. Son operaciones locales de confianza, no rutas web. Véase la [guía de recuperación](docs/17-sesiones-navegador-laboratorio.md#gestión-de-cuentas-y-recuperación-sin-perder-partidas-rama-de-integración-v68).

Esta interfaz mínima **no sustituye** a la del tablero SVG de la PR #27, pendiente de validación. No incorpora reglas de movimiento ni datos oficiales.

## Ancients: puente de navegador experimental (PR apilada, no disponible en main)

La rama de integración introduce una **opción expresamente desactivada por defecto** para conectar el historial de cartas y movimientos reglados parciales de *Ancients* a dos jugadores autenticados en el laboratorio local. Solo escucha en `127.0.0.1` en modo de navegador inseguro de desarrollo.

Desde V69 se puede activar en un solo comando en **PowerShell nativo de Windows**, sin definir variables de entorno:

```powershell
node scripts/browser-lab.mjs --ancients
```

Para el candidato local que exige el lote básico privado:

```powershell
node scripts/browser-lab.mjs --candidate --scenarios .local-data/scenarios --check
node scripts/browser-lab.mjs --candidate --scenarios .local-data/scenarios
```

`--check` comprueba las opciones, el catálogo y el esquema de una base existente sin arrancar el servicio ni crear o aprovisionar datos; no comprueba disponibilidad del puerto ni certifica reglas o escenarios. El diagnóstico de puerto sigue disponible con `scripts/check-browser-lab.mjs`. Las opciones `--db FILE` y `--port PORT` permiten elegir la base y el puerto; `--help` muestra las opciones. Se mantiene la configuración anterior por entorno y argumento posicional. El modo estricto del entorno no puede desactivarse mediante las opciones. El lanzamiento sigue siendo exclusivamente local y experimental.

Una vez que las cuentas de prueba han aceptado la invitación y la sala figura como `READY`, el propietario puede abrir **Ancients — laboratorio reglado de movimientos** y seleccionar un escenario original del catálogo del servidor. Se pueden jugar cartas de mando, asignar órdenes, mover unidades y líderes, resolver combates y reacciones y alcanzar las condiciones ordinarias de victoria. La implementación sigue siendo experimental, no una certificación reglamentaria. La interfaz muestra la propia mano, el terreno y el estado público; también actualiza la vista mediante avisos SSE privados de **solo revisiones** y conserva una consulta de recuperación aproximadamente cada 12 segundos mientras la pestaña esté visible. La selección de ruta del cliente es orientativa: la autoridad permanece en SQLite.

Los tres escenarios originales incorporados al catálogo por defecto son:

- **Demostración original** (`demo-v1`): seis unidades, dos líderes y el mazo experimental de 38 cartas. Se conserva sin cambios para partidas y pruebas anteriores.
- **Encuentro en campo abierto** (`open-field-v1`): doce unidades, dos líderes, manos de 4 y 5 cartas, turno inicial B, objetivo de 5 medallas y composición de 60 cartas según el reglamento base de 2009. No es Akragas ni una reproducción de un escenario publicado.
- **La encrucijada** (`crossroads-v1`): mismo despliegue y mazo, colina central y dos campamentos fortificados. Ocupar la colina suma una medalla temporal; conquistar el campamento contrario suma dos medallas permanentes, sin retirar el terreno. Los círculos discontinuos marcan objetivos no conquistados.

El archivo [`packages/ancients-rules/scenario-catalog.mjs`](packages/ancients-rules/scenario-catalog.mjs) contiene el despliegue, tipos de tropa, terreno, sectores, reparto, primer turno y objetivos, separados del motor. El identificador de escenario debe versionarse al cambiar su despliegue. La configuración inicial completa se guarda con la partida; el replay no consulta el catálogo. Las columnas compartidas 4 y 8 (base cero) de los escenarios originales antiguos son una convención del laboratorio; en la topología oficial las divisorias solo atraviesan los hexágonos de las filas largas. No se distribuyen mapas, textos ni ilustraciones oficiales.

Los objetivos territoriales son opcionales: `OCCUPY`, `CAPTURE`, `START_TURN_CAPTURE`, `MAJORITY_OCCUPY` y `START_TURN_MAJORITY_CAPTURE`. Solo cuentan unidades, no líderes solos. Las medallas se suman a las bajas y salidas puntuables y se comprueba la victoria en cada comando aceptado. Las condiciones y conquistas se conservan en el diario; no se admiten reglas arbitrarias del cliente. El formato externo admite Banda Sagrada, crecimiento de mano por turnos, bajas o puntuación total, victoria por pérdida de un líder designado, salida ordenada de unidades y la reserva específica de Trebbia (véase la guía de importación). No se implementa todavía la retirada de terreno al conquistar ni todas las variantes imaginables. Los modos nuevos de mayoría y puntuación total son opcionales, no requisitos acreditados de los quince escenarios básicos.

**Importación local de escenarios:** consultar [formato, límites y procedimiento](docs/62-importacion-escenarios.md). La opción `--scenarios DIR` (o la variable `CCW_ANCIENTS_SCENARIO_DIR`) permite cargar un directorio de JSON de confianza al iniciar el laboratorio. El ejemplo `scenarios/examples/ford-example-v1.json` es original y no se carga automáticamente. El formato distingue procedencia oficial, comunitaria y original; no permite reglas ejecutables. Se admite también `OFFICIAL_ODD_R_113`, con 113 hexágonos y sectores oficiales, mediante el mismo contrato. Los escenarios antiguos conservan su topología. No se distribuye el despliegue oficial en el repositorio; se puede importar desde una copia local. La validación integral sigue pendiente.

El propietario recibe el catálogo en la vista ordinaria de la sala lista. El único dato de selección aceptado al inicializar es `{"scenarioId":"open-field-v1"}`; el cuerpo vacío conserva la demo anterior. No se aceptan tablero, terreno, mazo ni reglas del navegador.

El transporte de este modo usa exclusivamente las rutas separadas `GET /api/matches/:uuid/ancients-lab`, `POST /api/matches/:uuid/ancients-lab/initialize` y `POST /api/matches/:uuid/ancients-lab/commands`. Estas rutas, junto con `GET /api/matches/:uuid/ancients-lab/updates` para SSE de contadores de revisión, exigen cookie, sesión vigente, membresía, control de origen para escrituras, escenario generado por el servidor y opt-in local. Las rutas genéricas de partida, comandos, eventos y SSE **siguen rechazando** las partidas privadas del laboratorio con `SECTION_LAB_INTERNAL_ONLY`. No se habilita ningún servicio en red, API pública o despliegue.

**Límites:** implementación experimental local. El diario permite movimientos, combate cercano y a distancia, pérdidas, moral, retirada, evasión, reacciones, cartas especiales, victoria por medallas y objetivos territoriales. No se garantiza aún la cobertura de todas las reglas ni la corrección de sus combinaciones; no se han certificado los escenarios oficiales. No incorporar partidas ni credenciales reales. Las pruebas nativas Node/SQLite/HTTP pasan en Linux; la aceptación de navegador real y Windows sigue pendiente. La PR permanece en borrador.

## Primera validación guiada (laboratorio I2)

La rama `main` contiene la [guía de aceptación](docs/18-guia-primera-validacion.md), un diagnóstico **de solo lectura** y una nueva prueba HTTP de dos usuarios contra SQLite real.

En Windows 11, con Node.js 22.16.0 o posterior compatible:

```powershell
node scripts/check-browser-lab.mjs
.\scripts\test-local.ps1
node scripts/browser-lab.mjs
```

El diagnóstico no modifica la base ni crea cuentas. El servidor experimental solo escucha en `127.0.0.1:8788`. La [PR #27 del tablero](https://github.com/PedroBlanco/command-colors/pull/27) se comprueba **por separado**. La aplicación todavía no implementa las reglas de Ancients, ni está preparada para Internet.

## Regresión integral del laboratorio I2

La [revisión de regresión completa](docs/19-informe-regresion-integral-i2.md) ejecutó **93 pruebas automatizadas con 0 fallos**, usando Node.js 22.16.0 y la lista de 15 suites disponible en aquel momento; el script actual incluye 18 suites tras incorporar SSE y fases sintéticas. Incluye una corrección en el verificador de SQLite que impide registrar bases sin sus restricciones. Se compararon 32 archivos de código y pruebas mediante hashes Git contra los publicados en la rama.

**Importante:** el script PowerShell todavía debe ejecutarse en Windows, y la aceptación visual en navegador sigue pendiente; el entorno de prueba bloqueó la navegación con Chromium. Las PR #31–#37 se fusionaron posteriormente en `main`; el informe enlazado documenta el estado de las pruebas en su fecha.

## Sincronización automática por revisiones (CCW-010)

La nueva página de laboratorio se mantiene actualizada con **SSE** sin exponer cartas privadas. El servidor publica solo las revisiones de sala y partida; el cliente obtiene los datos autorizados mediante HTTP, con reconexión y deduplicación.

Con la incorporación de SSE se superaron **99 pruebas de 17 suites** en Node.js 22.16.0; la suite sintética de fases superó otras 15 pruebas por separado. El script actual reúne 18 suites, todavía pendientes de ejecución conjunta en Windows. Instrucciones técnicas en [sincronización SSE privada](docs/20-sse-revisiones-privadas.md).

```powershell
node --test packages/local-api/revision-stream.test.mjs packages/local-api/browser-ui.test.mjs
.\scripts\test-local.ps1
```

Este canal SSE usa sondeo de laboratorio, limitado a `127.0.0.1` y 16 conexiones. No hay sincronización interproceso ni servidor seguro de producción. La página de laboratorio sigue siendo **distinta** del tablero SVG de la PR #27; la validación visual en navegador permanece pendiente.

## Iteración 3 — Contrato sintético de fases del turno

El paquete `packages/turn-phase/` contiene un **prototipo puro y sin reglas oficiales** que permite comprobar la secuencia de fases, la autorización del actor y las decisiones pendientes del defensor sin avanzar el turno del atacante. Incluye 15 pruebas locales:

```powershell
node --test packages/turn-phase/phase.test.mjs
```

Consultar [el contrato y sus limitaciones](docs/21-maquina-fases-sintetica.md). **No implementa cartas, movimientos ni combates reales, y no debe confundirse con una versión jugable de Ancients.** El módulo ya está en `main`, pero continúa sin conectarse al estado reglamentario o al tablero SVG pendiente de revisión.

## Iteración 3 — Mazo de mando y manos ocultas (CCW-012)

El módulo `packages/command-deck/` introduce un **mazo de ejemplares opacos** y una interfaz de estado privado por jugador. Reparte manos con tamaños configurables, mezcla mediante `crypto.randomInt`, valida que no se pierdan ni dupliquen cartas, y procesa juego, descarte y robo en coordinación con las **fases sintéticas** de la iteración 3. El servidor conservará el estado completo; cada jugador recibirá exclusivamente su mano y el recuento público de cartas del contrario.

```powershell
node --test packages/command-deck/deck.test.mjs
.\scripts\test-local.ps1
```

**21/21 pruebas del módulo superadas localmente** con el reducer real de fases de `main`. El script y el diagnóstico contemplan ahora **19 suites**; no se ha ejecutado todavía su conjunto completo sobre Windows. Véanse el [contrato del mazo opaco](docs/23-mazo-mando-opaco-i3.md) y la [matriz de reglas](docs/04-matriz-reglas.md).

**Limitaciones:** no incluye cartas oficiales, efectos, reglas de agotamiento, movimientos, combates ni persistencia de estas manos en la base de datos. No es una partida jugable y no debe exponerse por Internet.

## Iteración 3 — Persistencia del mazo y API de laboratorio

La rama `feat/i3-durable-command-deck-api` conecta el mazo **sintético** de CCW-012 con el estado privado de SQLite, las transacciones existentes y la API autenticada: el propietario de una sala `READY` puede inicializar un mazo de prueba y los dos participantes actúan por el endpoint de comandos, con el actor determinado exclusivamente por la sesión.

El servidor conserva las manos y el orden oculto del mazo; `GET /api/matches/:uuid` proyecta únicamente la mano del jugador y la información pública. `game_revision`, eventos e idempotencia se confirman juntos, y sobreviven a un reinicio. El esquema SQLite v1 **no ha cambiado**.

```powershell
node --test packages/command-deck/deck.test.mjs packages/command-deck/sqlite-game.test.mjs
node --test packages/local-api/command-deck-http.test.mjs
.\scripts\test-local.ps1
```

**39 pruebas del mazo y su adaptador SQLite superadas**. Las **4 pruebas HTTP originales ya han pasado** con SQLite y backend reales. Se añadieron **2 pruebas con cookies** (protección de origen, privacidad y fases) también superadas; las tres suites de SQLite y HTTP acumulan **24/24 pruebas en una ejecución conjunta**. El procedimiento general enumera **22 suites**, pendiente de regresión conjunta. Lee el [contrato de persistencia y rutas API](docs/24-mazo-persistente-api-i3.md).

Se mantienen datos y comandos ficticios. **No** hay integración reglamentaria, cartas oficiales, interfaz de juego completa, seguridad de producción ni permisos de distribución de materiales. La PR #27 del tablero sigue pendiente de aceptación visual.

## Iteración 3 — Controles del mazo sintético en navegador

La nueva página de laboratorio añade un panel para inicializar un mazo **ficticio**, jugar una carta de la propia mano, asignar y deshacer órdenes sintéticas, avanzar las fases y registrar una decisión del defensor. El servidor sigue siendo la autoridad y obtiene el jugador de la sesión, **no del JSON del navegador**. Al cambiar de cuenta o partida se borra la vista privada anterior.

Las pruebas añadidas a la batería son:

```powershell
node --test packages/local-api/deck-controls.test.mjs packages/local-api/browser-deck-ui.test.mjs
```

**13/13 pruebas nuevas superadas**, más dos pruebas reproducidas de compatibilidad SSE en la ejecución local. La batería general comprende ahora **24 suites**; todavía no se ha probado íntegramente en Windows y ya se han ejecutado las seis pruebas HTTP+SQLite con cookies y Bearer de la PR #40. Consultar la [guía de aceptación del mazo](docs/25-interfaz-mazo-sintetico-i3.md).

Esta interfaz no utiliza todavía el tablero SVG (PR #27), no implementa *Ancients* reglamentario y **no debe exponerse fuera de 127.0.0.1**.

## Revisión SSE de mazo con dos sesiones reales

Se añadió una suite de laboratorio que comprueba los avisos SSE en **dos sesiones HTTP autenticadas**, los cambios del mazo persistente, la reconexión y la revocación de cookies. **Ocho suites afectadas ejecutadas juntas: 49/49 pruebas superadas**, Node.js 22.16.0.

La [guía de verificación](docs/26-sse-mazo-dos-sesiones.md) documenta el alcance y los límites; el script general y el diagnóstico enumeran ahora **25 suites**. La ejecución completa en PowerShell/Windows 11, el uso visual en dos perfiles y la PR #27 del tablero continúan pendientes. Ningún servicio está preparado para Internet.

## Núcleo de dados digitales y físicos (CCW-015/016)

Se ha añadido un **contrato técnico independiente**, sin reglas de combate, en `packages/dice-roller/`. Permite obtener resultados digitales mediante azar criptográfico del servidor o **registrar**, sin considerarlos verificados, los valores comunicados de dados físicos. El número de dados y las caras válidas deben proceder de un reglamento aprobado y no del cliente.

```powershell
node --test packages/dice-roller/dice.test.mjs
```

**12/12 pruebas aisladas superadas** con Node.js 22.16.0; la batería local enumera **26 suites**, pendientes de ejecución conjunta en Windows. La [ficha técnica](docs/27-contrato-dados-sinteticos.md) detalla límites, trazabilidad y riesgos. **No hay resolución de combates ni integración HTTP** y las issues CCW-015/016 permanecen abiertas.

## Contrato de órdenes sintéticas con unidades y sectores (CCW-013)

Se añadió `packages/order-validator/`: contrato puro de validación de límite de órdenes, bando, pertenencia a sectores (incluidos hexágonos compartidos), fase y revisión. Usa perfiles de cartas y un inventario de unidades **suministrados por el servidor**, nunca por el navegador. Rechaza cartas desconocidas y comandos adulterados.

```powershell
node --test packages/order-validator/validator.test.mjs
```

**11/11 pruebas locales superadas** con Node.js 22.16.0; el script general contempla ahora **27 suites**, sin regresión conjunta en Windows todavía. No hay cartas oficiales, ni integración de esta validación con el HTTP/SQLite, ni órdenes reglamentarias jugables. Véase [contrato de órdenes sintéticas](docs/28-ordenes-sinteticas.md).

## SQLite/HTTP: comprobación real de órdenes sintéticas (CCW-013)

En el laboratorio local, el procesador de `assign_synthetic_orders` valida ahora dentro de la transacción SQLite las unidades seleccionadas frente al tablero privado persistido en el servidor y una política ficticia de cartas. Rechaza identificadores inexistentes, ajenos, duplicados, órdenes excesivas y acciones fuera de fase/revisión sin crear eventos ni avanzar el estado. Las peticiones web **no pueden** suministrar perfiles de cartas, sectores o unidades de confianza. En el ejemplo: `synthetic-a` es la unidad de A y `synthetic-b` la de B; máximo ficticio de dos unidades por orden y sectores artificiales que se solapan en columnas 4 y 8. **No son reglas de Ancients**.

Las 6 pruebas nuevas del generador del contexto y 11 anteriores del validador pasaron juntas localmente con Node.js 22.16.0; la nueva prueba HTTP/SQLite del flujo completo está incluida en la suite existente **sin ejecución confirmada todavía**. El conjunto general incorpora ahora **28 suites**, aún sin regresión completa en Windows. Ver [incremento SQLite de órdenes](docs/29-ordenes-sqlite-transaccion.md).

## Iteración 4 — validación de movimiento hexagonal sintético (CCW-014)

`packages/movement/` añade un **reductor puro** para recorrer hexágonos contiguos del tablero 13×9, comprobar unidades ordenadas y propias, topes de movimiento por unidad (configuración ficticia), ocupación, celdas bloqueadas, turno/revisión y movimiento único por unidad. La entrada no puede alterar directamente el estado del servidor, y la salida contiene el tablero siguiente y un evento sin secretos. No son reglas oficiales ni movimientos jugables todavía.

```powershell
node --test packages/movement/movement.test.mjs
```

**17/17 pruebas de movimiento y 34/34 junto con las de validación de órdenes** ejecutadas correctamente con Node.js 22.16.0, sin WSL ni Actions. La batería total de la rama apilada enumera **29 suites**, pendiente de ejecución conjunta. Este módulo **no está conectado a SQLite/HTTP**. [Contrato y límites](docs/30-movimiento-sintetico-i4.md). Depende de la [PR #45](https://github.com/PedroBlanco/command-colors/pull/45), todavía en revisión.

## I4 — Movimiento persistente (laboratorio, no reglamentario)

En la rama de integración `feat/i4-sqlite-movement-events`, el comando `move_synthetic_unit` puede validar una ruta hexagonal y guardar el nuevo tablero, las unidades ya movidas, el evento público y la revisión **en una misma transacción SQLite**. La política se deriva del tablero del servidor: **dos pasos ficticios por unidad y ningún obstáculo de terreno**. No representa el reglamento oficial de *Ancients*. Se evita mover dos veces la misma unidad y se bloquea deshacer órdenes tras ejecutar un movimiento; cada turno nuevo reinicia el registro de unidades movidas.

```powershell
node --test packages/order-validator/*.test.mjs packages/movement/*.test.mjs packages/command-deck/movement-sqlite.test.mjs
.\scripts\test-local.ps1
```

**48/48 pruebas locales superadas** (incluidas 9 de SQLite real). La prueba HTTP de dos usuarios se ha añadido pero **todavía no está ejecutada**; el script general abarca **31 suites**, pendiente de regresión íntegra en Windows. Las vistas privadas del jugador y las actualizaciones SSE necesitan validación completa de navegador. Ver [contrato de movimiento persistente](docs/31-movimiento-sqlite-http-i4.md). Se mantienen en borrador las PR apiladas #45, #46 y la integración posterior. La PR #27 (tablero SVG) sigue pendiente de validación visual.

## Comprobación SSE de movimientos — incremento I4

El archivo `packages/local-api/movement-revision-sse.test.mjs` añade **4 pruebas de la función SSE real** `startRevisionStream` con contadores de revisión leídos de una base SQLite real; simula la identidad y membresía de dos participantes, sin abrir HTTP ni usar cookies de navegador. Comprueba la notificación de movimiento a ambos, que un rechazo no genera nuevos avisos, que una reconexión recibe la revisión actual y que la revocación de sesión cierra el flujo. Los frames contienen solo `lobbyRevision` y `gameRevision`, sin rutas, cartas ni manos. El archivo SSE publicado coincide en SHA con el ejecutado localmente (`30e374b5478fb1038c0e294bdadddfea6fedef43`).

**Prueba real local:** 52/52 correctas combinando órdenes, movimiento, SQLite y SSE simulado con Node.js 22.16.0. **No equivale a una prueba HTTP/cookies/SSE completa.** Las pruebas HTTP de dos perfiles siguen pendientes; la regresión general enumera ahora **32 suites** y aún no se ha ejecutado conjuntamente en Windows. Ni esta verificación ni el incremento implementan reglas oficiales de *Ancients*.

## Movimiento manual por navegador (CCW-014, laboratorio)

La interfaz de la rama experimental permite introducir una unidad propia y una ruta por hexágonos en el formato `columna,fila; columna,fila`, por ejemplo `synthetic-a` y `4,4`. El botón de movimiento solo se habilita en la fase `MOVEMENT` del jugador activo. El cliente valida el formato y genera un comando mínimo `move_synthetic_unit` con `expectedRevision` y clave idempotente; el servidor sigue siendo la **única autoridad** sobre órdenes previas, ocupación, distancias, movimientos repetidos y persistencia.

**Pruebas ejecutadas localmente en Node.js 22.16.0:** 64/64 correctas entre validadores, SQLite, SSE simulado y controles de navegador (5 casos nuevos). El test de interacción simulada de botón se añadió a `browser-deck-ui.test.mjs`, pero **no está ejecutado en esta revisión**; la validación visual PC/móvil también sigue pendiente. La batería general enumera ahora **33 suites**. No es todavía el tablero SVG de la PR #27 ni una implementación del reglamento oficial. [Detalles](docs/32-movimiento-manual-interfaz.md).

## Verificación integrada HTTP/cookies y SSE (7 de noviembre de 2026)

Después de la publicación inicial se han ejecutado las suites **originales del repositorio** `command-deck-cookie.test.mjs` (4/4), `command-deck-sse.test.mjs` (ahora 3/3) y `browser-deck-ui.test.mjs` (7/7), con los módulos de pasarela HTTP, sesiones y SQLite publicados y cotejados por sus hashes Git. La tercera prueba SSE, incorporada a esta rama, realiza **un movimiento real por HTTP con dos conexiones SSE autenticadas**: ambas reciben la revisión 3, un comando rechazado no produce aviso, la reconexión parte de la revisión vigente y el cierre de sesión revoca el flujo. Los mensajes SSE solo contienen `lobbyRevision` y `gameRevision`, sin cartas o rutas.

**Evidencia ejecutada:** `node --test` sobre nueve suites de órdenes, movimiento, SQLite, interfaz simulada, cookies y SSE: **78/78 correctas, 0 fallos**, Node.js 22.16.0. Test SSE publicado con SHA `bd1cc3298329ba926e014ad26b77a5560a523239` idéntico al ejecutado. Queda pendiente la batería completa de **33 suites**, con pruebas de otras áreas del proyecto, y la validación visual real en Windows PC/móvil. No se emplearon WSL, VPS ni GitHub Actions. El laboratorio no debe publicarse en Internet.

## Ajuste de controles tras movimiento — 151 pruebas (7/11/2026)

La vista autorizada de una partida sintética comunica ahora la lista pública de identificadores `movedUnitIds` derivada **solo** de `matches.private_state`, sin revelar manos o mazo. Cuando ya se ha movido una unidad, la interfaz deja de ofrecer «Deshacer órdenes» y rechaza localmente el intento de mover esa misma unidad por segunda vez (`UNIDAD_YA_MOVIDA`). El servidor SQLite conserva de forma independiente la comprobación decisiva. La nueva prueba de controlador, las pruebas de botón en navegador simulado y las pruebas reales HTTP/cookies verifican el comportamiento, incluida la proyección del estado a ambos jugadores.

Regresión conjunta sobre **16 suites** (geometría, fases, mazo, dados, órdenes, movimiento, SQLite, DOM simulado, HTTP/cookies y SSE): **151 pruebas ejecutadas, 151 PASS, 0 FAIL**, Node.js v22.16.0 en entorno aislado linux/x64, sin WSL ni GitHub Actions. Los cinco archivos modificados se contrastaron con los SHAs de los mismos archivos probados. Siguen pendientes **17 suites de las 33 generales** y la validación visual PC/móvil; todavía no procede fusionar las PR apiladas.

## Regresión local reproducible (Windows 11, sin WSL)

Las **33 suites** de pruebas se declaran una única vez en `scripts/check-browser-lab.mjs`. `scripts/test-local.ps1` invoca ahora el ejecutor Node.js `scripts/run-test-suite.mjs`, con código de salida propagado, selección opcional de suites y generación no sobrescribible de evidencias TAP y SHA-256.

```powershell
node .\scripts\run-test-suite.mjs --list
.\scripts\test-local.ps1 -Log '.local-data\regression\completa-20261108.tap'
```

El ejecutor y su integración con el preflight superaron **8/8 pruebas**, también desde su CLI, con Node.js v22.16.0. **La regresión integral todavía no está ejecutada:** se conservan **26 de 33 suites verificadas**, las otras siete pendientes y la revisión visual en PC/móvil. Ver [procedimiento de pruebas y evidencia](docs/38-ejecutor-regresion-local.md). No implica permiso de despliegue ni de fusionar las PR apiladas.


## Preparación de selección de rutas sobre tablero SVG (PR #49)

La rama `feat/i4-svg-movement-path-draft` añade el contrato puro `packages/local-api/hex-selection.mjs`: empezar con una unidad propia, encadenar hexágonos vecinos no ocupados, deshacer pasos **solo en el cliente** y descartar un borrador si la revisión del servidor cambia. El resultado saneado `{unitId, path}` se entrega al flujo de `deckCommand` ya existente, sin suplantar al servidor.

```powershell
node --test packages/local-api/hex-selection.test.mjs
.\\scripts\\test-local.ps1
```

El nuevo módulo superó **11/11 pruebas** en Node.js 22.16.0 y los dos archivos publicados coinciden por SHA Git con los probados. El manifiesto contiene **34 suites** en esta rama; **no se ha ejecutado la regresión conjunta** ni las siete suites previamente pendientes. El tablero SVG #27 aún no está integrado, y la selección gráfica no es utilizable desde el navegador por el momento. [Detalles y limitaciones](docs/39-ruta-seleccion-hexagono-i4.md). R-05 sigue sin reglas oficiales implementadas; PR #49 y sus predecesoras permanecen en borrador.

## Tablero táctico SVG con sesión autenticada (I4, PR #50)

La rama `feat/i4-authenticated-svg-board` añade a la página del **laboratorio local** un tablero SVG de 117 hexágonos: seleccionar una unidad propia, marcar una ruta, deshacer pasos en el navegador, cancelar o confirmar. Al confirmar, se envía `move_synthetic_unit` por la API de cookies existente; el servidor sigue comprobando actor, órdenes, recorrido, revisión e idempotencia. Los mensajes SSE invalidan borradores obsoletos.

La vista dibuja **solo información pública**; nunca la mano contraria. El servidor entrega los módulos del tablero por una lista cerrada de rutas. El formulario manual continúa disponible. No se han incorporado imágenes ni reglas oficiales. La PR #27 de tablero con identidades simuladas A/B permanece separada y pendiente de aceptación; estos dos renderizadores deberán consolidarse tras la revisión.

**Revisión 9/11:** el tablero mantiene ahora un único punto de Tabulador, navegación entre hexágonos con flechas y conservación del foco tras redibujar. Se han comprobado **116/116 callbacks** de 11 archivos de pruebas en V8 aislado con adaptadores de `node:test` y de las primitivas Node; incluyen los 22 casos anteriores de selección y tablero. **No equivale a 116 pruebas ejecutadas con Node.js, ni comprueba la seguridad criptográfica**. Las anteriores cifras de 19/19 con Node no cuentan con evidencia TAP contrastable. El manifiesto contiene **35 suites** y la regresión integral, la suite HTTP de los recursos nuevos y la aceptación visual/móvil continúan pendientes. Véase [especificación y criterios de aceptación](docs/40-tablero-svg-autenticado-i4.md). No ejecutar en Internet ni fusionar PR #45–#50 hasta resolver los bloqueos.

## Protección frente a respuestas HTTP tardías (I4; PR #51)

El navegador protege las vistas privadas frente a carreras de peticiones al cambiar de identidad o de partida. Un ámbito local, sin credenciales, invalida las respuestas antiguas de comandos, invitaciones y consultas; la API sigue autorizando por cookie de sesión. Al cambiar de partida se eliminan los tokens de invitación y la información privada anterior.

**Evidencia ejecutada:** `private-view-scope.test.mjs` y `private-projection.test.mjs` suman **20/20 PASS en Node.js 22.16.0**, con SHA Git cotejados con GitHub. La interfaz simulada (`browser-deck-ui.test.mjs` y `browser-ui.test.mjs`) superó **22/22 callbacks en V8 aislado** (no es prueba Node ni navegador), incluidos cambios de cuenta con pestaña visible, respuestas de otro bando y revalidación temporalmente fallida y avisos SSE de conexiones cerradas. La rama lista **37 suites**, sin regresión integral ni pruebas visuales de PC/móvil. [Detalle y comandos](docs/41-aislamiento-respuestas-navegador-i4.md). La PR #51 sigue apilada sobre #50 y en borrador; no se ha modificado `main`.

## Inventario de pruebas de la integración I4

El lanzador `scripts/test-local.ps1` audita automáticamente todas las
suites mediante `scripts/check-test-inventory.mjs`, conservando la
protección incorporada en la PR #80. El inventario de esta integración
contiene 38 suites. Las opciones `-Only` y `-Log` permiten pruebas
focalizadas e informes TAP sin utilizar WSL ni GitHub Actions.

Las cifras indicadas en apartados históricos corresponden a sus
respectivas ramas y no acreditan la regresión de esta integración.

## Recuperación de avisos SSE tras errores HTTP (I4, PR #52)

El navegador conserva los avisos de revisión hasta haber obtenido con éxito la nueva proyección privada. Si una consulta falla, la reintenta con espera progresiva y un límite de 48 segundos; los avisos se agrupan mientras una petición está pendiente o la pestaña está oculta. Cambiar de cuenta o partida cancela los reintentos y bloquea los callbacks tardíos de conexiones anteriores.

**Verificación:** nuevo coordinador `revision-refresh`: **12/12 pruebas nativas con Node.js 22.16.0**, hashes Git idénticos y evidencia TAP con SHA-256. Interfaz simulada: **22/22 callbacks en V8**, no equivalente a Node ni a HTTP real. El manifiesto contiene **38 suites**, sin regresión integral ni validación móvil. [Nota técnica y evidencia](docs/42-reintentos-sse-i4.md). La PR #52 depende de #51 y queda en borrador; `main` no cambia.
