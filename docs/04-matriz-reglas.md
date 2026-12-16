# Matriz de cobertura — Ancients básico

Estado a 30/11/2026 — candidato V38 de la PR #188, commit `add968ac3ad707f622303602cfe5766f1137c538`. **Implementado** significa que existe lógica ejecutable en el diario de sección; no significa validado normativamente, fusionado ni certificado para producción. La matriz histórica inferior se conserva como evidencia de incrementos anteriores.

| ID | Familia | Estado en V38 | Validación / carencia |
| --- | --- | --- | --- |
| R-01 | Geometría y sectores | Geometría oficial de 113 celdas, perspectiva relativa, fronteras compartidas; geometría histórica conservada | Regresión y cotejo de orientación |
| R-02 | Escenarios | Importador versionado, despliegue, iniciativa y manos | 15 escenarios preparados fuera de Git; importación conjunta no verificada |
| R-03 | Mazo y manos | Conservación de ejemplares, barajado, robo, descarte, reciclaje determinista | Regresión con mazo agotado y reacciones |
| R-04 | Órdenes | Cartas ordinarias y especiales, selección de unidades y líderes, conectividad y asignación | Combinaciones de liderazgo, fronteras y fallback |
| R-05 | Movimiento | Unidades a pie, montadas, líderes, restricciones y terreno | Contraste de casos límite y movimiento especial |
| R-06 | Disparo | Alcance, visión, dados físicos/digitales, revisión, aplicación de bajas | Regresión de terreno y cartas |
| R-07 | Cuerpo a cuerpo | Ataque, símbolos, impactos, pérdidas y respuesta | Casos combinados pendientes de validación |
| R-08 | Retiradas y evasiones | Moral, rutas, bloqueos, marismas y escape de líderes | Rendimiento y alcanzabilidad en mapas extremos |
| R-09 | Líderes | Asociación, apoyo, comprobaciones, bajas, escape y movimiento independiente | Combinaciones con terreno y reacciones |
| R-10 | Unidades especiales | Elefantes, estampida, carros y máquinas de guerra | Bloqueo de elefante con dos líderes: interpretación provisional |
| R-11 | Terreno | Restricciones, modificadores, fortificaciones y marismas | Validación por tipo de terreno y combinación |
| R-12 | Ímpetu y combate adicional | Avance, combate adicional y segundo avance; límites | Interacción con Primer golpe, marismas y objetivos |
| R-13 | Resolución | Secuencia de decisiones, actor autenticado, revisión y repetición física; V38 impide archivo sin efectos | No demostrada la ausencia de estados sin salida |
| R-14 | Victoria y escenario | Medallas, objetivos, líder decisivo, crecimiento de mano, reservas y salida | Trebbia y Castulo: interpretaciones provisionales; escenarios reales sin validar |
| R-15 | Cartas básicas | Definiciones y efectos implementados en el diario, incluidas Contraataque y Primer golpe | Cotejo de edición física y FAQ; no certificación de todas las combinaciones |
| R-16 | Erratas y aclaraciones | Correcciones versionadas, decisiones documentadas | Falta revisión normativa completa y cierre de interpretaciones provisionales |

### Condiciones de salida del laboratorio

- Regresión nativa del árbol candidato y del diario histórico (incluida SQLite/HTTP/SSE, aislamiento de manos, sesiones e idempotencia).
- Importación y validación de los quince escenarios externos con materiales autorizados.
- Comprobación de partidas completas, estados de reacción y ausencia de bloqueos; V38 no permite archivar para esquivar errores.
- Resolver alcance de deshacer/rectificación sin revelar cartas ni permitir repetir azar; no consta deshacer general certificado.
- Consolidar la ruta de juego del diario frente a los prototipos sintéticos, sin borrar datos históricos ni eliminar módulos todavía usados.
- Verificación de seguridad antes de publicación, y validación de interfaz PC/móvil. No hay despliegue de producción.

### Inventario de tamaño previo a esta actualización

Árbol Git completo, sin truncamiento. Clasificación por ruta/extensión: pruebas `*.test.*` y ejecutores de pruebas; documentación `docs/`, `diagrams/`, Markdown y backlog; implementación restante en `packages/`, `database/` y scripts operativos; otros prototipos, datos y configuración. Bytes versionados, no LOC ni tamaño comprimido. Main comparado con el candidato V38:

| Categoría | Main archivos / bytes | V38 archivos / bytes |
| --- | ---: | ---: |
| Implementación | 84 / 507860 | 92 / 862529 |
| Pruebas | 96 / 866872 | 96 / 1105962 |
| Documentación | 86 / 541921 | 87 / 576992 |
| Otros | 5 / 16157 | 6 / 20163 |
| Total | 271 / 1932810 | 281 / 2565646 |

Las 96 entradas de pruebas incluyen ejecutores: no equivalen a 96 suites. Priorizar funcionalidad, conservar pruebas de autoridad/replay/privacidad y retirar redundancias solo tras analizar dependencias y evidencias.

Inventario de escenarios de referencia: Akragas, Crimissos River, Bagradas, Ticinus River, Trebbia, Lake Trasimenus, Cannae, Dertosa (Ebro), 2nd Beneventum, Castulo, Baecula, Metaurus, Ilipa, Great Plains y Zama.

La lista identifica títulos, pero **no** contiene mapas, despliegues ni textos de escenarios. Su incorporación requiere revisar permisos y edición.

## Ficha obligatoria para cualquier regla

Identificador, fuente/edición/página, precondiciones, comando, acciones legales, resultado, excepciones, tests positivos y negativos. Para azar, casos reproducibles con generador inyectado; para dados físicos, validar caras y cantidad. Nunca aceptar acciones sin validación porque falta implementar un tipo de unidad o carta.

## Cobertura técnica I3 — contrato de cartas opacas (CCW-012)

El módulo `packages/command-deck/deck.mjs` implementa únicamente un **contrato técnico con cartas sintéticas**: barajar con RNG criptográfico del servidor, repartir manos con cantidades explícitas, validar ejemplares únicos, conservar todas las cartas y ocultar la mano rival y el orden del mazo. Integra las transiciones de la máquina **sintética** CCW-011, incluida la respuesta pendiente del defensor.

| ID | Componente comprobado | Prueba automatizada | Cobertura reglamentaria |
| --- | --- | --- | --- |
| R-02 | Tamaños de mano configurables y reparto | `deck.test.mjs` — tamaños inválidos y conservación | Pendiente de escenarios oficiales |
| R-03 | Jugar, descartar y robar del mazo oculto | `deck.test.mjs` — cartas, privacidad, no filtración y agotamiento sin remezclar | **No implementado**: efectos, cantidades y agotamiento reales |
| R-13 | Decisión pendiente del defensor sin cambiar el atacante | `deck.test.mjs` — decisión, serialización y retorno al turno | **No implementado**: combate y resoluciones normativas |

En la fecha del incremento se superaron **21 pruebas nuevas**, contra el módulo de fases de `main` (blob SHA contrastado). Los tests acreditan la integridad de un prototipo, **no** una regla de *Ancients* ni el cumplimiento íntegro de R-02/R-03/R-13. Continúan pendientes verificación de edición/erratas, integración transaccional, seguridad del servidor y pruebas visuales. Véase [contrato técnico del mazo](23-mazo-mando-opaco-i3.md).

**No se altera** el inventario inicial: ninguna regla del juego básico se da por implementada hasta fijar su fuente, comprobar excepciones y completar pruebas positivas y negativas.

## Persistencia del contrato técnico (CCW-012, I3)

La evolución posterior de CCW-012 añade la persistencia transaccional SQLite del **mazo sintético**, sin migrar la estructura de seis tablas (v1), y rutas API autorizadas por las sesiones existentes. No constituye cobertura normativa de R-03.

| Requisito | Contrato de laboratorio | Pruebas |
| --- | --- | --- |
| R-02 | Configuración fija de ejemplo: 18 cartas opacas, manos A=2/B=3, sin escenarios reales | `sqlite-game.test.mjs` — inicialización una vez, revisión y conservación |
| R-03 | Jugar, descartar y robar desde estado oculto persistente; descartar publicamente y robar en privado | `sqlite-game.test.mjs` — evento público, no filtración, dos conexiones, reinicio y rollback |
| R-13 | Estado de decisión defensiva persistente entre procesos; el turno del atacante no se adelanta | `sqlite-game.test.mjs` — restauración y rechazo del actor incorrecto |
| Acceso web | Actor determinado por sesión, no por atributo JSON del cliente | `command-deck-http.test.mjs` — cuatro pruebas HTTP preparadas, ejecución pendiente |

**Estado de aceptación:** reglas oficiales **no implementadas**. Los 18 nuevos tests directos SQLite superaron la regresión local, mientras que los cuatro tests HTTP están preparados para ejecutarse con el repositorio completo. Véase [informe de persistencia](24-mazo-persistente-api-i3.md).

## Contrato técnico de dados, sin cobertura reglamentaria (CCW-015/016)

`packages/dice-roller/` separa la generación criptográfica del servidor y la transcripción de dados físicos. Usa caras simbólicas suministradas por el servicio y admite posiciones repetidas para ponderar símbolos. Sus 12 pruebas cubren entradas ilegales y azar inyectado (T-011, T-012, T-013). **R-06 y R-07 no se consideran implementadas**: faltan edición aprobada, cantidad de dados por tipo de combate, símbolos reales, efectos, reglas especiales, autorización HTTP y persistencia. Véase `docs/27-contrato-dados-sinteticos.md`.

## Prevalidación sintética de órdenes (CCW-013)

`packages/order-validator/validator.mjs` comprueba exclusivamente con datos ficticios y fiables: bando, sector, límites de carta, disponibilidad, fase y revisión, con respuesta uniforme para unidades no elegibles. Sus 11 pruebas locales no constituyen implementación de R-04 ni demuestran ninguna carta oficial. El servicio HTTP/SQLite no consume todavía este contrato. Véase [documento técnico](28-ordenes-sinteticas.md).

## Conexión técnica CCW-013 a SQLite (no reglamentaria)

La asignación sintética de órdenes pasa por `validateSyntheticOrderAssignment` **dentro de la transacción de SQLite**, después de las comprobaciones de idempotencia y revisión. El contexto se deriva únicamente de `matches.private_state.board` y de la carta activa; se comprueban unidades reales de la maqueta y se rechazan unidades de otro bando. Los límites y sectores son **inventados**, permisivos para el laboratorio, y no acreditan R-04 de Ancients. La nueva prueba integrada de cookies/SQLite está pendiente de ejecución; véase [nota técnica](29-ordenes-sqlite-transaccion.md).

## I4 — movimiento hexagonal sintético (CCW-014)

El módulo `packages/movement/` comprueba recorrido por vecinos reales *odd-q*, ocupación, terreno bloqueado de ejemplo, límites de pasos por unidad, autorización del actor, órdenes concedidas, revisión y movimientos ya realizados, sin mutación de entradas. **17 pruebas nuevas superadas localmente**. Es una capacidad técnica preliminar, separada de SQLite/HTTP y de los efectos de cartas: **no se da R-05 por implementada**. Ver [nota I4](30-movimiento-sintetico-i4.md).

## Contrato SQLite/HTTP del movimiento sintético (CCW-014)

`move_synthetic_unit` verifica el recorrido sobre geometría *odd-q*, el actor autorizado, unidades ordenadas, límite de distancia, ocupación y revisión; transacciona el tablero y el evento público con la clave de idempotencia. La política local tiene rangos **inventados** y sin obstáculos. Se superaron 48 pruebas de dominio/SQLite ejecutadas juntas, pero la prueba HTTP nueva, la batería completa y el tablero SVG no están validados. **R-05 continúa pendiente** hasta implementar y verificar las restricciones reales por unidad, terreno, líderes y excepciones del básico. Véase [informe](31-movimiento-sqlite-http-i4.md).

## Comprobación SSE de movimientos — incremento I4

El archivo `packages/local-api/movement-revision-sse.test.mjs` añade **4 pruebas de la función SSE real** `startRevisionStream` con contadores de revisión leídos de una base SQLite real; simula la identidad y membresía de dos participantes, sin abrir HTTP ni usar cookies de navegador. Comprueba la notificación de movimiento a ambos, que un rechazo no genera nuevos avisos, que una reconexión recibe la revisión actual y que la revocación de sesión cierra el flujo. Los frames contienen solo `lobbyRevision` y `gameRevision`, sin rutas, cartas ni manos. El archivo SSE publicado coincide en SHA con el ejecutado localmente (`30e374b5478fb1038c0e294bdadddfea6fedef43`).

**Prueba real local:** 52/52 correctas combinando órdenes, movimiento, SQLite y SSE simulado con Node.js 22.16.0. **No equivale a una prueba HTTP/cookies/SSE completa.** Las pruebas HTTP de dos perfiles siguen pendientes; la regresión general enumera ahora **32 suites** y aún no se ha ejecutado conjuntamente en Windows. Ni esta verificación ni el incremento implementan reglas oficiales de *Ancients*.

## Controles de movimiento manual (CCW-014, laboratorio)

El cliente puede crear `move_synthetic_unit` con unidad propia seleccionada del tablero visible, ruta de coordenadas dentro del 13×9 y revisión idempotente. Cinco pruebas directas comprueban formato, permisos visibles y saneamiento de payload; la validación legal definitiva continúa exclusivamente en SQLite. **No implementa reglas oficiales R-05**. La prueba DOM simulada está escrita pero pendiente de ejecución y el tablero SVG de la PR #27 sigue aislado. Véase [nota técnica](32-movimiento-manual-interfaz.md).

## Verificación integrada HTTP/cookies y SSE (7 de noviembre de 2026)

Después de la publicación inicial se han ejecutado las suites **originales del repositorio** `command-deck-cookie.test.mjs` (4/4), `command-deck-sse.test.mjs` (ahora 3/3) y `browser-deck-ui.test.mjs` (7/7), con los módulos de pasarela HTTP, sesiones y SQLite publicados y cotejados por sus hashes Git. La tercera prueba SSE, incorporada a esta rama, realiza **un movimiento real por HTTP con dos conexiones SSE autenticadas**: ambas reciben la revisión 3, un comando rechazado no produce aviso, la reconexión parte de la revisión vigente y el cierre de sesión revoca el flujo. Los mensajes SSE solo contienen `lobbyRevision` y `gameRevision`, sin cartas o rutas.

**Evidencia ejecutada:** `node --test` sobre nueve suites de órdenes, movimiento, SQLite, interfaz simulada, cookies y SSE: **78/78 correctas, 0 fallos**, Node.js 22.16.0. Test SSE publicado con SHA `bd1cc3298329ba926e014ad26b77a5560a523239` idéntico al ejecutado. Queda pendiente la batería completa de **33 suites**, con pruebas de otras áreas del proyecto, y la validación visual real en Windows PC/móvil. No se emplearon WSL, VPS ni GitHub Actions. El laboratorio no debe publicarse en Internet.


## Contrato preparatorio de selección sobre SVG (CCW-014; aún sin R-05)

El módulo puro `packages/local-api/hex-selection.mjs` puede construir un borrador de ruta a partir de la **vista autorizada** del jugador. Comprueba sector de información (unidad propia no movida), fase y actor, revisión, adyacencia geométrica *odd-q*, ocupación pública, celdas repetidas, límite técnico de 32 pasos y deshacer local. No aplica aún los rangos oficiales por unidad ni las restricciones de terreno: el **servidor** conserva toda la autoridad sobre la orden.

**Trazabilidad técnica:** CCW-014 → geometría `hex-grid` + disponibilidad `deckActions` → `hex-selection.test.mjs` (11 pruebas locales correctas, SHA Git verificados) → futura entrada SVG y comando `move_synthetic_unit` de #48. **R-05 continúa sin implementar según reglamento oficial**. Ver [documento I4](39-ruta-seleccion-hexagono-i4.md). Esta rama registra **34 suites**; no se ha ejecutado su conjunto completo.

## I4 — tablero autenticado y trazabilidad de movimiento sintético (PR #50)

**CCW-014 (tecnología de interacción, no R-05 reglamentaria):** `hex-grid` → `hex-selection` → `movement-board-ui` → `deckCommand` → `gateway` → reductor transaccional del servidor. El tablero SVG de 117 hexágonos solo muestra unidades públicas; permite crear/corregir borradores, confirmar con clave idempotente y descartar ante revisión SSE. **19 pruebas de los dos nuevos módulos superadas**, además de prueba HTTP de recursos permitidos *añadida pero aún no ejecutada*. La batería general incorpora **35 suites**.

**Regla R-05 continúa pendiente**: movimientos por tipo de unidad, líderes, terreno, exclusiones y excepciones oficiales todavía no se han contrastado con la edición de referencia. Ver [nota técnica I4](40-tablero-svg-autenticado-i4.md).

## Ampliación de verificación sintética del dominio (9/11/2026)

El contrato técnico de geometría, fases, órdenes, movimientos, mazo y selección SVG se ha re-ejecutado sobre archivos publicados de GitHub mediante **116 callbacks** en V8 aislado, con adaptadores para las primitivas Node, todos correctos. Se distribuyen entre 11 archivos de pruebas (60 de geometría/fases/órdenes/movimiento y 56 de mazo/interfaz). La comprobación **no acredita** ejecución nativa Node.js, SQLite, HTTP/SSE, accesibilidad real ni reglas oficiales **R-04/R-05**. Las referencias previas a 19 pruebas de SVG con Node.js no tienen registro TAP contrastable. Ver [evidencia y límites](40-tablero-svg-autenticado-i4.md).

## Protección de ámbito de navegador (CCW-014; PR #51)

Contrato técnico de privacidad: cambio de cuenta/partida → `private-view-scope.reset/selectMatch` → invalidación de respuestas HTTP anteriores → bloqueo de presentación de eventos, movimientos y tokens desactualizados. Los módulos `private-view-scope` y `private-projection` tienen 20 casos ejecutados mediante Node.js 22.16.0 (20 correctos); la interfaz simulada dispone de 22 callbacks comprobados en V8 (22 correctos). Se rechazan vistas del bando incorrecto y se revalida la sesión antes de inspeccionar o enviar órdenes. No se ha ejecutado aún la batería HTTP real. No implementa reglas oficiales R-04/R-05 ni demuestra seguridad para Internet. Véase [documentación](41-aislamiento-respuestas-navegador-i4.md).

## Sincronización de revisiones SSE con reintentos (I4, PR #52)

Trazabilidad técnica: aviso SSE de contadores → `revision-refresh.notice()` → obtención de proyección autenticada → reconocimiento **solo tras GET exitoso**; fallo o resultado descartado → reintento acotado. Se cubren duplicados, desorden, pestañas ocultas, SSE cerrado, cambios de cuenta y partida. **12/12 pruebas Node nativas** de coordinador y **22/22 callbacks V8 simulados** de interfaz; aún sin batería HTTP global. No implementa movimiento reglamentario ni reemplaza la autorización del servidor. [Especificación](42-reintentos-sse-i4.md).

## Precomprobaciones aisladas de Ancients básico — integración #53, #54, #57 y #59

**R-05/R-06/R-07: parciales, no completadas.** Este bloque añade contratos puros,
sin conexión con la mutación transaccional del laboratorio: perfiles ordinarios
de 13 tipos de tropa, examen de ruta hexagonal y ocupación, terreno bosque/colina/
accidentado y límites ordinarios de dados por terreno. Todos los resultados
conservan `needsFullLegalityCheck: true`; `CANDIDATE` no autoriza una acción y
`maxDice: null` no representa combate ilimitado.

Módulos y trazabilidad en [perfiles](43-perfiles-movimiento-ancients-base.md),
[trayectorias](44-precomprobacion-ruta-ancients.md),
[terreno](46-terreno-ancients-basico.md) y
[dados/terreno](47-limites-dados-terreno-ancients.md).
Se importan los blobs de código y pruebas publicados en las PR de origen,
conservando sus SHA; `hex-grid/hex.mjs` coincide exactamente con `main`.
Las correcciones Windows/SQLite de #55 **no** se reimportan porque la base ya
dispone de correcciones equivalentes y debe conservarlas.

El inventario actual incorpora **44 suites** (39 previas más 5), incluido
`check-test-inventory.test.mjs` y los controles de privacidad/SSE.
Los ensayos nativos registrados en las PR fuente son evidencia histórica de
los módulos sin modificaciones; **no acreditan una regresión completa de esta
integración**. Antes de activar reglas oficiales deben validarse contra edición,
erratas, escenarios y excepciones, con autorización exclusivamente del servidor.

## Línea de visión y precomprobación de disparo — integración #61 y #62

**R-06 sigue incompleta; ninguna salida autoriza un ataque**. El cálculo geométrico
`assessAncientsLineOfSight` trabaja con centros hexagonales `odd-q` y terreno
público del servidor para bosque, colina y accidentado, con obstáculos sobre
aristas opuestas. `assessAncientsRangedProfile` aplica el alcance base y los
dados ordinarios según tropa/movimiento; `precheckAncientsRangedAttack`
combina arma, distancia, ocupación, adyacencia, LOS y terreno. El catálogo
excluye expansiones y las excepciones de cartas, líderes y escenarios.

Documentación: [LOS](48-linea-vision-ancients-basico.md),
[disparos](49-precomprobacion-combate-distancia-ancients.md).
Los tres módulos y sus tests se importan por sus SHA originales de #61/#62;
las dependencias de #145 y `hex-grid/hex.mjs` coinciden con la rama fuente.
Se preserva el inventario previo y se suman **3 suites**: 47 en total.
Las **41 pruebas focalizadas** documentadas en #62 no acreditan una regresión
integral de esta integración. El servidor deberá verificar fase, cartas, órdenes,
historial de movimiento y estado antes de habilitar combates.

## Guarda no ejecutable de turno y órdenes para el disparo — integración de #63

Contrato parcial de *Ancients* 3.ª edición (2009), separado explícitamente del
sistema de turnos `synthetic-phases-v1`. El módulo
`combat-turn-guard.mjs` comprueba turno, fase, revisión, pertenencia,
unidad ordenada, batalla resuelta, decisión pendiente y registro de movimiento
servidor. `ranged-turn-precheck.mjs` lo compone con las verificaciones
de LOS y alcance de #146, sin permitir ataques, tirar dados ni mutar partidas.

**`CANDIDATE` no autoriza combate:** toda salida conserva
`attackAuthorized:false` y `needsFullLegalityCheck:true`; tampoco valida
cartas, líderes, escenarios o excepciones. Solo puede recibir estado de turno
y tablero del servidor, nunca de la petición HTTP.

Fuente: [documentación de guardas](50-guardas-turno-ordenes-disparo-ancients.md).
Se importan exactamente cuatro blobs originales (dos módulos y dos suites),
con dependencias coincidentes byte a byte con `main`.
El manifiesto pasa a **49 suites**. La fuente de #63 documentó 31 casos
V8 correctos, que no sustituyen ejecución nativa Node ni regresión integral.

## Reserva y cancelación atómica de cribas de disparo — laboratorio CCRL (integración #64)

Laboratorio experimental **separado** del almacén de partidas `CCWB`,
sin ruta HTTP y sin migraciones de la aplicación principal. Emplea un fichero
SQLite independiente con `application_id=CCRL`, transacciones `BEGIN IMMEDIATE`,
revisiones e idempotencia, y permite reservar o cancelar una **criba**
de ataque a distancia antes de obtener dados. Las guardas se evalúan contra
tablero y turno del propio almacenamiento; el jugador autenticado
`sessionUserId` solo puede proceder de código servidor fiable.

Ni la reserva ni su cancelación ejecutan combates, consumen cartas,
modifican bloques, manos o unidades, ni publican identificadores privados.
Sus eventos públicos se mantienen mínimos. Las funciones de siembra,
inspección y acceso directo a la base son **exclusivas del laboratorio** y
no pueden conectarse a rutas de red.

Referencia: [laboratorio transaccional CCRL](51-reserva-sqlite-combates-ancients.md).
Los cuatro archivos de módulo/prueba se importan exactamente desde #64
con SHAs Git invariantes, y las dependencias de #147/#146 coinciden.
El manifiesto se amplía a **51 suites**. La rama fuente documenta **33/33
pruebas Node nativas correctas** para el laboratorio, pero esta integración
requiere regresión conjunta antes de dar por validada su convivencia.
**R-04/R-06 y la autorización de combate oficial siguen pendientes.**

## Captura sintética de dados posteriores a la reserva — integración de #65

El laboratorio SQLite `CCRL` amplía la reserva de criba de #148 con
`stageDice()`: registro atómico de tiradas **digitales** generadas por
el servidor o transcripciones **físicas** declaradas por el jugador,
con revisión, idempotencia y conservación del resultado en reintentos.
Tras registrar los dados se impide cancelar la reserva original; no se
aplican bajas, banderas, retiradas, efectos de cartas ni cambios de tablero.
La modalidad física **no** supone aceptación bilateral.

**Advertencia reglamentaria:** las caras `RED/BLUE/FLAG/RED` de esta
fase son inventadas para el laboratorio y no tienen correspondencia con
los seis símbolos oficiales de *Ancients*. La interfaz de juego y
`CCWB` no usan este contrato, ni se añade una ruta HTTP.
`attackAuthorized:false` y `combatResolved:false` siguen vigentes.

[Documento de dados sintéticos y reserva](52-registro-dados-sinteticos-reserva-ancients.md).
Se importan los mismos blobs de #65 (módulo SQLite, nueva suite y ajuste
de test de privacidad), conservando las dependencias idénticas de #148 y
`dice-roller/dice.mjs`. Inventario: **52 suites**. La rama fuente
documentó **47/47** casos nativos focalizados correctos; queda pendiente
regresión completa del nuevo commit y examen de concurrencia multiproceso.

## Captura e interpretación aisladas de los dados oficiales de disparo (#66)

Se introduce `battle-dice.mjs` como **módulo puro e independiente**
del dado de laboratorio de #149. El catálogo del básico de *Ancients*
3.ª edición (2009) contiene seis caras equiprobables: `LIGHT`,
`MEDIUM`, `HEAVY`, `LEADER`, `FLAG` y `SWORDS`. Contra unidades
en disparo ordinario, una cara de símbolo del objetivo es un impacto
**potencial**; `FLAG` queda pendiente de resolver por reglas de retirada;
`LEADER` y `SWORDS` no producen impacto a distancia contra unidades.
Las unidades con borde blanco siguen el color de su figura.

Referencia de reglas: *GMT Games, Ancients Living Rules, 3.ª edición (2009)*
y [documentación del intérprete](53-dados-oficiales-disparo-ancients.md).
No se autorizan ataques, pérdidas, banderas, ni combate contra líderes solos;
`attackAuthorized:false`, `combatResolved:false`,
`hitsApplied:false`, `flagsResolved:false`. Este módulo **no sustituye**
al generador sintético ya almacenado en CCRL y no añade ninguna ruta HTTP.
Se incorpora una suite adicional (inventario **53**). La rama origen
documenta **16 casos nuevos nativos correctos**, con SHA Git idénticos;
no equivale a regresión integral de esta integración.

## Planes versionados de previsualización de dados oficiales en CCRL — #67

Se integra una ampliación **exclusiva del laboratorio SQLite CCRL**.
`dice-plan.mjs` distingue el plan heredado `SYNTHETIC_RANGED_V1`
y el plan `ANCIENTS_BASE_RANGED_PREVIEW_V1`, con esquema versionado y
lectura que falla ante tipos, caras, cantidades o campos incompatibles.
Los registros sintéticos antiguos **no se convierten** a resultados
oficiales. La elección del plan es del código servidor: el cliente
no puede establecer distribución, tipo de objetivo ni cantidad de dados.

El adaptador `openOfficialAncientsRangedPreviewLab()` conserva el
plan y una interpretación preliminar de impactos por color y banderas
en la misma transacción `BEGIN IMMEDIATE`, con revisión e idempotencia.
El resultado es una **previsualización**, no una autorización de disparo,
aplicación de bloques o retirada. El almacenamiento `CCWB`, HTTP,
cuentas reales y manos privadas no cambian.

[Contrato y límites](54-plan-versionado-dados-oficiales-sqlite.md).
Se importan exactamente los cinco blobs de código/pruebas de #67,
con dependencias inalteradas; la rama original documenta **89/89**
pruebas focalizadas nativas correctas, repetidas cinco veces.
El inventario pasa a **55 suites**, pero no se ha ejecutado su
regresión global conjunta en esta integración.

## Previsualización pura de pérdidas de bloques y líderes pendientes — #68

El módulo `block-loss-preview.mjs` recibe el número de bloques restante
**desde estado servidor fiable**, el tipo de unidad, la interpretación
previa de dados oficiales y la posición real de líderes asociados.
Calcula pérdidas **potenciales**, impactos sobrantes, bloques restantes,
posible eliminación, banderas aún aplicables y necesidad de comprobar
la supervivencia del líder. No presupone que una unidad tenga su número
original de bloques ni convierte una eliminación hipotética en estandarte.

**Sin efectos ejecutables:** `hitsApplied:false`,
`bannerAwarded:false`, `flagsResolved:false`,
`boardMutated:false`, `combatResolved:false`.
No cambia SQLite, HTTP ni fichas de partida; el resultado debe vincularse
en el futuro al mismo snapshot y a una secuencia autorizada.

[Explicación y límites](55-perdida-bloques-disparos-ancients.md).
Importados los mismos dos blobs de #68 y sus dependencias coincidentes,
con **24 pruebas nativas correctas documentadas en la fuente**.
Manifiesto de integración: **56 suites**; falta regresión integral conjunta.

## Instantánea transaccional de bloques y dados por revisión — integración de #69

El laboratorio SQLite separado `CCRL` incorpora la consulta
`previewStagedBlockLoss()`, que recupera turno, tablero y tirada oficial
guardada desde la misma revisión bajo `BEGIN IMMEDIATE`.
No acepta del cliente valores de bloques, aciertos, líderes o resultados
de dados; exige identidad de servidor y la titularidad de la reserva.

Las tiradas oficiales recién registradas guardan una huella SHA-256
de `board_json` para detectar modificaciones del tablero entre tirada y
consulta. Las capturas antiguas sin huella y los dados sintéticos **no
se reinterpretan como datos oficiales**. Se vuelve a calcular la
interpretación de los dados y se valida su coherencia con el resultado
persistido antes de estimar pérdidas. La huella no sustituye una
protección criptográfica frente a alguien con acceso directo de
escritura a la base.

No hay daños, eliminaciones, líderes retirados, estandartes, HTTP ni
modificación de CCWB. `hitsApplied:false`, `combatResolved:false`,
`bannerAwarded:false`. Solo previsualización.
[Contrato y evidencia](56-snapshot-sqlite-bloques-disparo-ancients.md).

Se importan los tres blobs de módulo/prueba exactos de #69; las
dependencias ya en `main` coinciden por SHA Git. El inventario incluye
ahora **57 suites** (56 existentes más una). La rama fuente registra
**143/143** casos focalizados correctos en ocho suites Ancients; no se
ha ejecutado la regresión integral del nuevo commit.

## Planificador provisional de resolución posterior al disparo — integración de #70

Se incorpora `ranged-resolution-sequence.mjs`: genera un **itinerario
orientativo, no ejecutable** desde pérdidas de bloques persistidas y
previsualizadas por CCRL (#153). Propone en orden impactos futuros,
comprobación de líder una sola vez, posible evasión, decisión del
defensor ante banderas y moral, retirada y puerta de finalización;
no presupone cuántas banderas se ignoran ni autoriza la batalla.

El cálculo previo `block-loss-preview.mjs` conserva la información
verificada del líder incluso sin impactos directos. La captura de
dados de baja de líder es **distinta** de la tirada inicial de combate,
con resultados digitales o transcripciones físicas expresamente
provisionales. El laboratorio incluye una consulta de checklist de
solo lectura sobre el snapshot y revisión de #153.
**No se cambian las cartas, el tablero, las vidas, los estandartes,
las fases oficiales, HTTP ni el almacenamiento principal CCWB.**

[Documento de secuencia y límites](57-secuencia-posdisparo-ancients.md).
Se importan seis blobs originales de código/pruebas de #70;
el manifiesto pasa a **58 suites únicas**.
La PR fuente documenta **32/32 pruebas nativas correctas** del módulo
puro, pero seis casos de integración de checklist aún no se han
ejecutado con el árbol completo. La regresión integral Windows
anterior solo acredita el commit #152 (56 suites); #153 y esta
integración necesitan nueva comprobación conjunta.

## Aplicación experimental de impactos directos — exclusivamente fixtures CCRL (#71)

Se introduce la **primera escritura de bloques**, acotada a datos
ficticios del laboratorio CCRL, y no a partidas del servidor CCWB.
El módulo `lab-direct-hit-effect.mjs` vuelve a calcular de forma
canónica una propuesta de impactos sobre la copia del tablero:
descuenta bloques, puede retirar únicamente una unidad de prueba
eliminada y conserva al líder para una comprobación futura.
No resuelve moral, banderas, retiradas, líderes ni estandartes.

La función `openLabOnlyDirectHitCommit()` exige una **doble barrera**:
`allowTestFixtureMutation:true` habilitado por el código servidor
y `labFixtureOnly:true` almacenado en el turno ficticio. El adaptador
`openAncientsDirectHitFixtureAdapter()` exige por separado
`enableUnsafeFixtureMutation:true`; no debe importarse en rutas HTTP.
Comprueba el `application_id`, versión y esquema CCRL, revisión,
huella del tablero, autor de la reserva e idempotencia. Aplica la
modificación de prueba, revisión, evento mínimo y comando mediante
`BEGIN IMMEDIATE`, con rollback total si falla una escritura.

**Nunca supone combate reglamentario autorizado:**
`labOnly:true`, `unverifiedFullRules:true`,
`attackAuthorized:false`, `combatResolved:false`. No cambia
el almacenamiento principal, sesiones, privacidad ni interfaz web.

[Restricciones y ejemplos del fixture](58-impactos-directos-sqlite-fixture.md).
Los siete blobs funcionales/test corresponden exactamente a #71.
El inventario pasa a **61 suites**. La fuente acredita **39/39
pruebas nativas** de módulos aislados (repetidas cinco veces),
pero **seis pruebas del adaptador con módulos reales siguen pendientes**
de ejecución nativa y no se ha ejecutado la regresión global.

## Comprobación de líder ficticia tras impactos aplicados — integración de #73

Se completa el flujo aislado de laboratorio `CCRL`:
**dados oficiales de previsualización → aplicación de bloques
ficticios (#155) → registro provisional de baja de líder**.

El nuevo comando interno `stageLeaderCasualtyPreview()` está
disponible únicamente desde el constructor explícitamente habilitado
`openLabOnlyDirectHitCommit`. Exige estado de fixture
`labFixtureOnly:true` y marcador
`LAB_DIRECT_HITS_APPLIED_FIXTURE`, que los impactos ya se hayan
confirmado, revisión coincidente, misma reserva y resumen del tablero
posterior a los impactos verificado por SHA-256.
La cantidad de dados se deriva del estado persistido: **1** al
desaparecer la unidad, **2** cuando sobrevive. La tirada adicional
queda separada de la inicial, es idempotente y transaccional;
su evento no revela caras ni unidades.

**No se mata ni mueve al líder:** la operación almacena exclusivamente
un pronóstico `LEADER_CASUALTY_PREVIEW_ONLY` y nunca confirma
`combatResolved` ni `leaderRemoved`. No toca partidas CCWB,
API HTTP, manos ni estandartes. Las tiradas físicas son
`PLAYER_DECLARED` y todavía no se verifican bilateralmente.

[Documento sobre comprobación de líder en fixture](59-lider-tras-impactos-sqlite-fixture.md).
Se importa el módulo y tres blobs adicionales de #73 con
SHA Git idénticos. La PR #72, que anticipaba el dado de líder
**antes de aplicar impactos**, permanece cerrada y no se integra.
Manifiesto consolidado: **63 suites**. La fuente #73 registra
**13/13** pruebas aisladas nativas con dobles, pero seis pruebas
de integración añadidas aún no han sido ejecutadas con los módulos
reales. La regresión integral combinada sigue pendiente.

## Acuerdo y puerta de revisión de dados físicos de líder — consolidación de #74 y #75

La operación interna `reviewLabPhysicalLeaderDice()` de los
**fixtures CCRL** permite que el otro participante marque una
transcripción física de la comprobación de líder como `CONFIRM`
o `DISPUTE`. El actor original no puede validar sus propios dados
y un tercero no puede consultar o cambiar los registros. La revisión
queda guardada con `BEGIN IMMEDIATE`, revisión e idempotencia,
vinculada por SHA-256 a la tirada y al tablero posterior a impactos.
Ni la confirmación ni la impugnación modifican las caras o aplican
bajas. `CONFIRM` es un **acuerdo humano**, no una prueba objetiva
del resultado físico.

`readLabLeaderDiceGate()` constituye una **consulta sin escritura**:
distingue `DIGITAL_SERVER_CAPTURED`,
`PHYSICAL_AWAITING_OPPONENT`, `PHYSICAL_OPPONENT_CONFIRMED`
y `PHYSICAL_DISPUTED`. Devuelve estados no sensibles, sin
caras, líderes, resultados privados ni valores de impacto.
Una impugnación bloquea la continuación. Incluso un resultado
confirmado mantiene `combatAuthorized:false`,
`leaderCasualtyApplied:false` y `combatResolved:false`.

Se mantiene la triple separación: partidas oficiales **sin conectar**,
almacén principal `CCWB` sin cambios y funciones **solo en el
adaptador CCRL con doble opt-in**. No se crean endpoints HTTP,
autorizaciones de combate ni despliegues.

Referencias: [acuerdo físico](60-acuerdo-dados-fisicos-lider-ancients.md)
y [puerta de revisión](61-puerta-revision-dados-lider.md).
Se importan exactamente los blobs Git de #74 y #75; se preserva
la prueba del inventario de `main` (que no figuraba en las ramas
históricas), por lo que el inventario queda en **66 suites**.
En las fuentes constan **17/17** pruebas nativas de acuerdo y
**37/37** pruebas conjuntas de acuerdo y puerta, pero las pruebas
del adaptador completo y la regresión de las 66 suites todavía
no se han ejecutado en este commit.

## Dos consentimientos y declaración física alternativa — consolidación #76 y #77

Tras una **impugnación de dados físicos de líder** en el laboratorio
independiente `CCRL`, la operación `voteLabLeaderReroll()` guarda
un voto por cada participante (`CONSENT_REROLL` o `REFUSE_REROLL`),
con identidad del servidor, revisión, clave idempotente, historial
del resultado original y transacción `BEGIN IMMEDIATE`.
La negativa de cualquiera impide considerar una nueva tirada.
El acuerdo de ambos **no** vuelve a lanzar dados por sí solo.

Con dos consentimientos se permite una **única** nueva transcripción
física en `declareLabPhysicalLeaderReroll()`: recibe solo las caras
declaradas, deriva del estado servidor el jugador, número de dados,
modalidad e identificador nuevo, y la conserva por separado.
La tirada previa, su impugnación y los dos votos **permanecen
inalterados**. La segunda transcripción continúa **pendiente de
confirmación por el adversario**. Nunca se convierte automáticamente
en resultado vigente ni elimina líderes.

La puerta de revisión sigue comunicando
`PHYSICAL_DISPUTED`, `disputeBlocksContinuation:true`,
`rerollAllowed:false`, `combatAuthorized:false` y
`combatResolved:false`, incluso si ambos votan o ya existe una
declaración nueva. Los eventos compartidos son mínimos, sin
caras, líder o ID de reserva; las operaciones están confinadas al
adaptador con doble opt-in de `CCRL`. No se modifica `CCWB`,
ni se añaden rutas HTTP.

Documentación: [votos bilaterales](62-consentimiento-bilateral-repeticion-dados.md)
y [segunda declaración](63-redeclaracion-fisica-consentida-lider.md).
Se importan blobs de #76 y #77, con firmas Git idénticas. Las
ramas fuente acreditan 61/61 y 84/84 pruebas nativas focalizadas;
**no equivalen a regresión conjunta de esta integración**.
El inventario conserva la suite especial de verificación de
`main`, ausente de las ramas antiguas, y pasa a **68 suites**.

## Revisión de una segunda declaración física de líder — consolidación #78

La operación interna `reviewLabPhysicalLeaderReroll()` permite que
el **defensor** confirme o impugne de forma independiente las caras de
la segunda declaración física, una vez registrada la impugnación
inicial y el consentimiento expreso de ambos participantes.
**Consentir repetir no equivale a aceptar el nuevo resultado.**

El estado persistido vincula mediante SHA-256 la declaración original,
la segunda declaración y el veredicto del otro jugador; mantiene
revisiones consecutivas, firma de idempotencia y una transacción
`BEGIN IMMEDIATE`. Ni la consulta ni los eventos públicos revelan
caras, datos del líder, identificadores privados o posibles bajas.
Los reintentos exactos recuperan el mismo resultado sin tirar dados.

La puerta distingue `PHYSICAL_REROLL_AWAITING_OPPONENT`,
`PHYSICAL_REROLL_CONFIRMED` y `PHYSICAL_REROLL_DISPUTED`.
**La impugnación original continúa registrada**, y aunque el
adversario confirme la nueva declaración siguen vigentes
`combatAuthorized:false`, `leaderCasualtyApplied:false`,
`combatResolved:false` y el bloqueo de continuación; no se
aplican efectos reglamentarios ni una tercera tirada automática.

La capacidad sigue siendo exclusiva de los fixtures CCRL con
doble opt-in, sin endpoints HTTP ni modificación del almacén CCWB.
[Revisión de segunda tirada física](64-revision-segunda-tirada-fisica.md).

El módulo, contrato, suite y adaptadores se importan con los mismos
blobs Git de #78. Se conserva la suite de auditoría que ya existe en
`main`, ausente de la rama histórica, y el inventario sube a
**69 suites**. La fuente documenta **110/110 pruebas nativas**
en batería local ampliada; la suite exacta de 14 casos del nuevo
archivo y la regresión global del árbol consolidado quedan pendientes.

## Preflight de impactos con revalidación de alcance, LOS y terreno — #81/#82

Nuevo módulo puro `ranged-hit-commit-preflight.mjs`: recibe una
instantánea fiable de turno, tablero y dados de previsualización
de Ancients, recalcula pérdidas y secuencia pendiente, y **repite**
los controles actuales de alcance, movimiento registrado, adyacencia
enemiga, línea de visión, terreno y cantidad oficial de dados.
El plan recién calculado debe coincidir exactamente con el plan
persistido y el tablero debe conservar su huella original.
Una preselección reglamentaria positiva **no** autoriza atacar.

El laboratorio CCRL añade el método **solo de lectura**
`preflightDirectHits()`. Lee la misma revisión SQLite bajo
`BEGIN IMMEDIATE`, comprueba sesión, propiedad de la reserva y
SHA-256 del `board_json`; no escribe bloques, turnos, eventos,
cartas, manos ni claves de idempotencia. Oculta las causas detalladas
del rechazo al llamador. El resultado devuelve siempre
`commitPermitted:false`, `attackAuthorized:false`,
`fullRulesValidated:false` y `boardMutated:false`.
No se incorpora esta consulta al servidor HTTP ni al almacén CCWB.

**Integración selectiva importante:** se conservó el
`sqlite-reservation-lab.mjs` de `main` y **solo** se añadió
el import, la nueva función y su exportación. No se sobrescribe
la corrección más reciente de reintentos de dados tras impactos
ficticios; la rama antigua #82 carecía de ella.
Los 12 casos SQLite adicionales se añaden al final de la suite
preexistente sin suprimir pruebas de fases posteriores.
Se importan el módulo y sus ocho pruebas originales con SHA Git
idénticos a #82. Inventario: **70 suites únicas**.

Documentación histórica:
[preflight de impactos](58-preflight-impactos-ancients.md) y
[revalidación postdisparo](59-revalidacion-posdisparo-snapshot.md).
Las ocho pruebas puras originales solo acreditaron ejecución en
un arnés V8 aislado; las pruebas SQLite nuevas y la regresión
consolidada todavía necesitan ejecución nativa completa.

## Cartas de sección ordinarias y diario reconstruible — integración #83/#84

Nuevo cribado puro `section-card-order-screen.mjs` de las nueve
cartas ordinarias de sección de *Ancients*: comprueba cantidades de
órdenes, identificadores, bando, líderes y posiciones **en el instante
de asignar órdenes**, a partir de una instantánea histórica del
servidor. No valida la autenticidad del mazo, geometría oficial de
sectores ni cartas especiales; siempre
`cardPlayAuthorized:false`, `ordersAuthorized:false`,
`attackAuthorized:false`. La lectura privada opcional
`previewSectionOrderProof()` en CCRL devuelve únicamente una
criba sanitizada y no modifica el tablero ni el servidor de partidas.

Se añade el **laboratorio independiente CCHL**: nuevo SQLite
`application_id=0x4343484c` separado de CCRL y CCWB, que mantiene
un diario reconstruible de reparto, juego de cartas, asignación de
órdenes y fin de turno **solo experimental**. Los comandos se
autentican por identidad del código servidor y usan `BEGIN IMMEDIATE`,
revisión e idempotencia. Antes de leer o escribir se reconstruye
la historia y se coteja con los eventos, comandos y estado
persistidos. La vista de cada jugador contiene **solo su propia
mano** y el número de cartas del adversario; los eventos privados
del diario, incluido el estado inicial, **nunca** deben enviarse a
ninguna ruta HTTP. `END_EXPERIMENTAL_TURN` omite el combate y no
se utilizará en partidas oficiales.

Se importan módulos y pruebas originales de #83 y #84,
manteniendo SHA Git; el cribado CCRL se añade de forma **selectiva**
sobre el código de `main` sin sobrescribir el preflight de #160 ni
la corrección de reintentos posterior a impactos del fixture.
Se conservan todas las pruebas existentes y se añaden cinco
casos SQLite de cribado de órdenes y **tres suites nuevas**:
inventario total **73 suites únicas**.

Documentación: [cartas y órdenes](60-cartas-seccion-ordenes-ancients.md)
y [diario privado CCHL](61-diario-cartas-seccion-ancients.md).
Las ramas fuente documentaron **19/19** pruebas de cribado y
**52/52** en la batería nativa conjunta de #83/#84.
No se atribuye una regresión global sobre este nuevo `main`.

## Puente experimental de cartas/órdenes CCWB y previsualización de movimientos — #85–#90

El diario privado de cartas de sección de #161 se enlaza al **esquema
CCWB v1 existente**, sin migraciones y **solo como modo de
laboratorio interno** excluyente de las partidas sintéticas.
Las manos, cartas, historial de comandos y claves permanecen en
`matches.private_state`; `game_events` publica únicamente
proyecciones sanitizadas. Se comprueban replay privado, firmas
versionadas e idempotencia del diario antes de servir datos o
aceptar órdenes, distinguiendo expresamente registros antiguos
`LEGACY_UNBOUND` con menores garantías.

La composición en `packages/sqlite-store/sqlite.mjs` deriva la
identidad de sesiones CCWB vivas y de su pertenencia al encuentro.
Para las mutaciones experimentales **revalida la sesión dentro de
`BEGIN IMMEDIATE`**, cerrando la ventana entre autenticación
previa y escritura. Las consultas privadas de movimiento usan
una instantánea WAL de lectura para ligar sesión, revisión y
diario. El despacho genérico responde
`SECTION_LAB_INTERNAL_ONLY` en ese modo; el despacho
experimental no tiene ruta HTTP. Las partidas sintéticas
preexistentes conservan su flujo habitual.

`staged-movement-preflight.mjs` compara la ruta candidata con
las órdenes registradas, el tablero/sector histórico y perfiles
de unidades y terreno **aportados por código servidor**, no por
el cliente. Devuelve siempre `movementAuthorized:false`,
`attackAuthorized:false` y `stateChanged:false`:
**no ejecuta movimiento ni ataque**, no valida cartas especiales,
sectores oficiales o escenarios completos.

Las funciones de inicialización del modo experimental,
`trustedSetup` y `precheckExperimentalSectionMovement`
**no deben conectarse al HTTP ni aceptar contexto de escenario
proporcionado por clientes**. El fichero SQLite es el principal
CCWB pero las funciones de laboratorio permanecen internas,
sin despliegue. Los eventos privados iniciales **no** deben
proyectarse a usuarios de otro bando.

Se importa exclusivamente el código de la **rama corregida #90**
(incorpora #85–#89), que ya incluye el guard de sesión en
transacción y protección de las claves de idempotencia.
Se omiten expresamente ficheros antiguos y ajenos al bloque
(HTTP, respaldo, PowerShell, inventarios heredados).
Conservadas las 73 suites previas y añadidas seis: **79 suites**,
todas previstas en el manifiesto canónico de main.

Documentos del bloque:
[puente CCWB](62-puente-ccwb-diario-cartas-ancients.md),
[sesión y membresía](67-autoridad-sesion-historial-seccion-ancients.md),
[idempotencia](68-vinculacion-idempotencia-diario-ancients.md),
[guardia transaccional](69-revalidacion-sesion-transaction-ccwb.md),
[preflight de movimiento](70-preflight-movimiento-ordenes-ancients.md)
y [lectura privada](71-previsualizacion-privada-movimiento-ancients.md).

Evidencia de fuente #90: **52/52** pruebas nativas PASS
para el filtro, adaptador y composición en Node 22.16.0.
Se conserva su SHA Git exacto, pero **no se ha ejecutado aún
la regresión conjunta de las 79 suites en este commit**.

## Cierre de vías HTTP/SSE y TOCTOU del diario de sección — SEC-001, #91–#93

**Corrección de seguridad necesaria después de conectar el modo
experimental al almacén CCWB en #162.** Una ruta HTTP genérica podía
llamar a `view(actor)` y construir la vista privada de la mano del
laboratorio `LAB_ONLY`; el flujo de eventos o una suscripción SSE
también podían entrar por la interfaz genérica sin una denegación
atómica del modo experimental. La ausencia de una ruta nueva del
laboratorio **no bastaba** para aislar sus datos.

La composición CCWB expone `viewForSession()` y
`publicEventsForSession()` que reúnen **sesión activa, pertenencia,
selección de modo y lectura** bajo una instantánea SQLite/WAL
consistente. Rechazan `SECTION_LAB_INTERNAL_ONLY` **antes de crear
proyecciones de manos**. El gateway y cada tick del stream SSE
utilizan estos contratos, y cierran o deniegan el stream al pasar
a modo privado. La lectura genérica de eventos también verifica el
modo en su propio snapshot; nunca devuelve objetos privados.

Las operaciones de partida, invitación, mazo sintético y comandos
genéricos **revalidan sesión/membresía bajo `BEGIN IMMEDIATE`**.
La inicialización y el despacho del mazo sintético comprueban en
la misma transacción que no exista `ancientsSectionHistoryLab`;
una fila mixta falla cerrada antes de proyectar manos. Esto impide
carreras entre la comprobación previa y la modificación de SQLite.

Se incorporan los **blobs de seguridad corregidos de #93**, que
incluyen los parches de #91 y #92, preservando todas las mejoras
anteriores de la interfaz y SSE (verificación de diferencia acotada)
y sin importar antiguos ficheros de navegador, backup o PowerShell.
Se añaden dos suites HTTP/SSE de aislamiento y se amplían suites
existentes de SQLite, gateway y mazo: **81 suites únicas** en
el inventario de `main`.

Documentación: [aislamiento HTTP](72-limite-http-laboratorio-ancients.md),
[exclusión del mazo sintético](73-exclusion-atomica-mazo-laboratorio.md)
y [lecturas SQLite/WAL atómicas](74-lecturas-publicas-snapshot-sqlite.md).
La fuente #91 documentó 54 casos SQLite y 10 HTTP focales,
con suites HTTP+SQLite reales pendientes; #93 verificó casos
focales y añadió comprobaciones integradas aún no ejecutadas.
**La regresión integral de 81 suites y pruebas nativas Windows del
nuevo commit siguen pendientes.** No se ha desplegado el laboratorio
ni se permite su acceso por rutas HTTP.

### Consolidación de la ruta SQLite (V38)

Ruta principal: API autenticada → composición SQLite → `sqlite-section-ccwb-bridge.mjs` → `applySectionHistoryLabCommand` → registro atómico de estado, evento público y firma de idempotencia → proyección privada. Los adaptadores de previsualización y propuestas V2 continúan aislados; no son una autoridad alternativa. Se sustituye la caché de un único prefijo por una caché LRU de hasta ocho partidas por conexión, con presupuesto total de cuatro millones de caracteres (4 Mi caracteres, no bytes). Se conserva la comparación íntegra de prefijos y la verificación de estado, eventos y firmas, así como la verificación posterior a una escritura nueva. Un reintento idempotente proyecta directamente el snapshot que acaba de verificar dentro de la misma transacción, sin repetir la lectura completa. Sin migración, cambio de versión de reglas ni eliminación de compatibilidad. Pendientes prueba SQLite nativa, medida de rendimiento y revisión de consumidores históricos antes de retirar adaptadores.

### Consolidación de adaptadores internos de movimiento

Los métodos `precheckExperimentalSectionMovement`, `precheckExperimentalSectionLeaderMovement` y `precheckExperimentalSectionMovementSequence` comparten ahora las normalizaciones de datos de `staged-sequence-request-snapshot.mjs`. La copia estable y congelada se obtiene antes de entrar en la lectura SQLite; la sesión, pertenencia y replay se verifican dentro de la misma lectura como antes. Se rechazan accessors, propiedades adicionales incluso simbólicas y arrays dispersos; no se ejecutan getters ordinarios. No hay cambio en comandos públicos, reglas o diarios. Los adaptadores de propuestas V2 y de pruebas aisladas CCRL mantienen consumidores internos: no se retiran hasta completar el grafo de dependencias y la regresión. Inventario parcial: el puente de sección importa las previsualizaciones y el ciclo de vida de propuestas V2, y la composición SQLite ofrece métodos internos que las utilizan. Las fixtures CCRL emplean una base distinta de CCWB. La existencia de pruebas de una fixture no demuestra que sea necesaria para el juego actual.

### Retirada del laboratorio de combate CCRL (30/11/2026)

Se retira del árbol candidato un conjunto de 16 módulos y 17 suites que implementaban una base SQLite de pruebas independiente (identificador de aplicación CCRL), preadmisión de disparos, efectos directos y acuerdo/repetición de dados de líder en fixtures. No es el diario CCWB que utiliza el navegador y no se modifica ninguna base de datos existente ni su esquema. Evidencia: búsqueda de las 16 referencias de módulo en main (resultados completos) y cotejo SHA de ambos árboles Git completos; revisión textual de los módulos, pruebas y scripts cambiados en la rama candidata. No se hallaron consumidores externos al conjunto retirado salvo el manifiesto de suites, que se actualiza. Se conservan las primitivas reglamentarias compartidas, los tests de dados, pérdidas y secuencias, las pruebas del diario de sección, SQLite CCWB, autenticación, aislamiento HTTP/SSE y replay. El manifiesto pasa de 92 a 75 suites y coincide exactamente con los archivos de pruebas restantes en el árbol previsto.

Reducción por bytes de blobs: implementación 101306; pruebas 188131; total 289437. No equivale a líneas ni a número de aserciones. Los archivos retirados y su documentación histórica siguen recuperables en el commit anterior [`25a949c`](https://github.com/PedroBlanco/command-colors/tree/25a949c073c297cdf919e2b3aab40189e7a55632) y sus antecesores; no se reescribe el historial. No se ofrece migración de fixtures CCRL a partidas CCWB. RF-09 sigue pendiente de completar para dados físicos auxiliares (p. ej. comprobaciones de líder): el diario actual admite declaraciones de combate principales, pero las comprobaciones auxiliares utilizan azar del servidor. La retirada no debe interpretarse como certificación de esa funcionalidad ni como eliminación del requisito. Recuperar las ideas del experimento si son útiles, integrándolas en el único diario autoritativo, no creando otra autoridad SQLite. Pendiente regresión nativa completa.

Módulos retirados:
- `packages/ancients-rules/sqlite-reservation-lab.mjs`
- `packages/ancients-rules/sqlite-guarded-reservation.mjs`
- `packages/ancients-rules/sqlite-lab-direct-hit-adapter.mjs`
- `packages/ancients-rules/sqlite-lab-direct-hit-commit.mjs`
- `packages/ancients-rules/sqlite-leader-after-hit-fixture.mjs`
- `packages/ancients-rules/lab-direct-hit-effect.mjs`
- `packages/ancients-rules/ranged-block-snapshot.mjs`
- `packages/ancients-rules/ranged-hit-commit-preflight.mjs`
- `packages/ancients-rules/lab-leader-dice-gate.mjs`
- `packages/ancients-rules/lab-leader-reroll-attempt-contract.mjs`
- `packages/ancients-rules/lab-leader-reroll-consent.mjs`
- `packages/ancients-rules/lab-leader-reroll-review-state.mjs`
- `packages/ancients-rules/lab-physical-leader-agreement.mjs`
- `packages/ancients-rules/lab-physical-leader-reroll-attempt.mjs`
- `packages/ancients-rules/lab-physical-leader-reroll-review.mjs`
- `packages/ancients-rules/lab-reroll-consent-state.mjs`

Suites retiradas:
- `packages/ancients-rules/sqlite-reservation-lab.test.mjs`
- `packages/ancients-rules/sqlite-guarded-reservation.test.mjs`
- `packages/ancients-rules/sqlite-dice-staging.test.mjs`
- `packages/ancients-rules/sqlite-lab-direct-hit-adapter.test.mjs`
- `packages/ancients-rules/sqlite-lab-direct-hit-commit.test.mjs`
- `packages/ancients-rules/sqlite-leader-after-hit-fixture.test.mjs`
- `packages/ancients-rules/sqlite-leader-after-hit-adapter.test.mjs`
- `packages/ancients-rules/sqlite-official-dice-preview.test.mjs`
- `packages/ancients-rules/sqlite-block-loss-preview.test.mjs`
- `packages/ancients-rules/sqlite-physical-leader-agreement-adapter.test.mjs`
- `packages/ancients-rules/lab-direct-hit-effect.test.mjs`
- `packages/ancients-rules/ranged-hit-commit-preflight.test.mjs`
- `packages/ancients-rules/lab-leader-dice-gate.test.mjs`
- `packages/ancients-rules/lab-leader-reroll-consent.test.mjs`
- `packages/ancients-rules/lab-physical-leader-agreement.test.mjs`
- `packages/ancients-rules/lab-physical-leader-reroll-attempt.test.mjs`
- `packages/ancients-rules/lab-physical-leader-reroll-review.test.mjs`


## V56 — Consolidación de las previsualizaciones privadas CCWB

Las cuatro entradas internas de lectura de la composición SQLite comparten `readSectionPreview`: normalización previa, snapshot WAL, resolución de sesión y pertenencia, y comprobación de diario inicializado. Conservan sus códigos de error y las peticiones específicas. Las cinco operaciones del puente que previsualizan o preparan una propuesta V2 reutilizan `withVerifiedPreview`: comprueba el bando y verifica el replay antes de proyectar, sin introducir una transacción adicional. Las operaciones de escritura conservan sus propios bloqueos y guardias; ninguna previsualización autoriza una acción ni gana acceso HTTP. Se mantienen los módulos V2 con consumidores internos y su compatibilidad histórica; no se elimina un adaptador solo porque el navegador no lo utilice. Comparación de comportamiento antiguo/nuevo: 48 casos aislados V8 con dependencias simuladas, resultados y secuencia de llamadas idénticos (incluida denegación, rollback simulado y errores de replay). No son pruebas SQLite reales; regresión nativa pendiente. Sin nuevas suites ni cambios de esquema.


## V57 — Consolidación del candidato de integración

Base V45 de #187: `8448f1765388bc6bc602aeb8a8145f91381e80f7`. Candidato funcional V56: `5f41b19ca3fc5987c45f4c08033a57e762ebe80f`, 25 commits por delante de V45, sin divergencia; 356 por delante de main `1b32dcf33c3af6c646218380ed6c43a5d7d9e0aa`. Cadena V46–V56: #189–#195, #197–#200. #196 ya estaba cerrada como alternativa. V57 actualiza documentación del candidato, sin alterar código ejecutable, reglas persistidas ni esquema. Inventario completo del árbol V56: 75 archivos .test.mjs y 75 entradas de manifiesto; cero duplicados, ausentes o no inventariados. La descarga Git directa sigue bloqueada por DNS; no hay resultado TAP integral del candidato. Las pruebas aisladas de cada PR no equivalen a regresión nativa y no deben sumarse como una única batería. Las PR antiguas #186, #181, #142, #126, #111, #108, #104, #101, #95, #79 y #27 presentan divergencia de ascendencia respecto al candidato; no se integran automáticamente ni se presume equivalencia de contenido. Mantener el candidato en borrador, sin modificar main, hasta superar validaciones nativas, escenarios, seguridad y aceptación.


## V63 — Endurecimiento de transporte y privacidad SSE

Ambos flujos SSE cierran la conexión cuando `write()` indica contrapresión, en vez de seguir acumulando avisos. El cliente recupera la revisión duradera al reconectar. El SSE genérico rechaza revisiones negativas y proyecciones con bando explícitamente ajeno; si solo hay adaptador histórico por actor, vuelve a comprobar sesión y pertenencia después de la búsqueda asíncrona del almacén. El flujo Ancients sigue exigiendo su vista autenticada en SQLite y no publica manos ni estado. El gateway exige que el tipo de comando Ancients sea cadena y destruye respuestas rotas si las cabeceras ya se enviaron. Se conserva el límite global de 16 flujos; sin rutas, dependencias o esquemas nuevos. No sustituye una auditoría de seguridad de producción. Pendiente regresión integral y prueba HTTP real.


## V64 — Preparación de RC1 (15/12/2026)

#187 avanzó de V57 a V63 por fast-forward: 12 commits, 16 archivos, main intacta. #201 reconocida como fusionada por GitHub; #202–#206 cerradas por ascendencia comprobada (0 commits exclusivos), no como fusiones independientes. Ramas conservadas. Las otras 42 PR inicialmente abiertas presentan divergencia respecto a V63; no se presume equivalencia de contenido ni se cierran. V64 (#207) habilita `CCW_ANCIENTS_EXPECT_BASE_15=1` para rechazar un lote incompleto antes de SQLite, usando el mismo catálogo auditado que el servidor empleará. No cambia reglas, comandos, esquema ni diarios. Módulo de identidad/configuración: prueba nativa focal 12/12, Node 22.16.0, blob Git `ba616a4518108fcaed967937d6ffc59e67607d86`, TAP SHA-256 `461c2ef4b4c3abee854327f8329938f6a1cf9fa306cd6f19b16aba036d74e9f1`. Metadatos sintéticos, sin motor ni SQLite. Pruebas reales de importador/lanzador pendientes. 75 suites, sin añadir suites. #93 cerrada; SEC-001 se sigue en #94 (abierta). #97, #20 y #21 abiertas.

### Puertas de aceptación de RC1 (pendientes de evidencia)

| Puerta | Evidencia exigida |
|---|---|
| Árbol reproducible | SHA exacto; inventario sin discrepancias; 75 suites nativas, sin fallos y skips justificados; log TAP y SHA-256. |
| Escenarios | Lote privado de 15 IDs oficiales, auditoría inicial y cotejo con edición y reglas especiales; sin publicar contenido licenciado. |
| Partida completa | Dos actores autenticados desde invitación e inicialización hasta victoria; cartas, órdenes, movimiento, combate, reacciones, fin de turno y resultado. Ambos modos de dados y excepciones representativas. |
| Persistencia | Reapertura, revisión monotónica, replay e idempotencia; concurrencia real y restauración desde copia en SQLite. |
| Seguridad (#94, #97) | HTTP/SSE/SQLite reales; aislamiento de manos, pertenencia, revocación, no exposición de rutas experimentales y rechazo de comandos ilegales. |
| Rectificaciones (#20) | Alcance de compensación y consenso documentado; impedir reversión unilateral de información revelada o azar. Las operaciones no soportadas se deniegan sin alterar partida. |
| Interfaz | Flujo completo escritorio/móvil, recuperación de conexión y controles de actor/fase. |
| Operación | Distinguir RC local de despliegue. Antes de Internet: lanzador no experimental, identidad real, HTTPS, operación, backup y recuperación verificados. No publicar el laboratorio loopback. |

DNS impide descargar el árbol completo o ZIP en el contenedor. No se dispone de los 15 JSON privados. No declarar RC1 aceptada, fusionar main ni desplegar mientras falten evidencias. No iniciar Napoleonics. No se pide validación interactiva al usuario en esta etapa.


## V65 — Protección de proyecciones genéricas y reapertura de partida finalizada

Recuperación selectiva de la protección pendiente de #104 (no se fusiona su rama divergente): las denegaciones 401/404 prevalecen frente al marcador LAB_ONLY, las mutaciones con denegaciones de sesión, pertenencia o modo no serializan vistas y las vistas genéricas deben corresponder tanto a la partida como al bando autenticado. Se conserva la proyección propia para errores de juego como STALE_REVISION. No cambia el diario ni la aceptación de comandos reglamentarios. Se amplían dos suites existentes: HTTP con adaptadores erróneos y recorrido de reservas/salida/victoria con cierre de la conexión SQLite y reapertura real, sin reutilizar la composición inicial. No es una partida completa de combate ni validación del navegador. Las suites integrales aún no se han ejecutado. SEC-001 (#94) sigue abierto.

Validación focal V65: Node.js 22.16.0 nativo, 26/26 casos del blob exacto `2b674f566cbba5cadff275682488e0eb90fbb7f0` (clasificador de respuestas, sin transporte ni SQLite), TAP SHA-256 `9e2c6aa8fae6be0aac9781777f488734fb4ce968db6fa58672c591a4b8f2cca3`. El caso de victoria ahora comienza con creación, invitación y aceptación a través de HTTP con cookies; verifica tercero no autorizado antes y después de reapertura. Configuración original determinista, victoria por salida, sin afirmar cobertura de combate ni ejecución de esa suite. El DNS sigue impidiendo el checkout integral. Inventario 75 suites.


## V66 — Partida de combate y apagado del laboratorio

Se amplía la suite HTTP/SQLite existente con una configuración ORIGINAL de geometría oficial, mazo inicial determinista solo en la prueba, dos actores autenticados y un tercero no autorizado. Recorre invitación, acuerdo bilateral de dados físicos, turno de B, movimiento de A, combate cuerpo a cuerpo, decisión de primer golpe, defensa por battle back, rechazo/repetición de una declaración letal, victoria del defensor, reapertura de SQLite, reintento idempotente y denegación de comandos posteriores. Las proyecciones privadas y el historial público se comparan en ambos lados. Se reutiliza el cliente de prueba HTTP del caso de reservas; no se añade una suite. Prueba preparada, no ejecutada aún: no certificar reglas, navegador ni lote comercial.

Corrección operativa: el lanzador loopback cierra las conexiones SSE de revisión al detenerse, sin abortar las solicitudes HTTP ordinarias en curso. El gateway evita iniciar una suscripción si la respuesta se cerró durante una búsqueda asíncrona de almacén. No cambia el diario, el protocolo de combate ni el esquema SQLite. Se requiere comprobación nativa del lanzador y de la suite HTTP. DNS de github.com continúa fallando en el entorno de ejecución.

Validación focal ejecutada V66: Node 22.16.0, 2/2 casos sobre el lanzador exacto `f6a00937daec0aa16d30ce2d4de0e185f3ba48e2` (hash Git comprobado) con sockets HTTP reales y dobles de gateway, catálogo y composición. SIGINT y SIGTERM cierran ambas rutas SSE, permiten completar una solicitud ordinaria en curso y cierran la composición simulada. TAP SHA-256 `5414f705c0ca7fe160462106eed282d27af30d495a772b4b114514829e187bab`. No es integración con el gateway/SQLite real. Se amplía la prueba existente del lanzador para mantener una suscripción SSE abierta hasta el cierre por señal en POSIX; en Windows child.kill no simula la entrega de SIGTERM, por lo que allí sigue verificándose reapertura, no el manejador de señal. El recorrido de combate y las dos suites integrales siguen pendientes de ejecución.


## V67 — Regresión nativa y recuperación del historial (16/12/2026)

Se recuperó el acceso Git HTTPS de lectura con la CA de confianza suministrada al entorno (`git -c http.sslCAInfo="$SSL_CERT_FILE" clone …`; configuración local `http.sslCAInfo` en el checkout, sin desactivar TLS). Ya no se depende de reconstrucciones parciales para ejecutar pruebas; la publicación se realiza por el conector GitHub cuando Git HTTPS solicita credenciales. La primera batería sobre el árbol V66 `9a2f9ed7dec993055349beda14929b52ec52b508` detectó 33 fallos: 1112/1145, 75 suites, Node.js 24.24.0, SQLite nativo y HTTP/SSE reales, TAP SHA-256 `ca2a8e8b557983fe447f3d59ad829a1aeebf9715cdf18b0af5188d1d97ee7801`.

La revisión encontró un defecto real: los cinco eventos de preparación de combate heredaban el discriminante del plan (`RANGED_PREVIEW`/`CLOSE_PREVIEW`) en vez del tipo de evento. V67 conserva los tipos de evento canónicos al escribir; el verificador SQLite admite exclusivamente la serialización anterior exacta de esos cinco tipos, manteniendo el cotejo de todos los campos, claves y secuencias. Los eventos antiguos permanecen intactos y se muestran con el título correspondiente, incluido primer golpe, contraataque y combate adicional. Se comprueba reapertura con evento legado, reintento idempotente y detección de alteración del tipo o dados. Se corrigen pruebas obsoletas de terreno, elección bilateral de dados y DOM simulado, sin retirar casos ni ampliar el manifiesto.

**Regresión confirmada:** sobre el árbol Git `3ca34a4b93e71b65a33b5280dca972d1a4c42985` (commit local `a644276f73962f27218617444d47e7a438e152f8`, commit publicado equivalente `ca82c95f17d597d7e392b13bbc874db488eef284`), `node scripts/run-test-suite.mjs --log=.local-data/regression/v67-20261216.tap`, Linux, Node.js 24.24.0: 75 suites, 1145/1145 PASS, 0 FAIL, 0 SKIP, salida 0, 36,7 s; SHA-256 `38373ebd00f8e98b1dd41770499709b9620343c08e9049926eac6afbeb271bdd`. Incluye los recorridos reales HTTP/SQLite de V65–V66, cierre de SSE, privacidad, replay y victoria. No equivale a aceptación visual, validación Windows o auditoría de seguridad de producción. Lote privado de escenarios aún no instalado ni cotejado; mantener candidato pre-RC1 y main intacta. Las 42 PR divergentes antiguas no se cierran sin verificar equivalencia funcional, aunque el trabajo activo V64–V67 puede consolidarse por ascendencia exacta sobre #187.


## V68 — Administración local y recuperación de credenciales (16/12/2026)

Se elimina la necesidad de borrar una base de pruebas cuando se pierden las credenciales: el operador de confianza puede listar identificadores, crear cuentas, resetear contraseñas y revocar sesiones mediante `scripts/sqlite-maintenance.mjs account-list|account-create|account-reset|account-revoke`. Alta y recuperación generan contraseñas aleatorias de 24 bytes, mostradas únicamente tras la operación exitosa; no se pasan por argv ni se guardan en archivos. El reset actualiza sal/hash y elimina sesiones en una transacción SQLite, conservando el ID y las partidas; la revocación por sí sola no cambia la contraseña. La comparación posterior al KDF del inicio de sesión se efectúa bajo bloqueo de escritor para impedir crear sesiones con una credencial invalidada concurrentemente. El mantenimiento exige una base regular ya inicializada con esquema v1 y no permite crear una base vacía; no hay rutas web administrativas ni cambio de esquema. Se conserva el límite loopback y el uso de datos ficticios. El procedimiento de recuperación sustituye al anterior borrado de la base en README y docs/17.

Prueba focal nativa: 32/32 (lifecycle, SQLite y lanzador real), SHA-256 `7469334a28c8a00918170439e49ea1e61f32423e9292b0628acd0e7de0a76eb8`. En la prueba del lanzador, el segundo proceso de mantenimiento crea un tercero, lo revoca, restablece la contraseña de B y comprueba vía HTTP la denegación de cookie y contraseña anteriores, el acceso nuevo con el mismo bando, la mano y revisión intactas y el acceso de A no afectado. Incluye una comprobación determinista de login concurrente a cambio de credenciales. No añade suites; añade un único caso y extiende dos existentes.

**Regresión completa:** árbol Git probado `429cf59df7ae67fb52778be5f81b6238bf5b77a5` (commit local `0066564cf0d858c6e936d1bdcc32583a34724c99`, commit equivalente en GitHub `8177cc472eeef0c3bcbcee5c458bc814e59ee148`), `node scripts/run-test-suite.mjs --log=.local-data/regression/v68-20261216.tap`, Linux, Node.js 24.24.0, 75 suites, 1146/1146 PASS, 0 FAIL, 0 SKIP, salida 0, 36,2 s. TAP SHA-256 `e9206233d0ccd5e614c523f0b7c36e22792c11fb07be128e26781961c69af93f`. No es validación Windows, navegador físico ni seguridad de producción. Mantener pre-RC1; main intacta y sin cambios del motor de reglas o del lote privado.


## V69 — Arranque y comprobación previa del candidato local (16/12/2026)

El lanzador incorpora `--ancients`, `--candidate`, `--scenarios DIR`, `--db FILE`, `--port PORT`, `--check` y `--help`; mantiene argumento posicional y variables de entorno anteriores. `--candidate` implica modo Ancients y puerta estricta de los 15 identificadores básicos; `--scenarios` activa el modo local sin certificar reglas. Las opciones explícitas de ruta y puerto prevalecen sobre el entorno, pero no permiten desactivar el requisito estricto configurado. Se rechazan opciones desconocidas, repetidas, incompatibles o incompletas antes de abrir un listener. `--check` usa el mismo cargador de catálogo que el arranque, comprueba el esquema de una base presente en solo lectura e informa si se crearían cuentas; no crea SQLite, cuentas, sesiones ni listener. No prueba disponibilidad del puerto (el diagnóstico existente lo hace) ni acredita el lote privado. El lanzador real reserva loopback antes de crear SQLite, valida catálogo y esquema, y admite aprovisionamiento inicial sobre archivo vacío. Se rechazan archivos no regulares y esquemas ajenos. El acceso sigue limitado a 127.0.0.1; no se añade HTTP administrativo, no se modifica el motor o esquema ni se incorporan datos de escenarios publicados.

Regresión nativa sobre el árbol Git `96b79cc626ec7d465b89ddd508ec3fdad34f4fb9` (commit local `9d54a6942c211bdead2e4484227c542313e9c6c8`, equivalente GitHub `0adb0feba8a81327d105e208486d8b164b8ce855`): 75 suites, 1147/1147 PASS, 0 FAIL, 0 SKIP, salida 0, 35,8 s, Linux Node.js 24.24.0, TAP SHA-256 `4f8cc72204de18f11ea3bbcfa4bb918d08fad4444b583ddc5daa129ed529be33`. Se extiende el arranque real con opciones y preflight de SQLite activo, persistencia, recuperación y cierre; una prueba adicional verifica ayuda, precedencia, rechazo de opciones/lote incompletos y no creación de base. La prueba no acredita un arranque con el lote privado de 15 ni Windows/navegador físico. La rama sigue en pre-RC1; main intacta.

## V70 — Navegación entre partidas guardadas (16/12/2026)

Mis partidas permite navegar por páginas de hasta 100 partidas, de creación más reciente a más antigua, y abrir una partida de cualquier página. El contrato de GET /api/matches conserva la primera página y añade el parámetro opcional before (UUID de la última partida de la página anterior) y nextCursor solo cuando existen más resultados. SQLite verifica sesión y pertenencia al cursor en la misma instantánea; un cursor ajeno o inexistente devuelve el mismo 404. La consulta no selecciona estado privado ni credenciales; el gateway valida la página y proyecta solo sus metadatos de pertenencia. El adaptador en memoria mantiene el mismo contrato. La interfaz invalida solicitudes superpuestas y elimina la navegación y selección al cambiar de cuenta o cerrar sesión. Una partida creada entre páginas no desplaza la continuación hacia atrás. La lista sigue reflejando el estado de la sala, no el resultado del juego. No se toca el esquema ni se eliminan partidas.

Regresión nativa del árbol `244d491fadfbc7cb930a51849c8869018bd5ed92` (commit equivalente `5cce85024346c8e90ec1f755f12fc461c3cdcf9e`): 75 suites, 1.150/1.150 PASS, 0 FAIL, 0 SKIP, salida 0, 34,7 s; Linux Node.js 24.24.0, TAP SHA-256 `5979760ca6fc1c89d8d535bacbf22fb95b5f573ab6474c76d38734aab7c9ba75`. Tres casos nuevos en suites existentes (adaptador en memoria, HTTP/SQLite real con reapertura y navegador simulado). Sigue pendiente la aceptación visual/móvil, el lote privado de escenarios, las rectificaciones consensuadas y la revisión de producción. Sin cambios en main ni despliegue. Integración pre-RC1.

## V71 — Sincronización del invitado al comenzar la partida

Al inicializar la partida, el servidor cierra el canal genérico. El invitado en sala preparada vuelve a consultar su vista autorizada al perder ese canal, al volver a la pestaña y cada 12 segundos mientras esté visible. Al detectar la partida activa, el cliente cambia al canal privado. Se mantienen los controles de sesión y pertenencia y se descartan avisos de la suscripción anterior.

La nueva prueba reprodujo el bloqueo en V70. V71 superó las 75 suites con 1.151 pruebas correctas en Node 24 sobre Linux. Se comprobó además la transición con dos sesiones HTTP, cierre SSE real, SQLite y DOM simulado. Falta la validación visual en navegadores de escritorio y móvil.

## V72 — Rectificación por acuerdo al cerrar el movimiento

En las partidas nuevas con rectificación de movimientos habilitada se puede solicitar deshacer el último movimiento ordinario inmediatamente después de cerrar la fase. Solo se conserva la opción si el movimiento era reversible y el cierre no tuvo efectos adicionales. Cualquier acción posterior aceptada consume la opción. Las partidas antiguas conservan el comportamiento registrado en su estado inicial.

Durante la solicitud, el rival puede aceptar o rechazar y el solicitante puede retirarla. La partida espera hasta que se tome una decisión. Aceptar restaura la situación previa al movimiento y reabre la fase. Rechazar o retirar conserva el movimiento y el cierre. El historial público registra las decisiones y la revisión afectada. La copia previa se mantiene privada. No permite repetir azar, recuperar cartas reveladas ni deshacer combates.

Regresión de 75 suites en Linux con Node 24.24.0, 1.152 pruebas superadas y ninguna omitida. Comprobados el acuerdo tras reabrir SQLite, los reintentos, las revisiones desactualizadas, la reproducción del historial y los controles en interfaz simulada. Quedan fuera de esta entrega la rectificación general de otros tipos de acción y la aceptación visual con dos navegadores.

## V73 — Recuperación de partidas tras desconexiones

Si la comprobación de identidad falla temporalmente, se ocultan los datos privados. La pestaña conserva en memoria el identificador de la partida y el nombre de usuario para recuperarla. Durante un máximo de cuatro minutos, con la pestaña visible, se reintenta cada doce segundos y al recuperar la conexión o volver a la pestaña. Solo se vuelve a consultar la partida si el servidor confirma la misma cuenta. No se reenvían acciones. Si caduca el plazo, hay que volver a identificarse y abrir la partida.

Se probaron dos partidas sintéticas hasta la victoria. En una se reinició el servidor y se reabrió SQLite durante una rectificación, una decisión defensiva y una disputa de dados. Se comprobó la vista de ambos participantes y el rechazo de un tercero. La recuperación de la interfaz se probó con un navegador simulado. Sigue pendiente la validación visual con dos navegadores reales.
