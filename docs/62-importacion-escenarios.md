# Importación de escenarios de Ancients (formato 1)

## Alcance

Un único formato de datos, con procedencia `OFFICIAL`, `COMMUNITY` u `ORIGINAL`. La etiqueta de procedencia es informativa, no certifica una licencia ni el cumplimiento de todas las reglas. Por ahora la administración importa archivos locales de confianza antes de arrancar; no existe subida desde el navegador ni edición por jugadores. Los escenarios incorporados al repositorio son originales. No se distribuye material gráfico ni texto de los escenarios publicados.

## Uso en PowerShell (laboratorio, no Internet)

Los tres escenarios integrados siguen disponibles sin configurar nada. Para comprobar un archivo externo original en una futura sesión de validación:

```powershell
New-Item -ItemType Directory -Force .local-data/scenarios | Out-Null
Copy-Item scenarios/examples/ford-example-v1.json .local-data/scenarios/
node scripts/browser-lab.mjs --scenarios .local-data/scenarios --check
node scripts/browser-lab.mjs --scenarios .local-data/scenarios
```

El directorio debe existir. Solo se leen archivos JSON regulares, no enlaces simbólicos, hasta 500 archivos y 256 KiB por archivo. El cargador falla antes de inicializar SQLite si un documento es inválido, contiene un identificador repetido, excede el límite o intenta usar una geometría no soportada. Reiniciar para incorporar cambios. Usar un ID nuevo al editar un escenario ya utilizado. El directorio `.local-data` está excluido de Git.

El propietario de una sala lista selecciona el escenario; el navegador envía únicamente su ID. La instantánea inicial guarda configuración, procedencia y facciones; cambiar o retirar el fichero no invalida una partida existente.

## Contrato JSON v1

Ejemplo completo: [ford-example-v1.json](../scenarios/examples/ford-example-v1.json).

| Campo | Formato |
|---|---|
| schemaVersion | 1 |
| geometry | LAB_ODD_Q_13X9 (diarios antiguos); OFFICIAL_ODD_R_113 (tablero físico, filas alternas) |
| id | identificador único versionado en minúsculas, p. ej. my-battle-v1, máximo 64 caracteres |
| title | nombre, hasta 120 caracteres |
| deckId | ancients-base-2009 |
| provenance | objeto kind (OFFICIAL, COMMUNITY u ORIGINAL) y source (referencia o autor, hasta 500 caracteres) |
| factions | nombres A y B, hasta 80 caracteres cada uno |
| startingSide | A o B |
| handSizes | objeto A/B, enteros de 1 a 20 |
| victoryTargets | objeto A/B, objetivos válidos para el motor |
| units | lista de objetos id, side, col, row, type; al menos una unidad por bando |
| leaders | lista de objetos id, side, col, row |
| terrain | lista de objetos col, row, kind; RAMPART admite la orientación validada por el motor |
| sectorCells | mapa de las 117 o 113 coordenadas col,row (base cero), según geometry, a uno o dos sectores adyacentes LEFT, CENTER, RIGHT; para geometría oficial usar officialSectorCells() |
| objectives | lista opcional de objetos id, side, mode, cells, minUnits, banners; omitir si no hay objetivos especiales |
| specialRules | objeto opcional con listas sacredBand y handGrowth, y campos opcionales leaderLoss, unitExit y reserve; solo excepciones implementadas |

Solo se admiten campos conocidos. Se comprueba la configuración con el inicializador real del diario, incluyendo tipos, coordenadas, ocupación, líderes, sectores, cartas y objetivos. No se admiten funciones, flags de motor, cartas arbitrarias ni reglas sin soporte. Las salidas puntuables y reservas solo se admiten con las excepciones declarativas descritas a continuación. No omitir o simular una regla especial para hacer pasar un escenario oficial como compatible.

## Excepciones declarativas (juego base)

`specialRules` permite identificar unidades de infantería pesada con la capacidad de Banda Sagrada y definir aumentos permanentes de la mano de mando. No depende del nombre de la batalla. Ejemplo de sintaxis original:

```json
{
  "sacredBand": ["elite1"],
  "handGrowth": [
    {"id":"turn1","side":"A","trigger":"OWN_TURN_END","threshold":1,"cards":1},
    {"id":"turn2","side":"A","trigger":"OWN_TURN_END","threshold":2,"cards":1},
    {"id":"reward","side":"B","trigger":"CASUALTY_BANNERS","threshold":3,"cards":2}
  ]
}
```

El campo `sacredBand` contiene identificadores de unidades de infantería pesada presentes al inicio. Suma aciertos por símbolo de líder en cuerpo a cuerpo aunque no haya líder próximo y permite ignorar una bandera adicional. El rasgo se muestra en el tablero y persiste hasta la eliminación. No se aplica al fuego a distancia. Para el segundo caso, OWN_TURN_END cuenta turnos propios terminados y roba las cartas extra tras el robo ordinario; CASUALTY_BANNERS cuenta medallas por bajas de unidades o líderes y concede la recompensa al confirmar la resolución que alcanza el umbral. No incluye medallas territoriales. No se roba si la partida ya terminó. Cada recompensa se registra una sola vez. Los eventos públicos solo revelan la cantidad, nunca la identidad de las cartas nuevas. Se conserva el máximo de 20 cartas por bando y se reserva al menos una carta fuera de las manos. Las partidas anteriores no adquieren excepciones retroactivamente.

Fuentes de requisitos: [Crimissos](https://www.commandsandcolors.net/ancients/scenario-list/sicilian-wars-600-265-bc/002-crimissos-river-341-bc.html), [Lago Trasimeno](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/006-lake-trasimenus-217-bc.html), [Beneventum II](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/009-2nd-beneventum-214-bc.html). Para Trasimeno se admiten LAKE y STEEP_HILL: ambos infranqueables; el lago no bloquea la línea de visión, conforme a la regla de costa; la colina escarpada la bloquea (interpretación conservadora de elevación, a validar). Para Trebbia se admite el mecanismo de reserva descrito más abajo. No se certifica una batalla solo por disponer de una excepción.

### Victoria por pérdida de un líder designado

El objeto `specialRules` admite adicionalmente `leaderLoss`, una lista de objetos `{leaderId,winner,mode}`. El líder debe estar presente al comenzar la partida y pertenecer al adversario del vencedor configurado. ELIMINATED exige una baja registrada; REMOVED considera también la evasión fuera del tablero. Al cumplirse la condición, termina inmediatamente la partida con motivo DESIGNATED_LEADER_LOST, sin modificar artificialmente las medallas. Si dos condiciones decisivas se cumplen simultáneamente, el resultado es empate. La interfaz indica el motivo de victoria. La ausencia de este campo conserva las reglas antiguas. Fuente: [Castulo](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/010-castulo-211-bc.html), que establece victoria cartaginesa si se pierde Escipión. Interpretar "perdido" como REMOVED (también evacuación sin baja) es una decisión provisional; contrastar con una aclaración específica. Se ha habilitado el mecanismo de salida puntuable de unidades desde el borde enemigo en centro o derecha romana.

### Salida ordenada y reservas fuera del tablero

- `specialRules.unitExit`: objeto `{side,sectors,banners}`. Los sectores son relativos al jugador. La unidad debe recibir orden, no haber agotado su movimiento y disponer de un paso para salir del borde enemigo; la ruta interna se valida antes de la salida. Se admite ruta vacía si ya está en el borde y puede moverse. El servidor elimina la unidad del tablero sin registrarla como baja del enemigo, suma las medallas configuradas y comprueba la victoria inmediatamente. En el navegador se selecciona la unidad, se traza la ruta hasta el borde y se pulsa «Salir por borde enemigo». El líder adjunto sale con la unidad, sin medalla adicional; si es el líder decisivo, se aplica leaderLoss. Esta interpretación y los casos de salida durante un avance de ímpetu quedan pendientes de contraste reglamentario.
- `specialRules.reserve`: objeto `{side,units:[{id,type},...],leaderId}`. En la versión actual admite exactamente una caballería media, dos guerreros y un líder, como en Trebbia. Las piezas no están inicialmente en el tablero. Tras el primer turno propio, al jugar una carta de liderazgo real puede sustituirse la orden habitual por desplegar las tres unidades en hexágonos libres distintos del borde enemigo del sector de la carta (o del sector elegido con Leadership Any Section). El líder acompaña a la unidad elegida. Se considera consumido un paso de movimiento; la caballería puede continuar hasta dos hexágonos y los guerreros uno si satisfacen la obligación de combate. Las restricciones del terreno siguen vigentes. Las retiradas de los refuerzos siguen la dirección del bando de origen. Se conserva el registro de la entrada para impedir repetirla. La interfaz presenta el sector, las columnas posibles y la elección de líder. No se admiten reservas arbitrarias ni se interpretan scripts del escenario.

Los comandos EXIT_SCENARIO_UNIT y DEPLOY_SCENARIO_RESERVE son transacciones del diario experimental, sujetos a actor autenticado, revisión, idempotencia y validaciones del servidor. No hay nuevas rutas HTTP. Fuentes: [Castulo](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/010-castulo-211-bc.html) y [Trebbia](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/005-trebbia-218-bc.html); diagramas GMT, parte 2 p. 5 y parte 1 p. 6.

## Tablero físico: geometría versionada

La página 2 del [libro oficial de escenarios de GMT (2006)](https://www.gmtgames.com/cca/CCScenarioBook0906.pdf) muestra el tablero real: nueve filas alternas de 13 y 12 celdas, 113 hexágonos, orientación de filas desplazadas. El laboratorio usa odd-q (columnas desplazadas), 13 × 9 = 117 celdas. La diferencia afecta a vecinos, distancias, LOS, retiradas, posiciones de borde, sectores y representación. No basta con copiar las coordenadas del mapa. Se ha añadido la geometría versionada OFFICIAL_ODD_R_113 y propagado por el diario, movimiento, combate, retirada, LOS, sectores y SVG. Los diarios anteriores siguen usando odd-q. Se rechazan geometrías desconocidas y documentos marcados OFFICIAL con topología antigua; la configuración debe incluir el mapa de sectores exacto. En filas pares (base cero), los hexágonos de columnas 4 y 8 pertenecen a dos sectores. En filas impares, las fronteras coinciden con aristas, de modo que las columnas 0–3 son LEFT, 4–7 CENTER, 8–11 RIGHT. Fuente: página 2 del [libro de escenarios de GMT, 2.ª edición](https://www.gmtgames.com/living_rules/CC%20Scenario2ndEd-201.pdf). Falta regresión nativa y validación de una partida oficial completa.

## Inventario oficial base

Fuentes: [índice de escenarios básicos](https://www.commandsandcolors.net/ancients/the-game/main/base-game-official-scenarios.html) y libro de GMT, 2.ª edición, [parte 1](https://www.gmtgames.com/living_rules/CC%20Scenario2ndEd-201.pdf) [parte 2](https://www.gmtgames.com/living_rules/CC%20Scenario2ndEd-202.pdf) y [parte 3](https://www.gmtgames.com/living_rules/CC%20Scenario2ndEd-203.pdf). Los despliegues oficiales se preparan como datos locales del propietario, sin publicar mapas, ilustraciones ni textos de escenarios en GitHub. El ZIP actualizado de entrega al propietario contiene quince documentos JSON v1; no se instala automáticamente en el servidor.

| N.º | Batalla | Estado |
|---|---|---|
| 001 | Akragas (406 a. C.) | JSON local, 24 unidades/4 líderes, inicialización aislada correcta |
| 002 | Crimissos River (341 a. C.) | JSON local, 22/3, cinco vados y Banda Sagrada, inicialización correcta |
| 003 | Bagradas (253 a. C.) | JSON local, 37/5, incluye elefantes, inicialización correcta |
| 004 | Ticinus River (218 a. C.) | JSON local, 24/4, río infranqueable, inicialización correcta |
| 005 | Trebbia (218 a. C.) | JSON local, 30/3 iniciales, tres unidades y Magón en reserva, siete vados, inicialización correcta |
| 006 | Lake Trasimenus (217 a. C.) | JSON local, 35/5, lago y colinas escarpadas, mano romana 2→3→4, inicialización correcta |
| 007 | Cannae (216 a. C.) | JSON local, 32/6, inicialización correcta |
| 008 | Dertosa (215 a. C.) | JSON local, 29/3, inicialización correcta |
| 009 | 2nd Beneventum (214 a. C.) | JSON local, 29/4, mano romana +2 al alcanzar tres medallas, inicialización correcta |
| 010 | Castulo (211 a. C.) | JSON local, 34/4, ocho bosques, salida puntuable y victoria por pérdida de Escipión, inicialización correcta |
| 011 | Baecula (208 a. C.) | JSON local, 31/4, tres campamentos CAPTURE, inicialización correcta |
| 012 | Metaurus (207 a. C.) | JSON local, 32/4, dos cursos vadeables, colinas y terreno accidentado, inicialización correcta |
| 013 | Ilipa (206 a. C.) | JSON local, 37/3, inicialización correcta |
| 014 | Great Plains (203 a. C.) | JSON local, 28/6, inicialización correcta |
| 015 | Zama (202 a. C.) | JSON local, 40/5, inicialización correcta |

Los primeros ocho documentos se transcribieron visualmente a coordenadas oficiales; se validaron conjuntamente con los tres escenarios originales (11 entradas). Cada configuración se inicializó con el motor, verificando conservación de las 60 cartas, manos, primer turno, piezas, terrenos y replay vacío. Se comprobó coincidencia de las huellas FNV-1a de ID, turno, manos, objetivos, posiciones/tipos de unidades, posiciones de líderes, terrenos y excepciones con el paquete de entrega:

```text
akragas-v1        f6d45a5c
crimissos-v1      8ee5ec9e
bagradas-v1       7072d7ec
ticinus-v1        97de6396
trasimeno-v1      ec5d2cc8
cannae-v1         ffb611b2
dertosa-v1        1d88f402
beneventum-ii-v1  a9696fde
```

Huellas no criptográficas de los datos de juego, no de todo el fichero. La comprobación de inicialización no equivale a certificar la exactitud de todos los despliegues ni una partida completa: se recomienda cotejar con el ejemplar físico en la futura validación. En particular, confirmar los cinco vados de Crimissos, los líderes sin nombre impreso y las variantes de edición. La mano de Cartago en Trasimeno sigue la 2.ª edición (6 cartas). No se requiere acción inmediata del propietario.

Los cinco documentos nuevos se transcribieron de la tercera parte, páginas 1–5. Se comprobaron en el inicializador aislado y como catálogo conjunto con los tres originales. El paquete conserva byte a byte los ocho JSON previos. Huellas FNV-1a del ID, manos, objetivo ordinario, posiciones/tipos de unidades, identificadores/posiciones de líderes, terrenos y objetivos territoriales (distinto conjunto de campos que las ocho huellas anteriores):

```text
baecula-v1        1ad9db61
metaurus-v1       494cad5e
ilipa-v1          87c54f28
great-plains-v1    cd35cdb3
zama-v1           cf40c5b0
```

Los dos últimos documentos se han inicializado correctamente y se incluyen con los trece anteriores, conservados byte a byte, en `ccw-ancients-escenarios-base-15.zip`. Huellas FNV-1a del JSON completo canónico con claves ordenadas:

```text
trebbia-v1  71f121b4
castulo-v1  1ea17a0c
```

SHA-256 del ZIP: `2c0a5b950da6b5b8726b477e1c32d1770ca74c07364496ed542051baa95c085b`. La entrega se realiza fuera de GitHub. Todos los escenarios están preparados para importar; todavía no equivalen a escenarios certificados ni instalados. Pendientes: comprobar la inicialización de los quince archivos reales conjuntamente mediante Node/SQLite/HTTP, cotejar despliegues con el ejemplar físico, probar combinaciones de reglas y navegador, consolidar la rama. Escenarios comunitarios y expansiones posteriores emplearán el mismo formato.

## Política de terreno en la entrada de reservas (consolidación)

Los nuevos escenarios importados guardan `reserve.entryTerrainPolicy: "STANDARD_V1"` en su configuración inicial. Se reutilizan las reglas de terreno de la unidad: la caballería se detiene y no combate al entrar en terreno accidentado; los guerreros pueden combatir al entrar en bosque, pero no continuar el movimiento. La entrada cuenta como un paso, por lo que la continuación no permite entrar en un edificio (movimiento de un solo paso). La interfaz deja de ofrecer continuación después de cerrar movimiento. Los diarios anteriores que no tienen esta política conservan su interpretación anterior; no se reescriben. La exclusión de edificios y pantanos para el primer hexágono de entrada sigue siendo provisional. Pendiente de comprobación reglamentaria y regresión nativa.

## Comprobación del paquete completo antes de arrancar

El mismo cargador de inicio ofrece una comprobación independiente de SQLite, sin iniciar HTTP ni instalar archivos. En PowerShell, una vez extraído el ZIP a un directorio local de confianza que contenga directamente los JSON:

```powershell
node scripts/scenario-import.mjs .local-data/scenarios --expect-official 15
````

Devuelve JSON con recuento por procedencia, número de entradas del catálogo (18 si solo se añaden los 15 oficiales), identificadores, nombre de archivo, geometría, tamaño y SHA-256 de los bytes de cada fichero. Sale con código 1 ante error de lectura, JSON, inicialización, identificador duplicado o recuento incorrecto. No modifica la base de datos ni el directorio. Un informe correcto acredita compatibilidad del lote con el inicializador, no autenticidad de las fuentes, fidelidad de despliegue ni partidas completas. La herramienta admite también paquetes comunitarios y originales; `--expect-official` es opcional.

La vista de partida incluye `scenarioExitCells`: hexágonos de salida geométricamente autorizados para el bando de la regla, con sectores relativos a dicho bando. El navegador usa esta lista para habilitar la salida; el servidor sigue comprobando órdenes, ruta y terreno. Las columnas de reserva también se contrastan con las opciones del sector antes de enviarlas. El contraste con las fichas de [Castulo](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/010-castulo-211-bc.html) y [Trebbia](https://www.commandsandcolors.net/ancients/scenario-list/second-punic-war-218-202-bc/005-trebbia-218-bc.html) confirma la condición general de salida y la entrada desde el borde enemigo tras el primer turno propio; no resuelve los casos de salida durante Momentum ni el uso de Counter Attack para desplegar reservas, que permanecen provisionales.

## Recuperación de partidas desde la cuenta

Tras identificarse, pulsar «Mis partidas», elegir una partida y abrirla. No se necesita guardar ni volver a escribir el UUID; el acceso por identificador se mantiene. El listado devuelve hasta 100 partidas recientes de las que la sesión es propietaria o invitada aceptada, con rival, bando y estado de sala, sin leer estado privado ni invitaciones. Si se supera el límite se indica expresamente. La pertenencia y sesión se comprueban en el mismo snapshot SQLite. La apertura realiza la consulta privada normal y reconstruye el diario; la recuperación no depende de que el catálogo original siga instalado. No se persiste el listado en el navegador; se limpia al cerrar o cambiar de sesión. Pendiente de regresión nativa e interacción.

## Continuidad durante combates y reacciones

El navegador muestra quién debe actuar y la decisión pendiente, distinguiendo turno de carta y atacante efectivo durante Primer golpe y Battle Back. Si una unidad cae en marisma y su líder debe evadirse, se mantienen visibles los controles de evasión aunque el movimiento todavía no se haya cerrado; el resto de movimientos permanece bloqueado. En caso de tirada física rechazada, el atacante puede solicitar `RETRY_SECTION_PHYSICAL_LAB` y volver a declarar dados o tirar digitalmente sin consumir la orden de combate. No se modifica la resolución histórica de ARCHIVE ni se aplican efectos de la tirada rechazada. La interfaz mantiene el archivo para casos experimentales no soportados, no como respuesta normal al desacuerdo. Sin cambio de esquema ni de estados persistidos; pendiente de regresión nativa.

La pasarela SQLite admite explícitamente `DEPLOY_SCENARIO_RESERVE` y `EXIT_SCENARIO_UNIT`, además de HTTP y motor. Se añade un recorrido de integración con configuración original de prueba, sin mapas oficiales: despliegue, salida, victoria, reapertura y rechazo de comandos posteriores.

## Coste de reconstrucción del diario

La pasarela mantiene un único prefijo verificado por conexión SQLite (hasta 4 Mi caracteres serializados). Cada lectura sigue obteniendo y comparando el estado inicial, comandos privados, eventos públicos y firmas de idempotencia; no se usa la revisión como prueba de identidad. Si el prefijo coincide, solo se ejecutan los comandos nuevos; si difiere, se reconstruye desde el origen. Siempre se comprueba la igualdad de la instantánea final. El caché no persiste, no modifica el esquema y se pierde al reiniciar. La comprobación de sesión y pertenencia sigue en cada transacción. No se elimina el coste lineal de lectura/comparación; queda pendiente medir el rendimiento con diarios largos en el entorno nativo.

## Resultado final consultable

El navegador muestra victoria, derrota o empate desde la perspectiva del participante, el escenario, la facción vencedora, el motivo de finalización y el desglose de medallas por bajas de unidades/líderes enemigos, objetivos y salidas. Se deriva exclusivamente de la proyección autorizada existente; no altera la puntuación del motor ni revela manos o mazo. El tablero final y la actualización manual siguen disponibles. El panel se limpia al cerrar sesión o cambiar a una vista no inicializada.

La lista de campos aceptados por los comandos de Ancients se comparte entre HTTP y SQLite en `packages/ancients-rules/section-command-fields.mjs`. Cada adaptador conserva su validación de identidad y forma de petición, y el motor valida la legalidad. No se amplía la superficie pública de comandos.

## Selección de combate sobre el tablero

Durante el combate se destacan las unidades propias que disponen de ataques, el atacante elegido y los objetivos legales de ese atacante (incluidos líderes aislados). Pulsar una pieza cambia la selección local sincronizada con la lista; solo «Preparar ataque» envía el comando. Se utilizan exclusivamente candidatos calculados por el servidor, no se infieren permisos por geometría. La selección se reinicia al cambiar de partida, participante, fase o revisión.

## V33: responsabilidad de las tiradas de estampida

Las nuevas partidas creadas desde el catálogo asignan cada tirada de estampida al adversario del propietario de la pieza afectada, de acuerdo con la sección 12 del reglamento base ([Retreat](https://www.commandsandcolors.net/ancients/the-game/main/12-retreat.html)). El servidor verifica el actor por pieza y la interfaz ofrece únicamente las tiradas que corresponden al participante. El turno y el atacante efectivo no se modifican. Las partidas V1–V32 conservan su semántica y no se migran. Continúa pendiente una interpretación explícita del caso de un elefante con líder adjunto ante otro líder amigo aislado que impide la retirada; no se introduce una resolución inventada.

El evento público V33 identifica por separado el bando de la pieza afectada (`side`) y el jugador responsable (`roller`); se conserva la forma de los eventos V1–V32.

## V34: retirada de elefante con líder adjunto

Interpretación provisional para evitar un combate irresoluble: si el elefante ya lleva un líder, no puede entrar en una casilla con otro líder amigo aislado. Tras la estampida, si no queda ruta completa, ese líder no recibe bajas por bloqueo; se aplican las pérdidas a los demás bloqueadores elegibles y, si no hay ninguno, al elefante por los pasos no cumplidos. Se conservan las comprobaciones y evasiones de líderes existentes. El catálogo crea partidas V34; V1–V33 mantienen sus reglas de replay. Esta excepción no está explicitada en las FAQ y queda pendiente de confirmación reglamentaria. Fuentes: https://www.commandsandcolors.net/ancients/the-game/main/12-retreat.html y https://www.commandsandcolors.net/ancients/the-game/main/faqs/units.html .

## V35: repetir las tiradas físicas rechazadas

En partidas nuevas del catálogo, el servidor rechaza ARCHIVE_SECTION_RANGED_LAB para una tirada física disputada y exige RETRY_SECTION_PHYSICAL_LAB. Se conserva el plan, la reacción defensiva y el derecho de combate, sin aplicar bajas ni consumir el ataque. El botón de archivo ya estaba deshabilitado en esta situación; ahora la regla se aplica también a peticiones directas. V1–V34 conservan su semántica histórica. No se elimina todavía el archivo para casos no soportados.

### Revisión de Castulo y Trebbia: opciones de salida

Las fichas publicadas de ambos escenarios confirman las condiciones generales de victoria y despliegue. No se ha encontrado una aclaración concluyente sobre la pérdida de Escipión por evacuación, la salida durante Momentum ni el uso de Counter Attack para desplegar a Magón; se mantienen las interpretaciones provisionales anteriores. La vista privada de la partida ahora incluye `scenarioExitOptions` para el bando de la regla: rutas candidatas completas calculadas con el mismo control de sector, orden, movimiento, terreno y líder que el comando `EXIT_SCENARIO_UNIT`. El paso fuera del tablero cuenta en el presupuesto. El cliente compara la ruta íntegra, no solo el hexágono final. No cambia la aceptación de comandos ni el formato del diario. No se han vuelto a importar los escenarios comerciales.

### V36: alternativas de retirada con distinta exposición a marismas

El reglamento de terreno exige una comprobación por cada hexágono de marisma atravesado durante retirada o evasión (https://www.commandsandcolors.net/ancients/the-game/main/16-terrain.html). Las nuevas partidas del catálogo conservan rutas de retirada ordinaria y de elefantes con igual destino y longitud cuando difieren en la secuencia de entradas en marisma. Se mantienen representantes deterministas de rutas equivalentes, en vez de enumerar indiscriminadamente todas las rutas. El cliente indica el número de comprobaciones antes de confirmar. V1–V35 mantienen la deduplicación histórica. No cambia la resolución de cada tirada ni se reproducen cartas o escenarios comerciales.

### V36: presentación de riesgos de evasión y comprobación focal de elefantes

Las rutas de evasión de líderes distinguen los pasos a través de enemigos de las comprobaciones en marisma (reglas de acciones especiales, sección 13, y líderes, sección 14). El cliente utiliza una descripción común para evasión ordinaria, estampida y resultados de escape. No modifica la ruta ni el comando. Se ha comprobado el algoritmo de alternativas de retirada de elefantes con geometría oficial y estampida simulada: se conservan rutas de distinta exposición y las anteriores en terreno despejado. Pendientes la secuencia completa de estampida, retirada, bajas y reproducción nativa, y la medición del coste de mapas extremos.

### V37: Contraataque de Liderazgo en cualquier sector

La carta copiada conserva el sector físico de la orden original, traducido a la perspectiva del nuevo jugador. Referencia: [lista de cartas básicas](https://www.commandsandcolors.net/ancients/the-game/main/base-game-card-list.html), aclaración de Counter Attack. En V37 la alternativa de ordenar una única unidad también debe pertenecer al sector copiado; la cadena de liderazgo sigue pudiendo extenderse a sectores adyacentes. La carta de liderazgo no copiada conserva su alternativa ordinaria. Esta aplicación de la restricción a la alternativa individual es una interpretación de la aclaración publicada. V1–V36 conservan su semántica. Primer golpe y la elegibilidad de avance/combate adicional se contrastaron con [FAQ de cartas](https://www.commandsandcolors.net/ancients/the-game/main/faqs/command-cards.html) y [acciones especiales](https://www.commandsandcolors.net/ancients/the-game/main/13-special-actions.html); no se cambian en este incremento.

### V38: resolución obligatoria del combate

Las nuevas partidas del catálogo no pueden consumir una orden de combate archivando una tirada sin aplicar efectos. Las declaraciones físicas rechazadas conservan el procedimiento de repetición de V35; las pendientes de revisión deben revisarse primero. Las tiradas aceptadas o digitales deben seguir la secuencia reglamentaria de resolución. El comando de archivo y su proyección se conservan exclusivamente para diarios V1–V37. Para V38 se sustituye también el límite fijo de diez coordenadas de retirada por el número de celdas de la geometría: solo se acepta una ruta exactamente presente en la previsualización autoritativa. Esta medida evita rechazar rutas largas de la geometría histórica; no concede pasos ni rutas adicionales. Pendientes regresión nativa y comprobación exhaustiva de alcanzabilidad de resoluciones: la prohibición de archivo no constituye por sí sola prueba de ausencia de bloqueos.

### V39: dados físicos de comprobación de bajas de líderes

El diario CCWB incorpora declaración física de uno o dos dados, revisión por el adversario y repetición explícita ante desacuerdo. Hasta la aceptación no se aplica el resultado ni se habilitan decisiones posteriores. El número de dados procede de la pérdida de bloques y del estado de retirada ya calculados por el servidor. El navegador ofrece controles específicos, y la declaración y revisión quedan en el historial autoritativo; las versiones V1–V38 mantienen su semántica. Alcance: comprobaciones de líder explícitas por impactos directos y retirada ordinaria staged; las comprobaciones automáticas de estampida, evasión y marisma siguen digitales. No se añade un segundo almacén ni se restaura CCRL. No se implementa todavía un acuerdo global para cambios de modalidad de dados. Pendiente regresión integral, SQLite/HTTP y navegador reales.

### V40: rectificación inmediata de órdenes ordinarias

Primera operación limitada de rectificación del diario autoritativo: `REVISE_SECTION_ORDERS_LAB` reabre la selección solo para quien acaba de confirmar las órdenes de una carta ordinaria de sección, antes de cualquier otra acción. Incrementa la revisión y registra un evento público; conserva la carta jugada, la mano, el mazo, los dados, el tablero y el historial. No permite deshacer movimientos, reservas, resultados aleatorios, cartas especiales ni turnos; no puede usarse después de cerrar movimiento. La orden anterior queda en el diario privado y sus cantidades ya publicadas permanecen en el historial público. Se reutilizan las validaciones de órdenes existentes. V1–V39 no admiten esta operación. Pendientes regresión nativa y ampliación gradual de las rectificaciones, y acuerdo bilateral para cambios de modalidad de dados.

### V41: rectificación inmediata del último movimiento ordinario

`REVISE_SECTION_MOVEMENT_LAB` compensa únicamente el último movimiento ordinario a pie, montado o de líder, antes de otra acción. Restaura posición y contabilidad de movimiento (incluida la asociación y bloqueo de líderes), conserva cartas, órdenes, azar y revisión monotónica. El registro privado de compensación se invalida con cualquier comando aceptado posterior, no se proyecta ni acumula. No se ofrece rectificación si hay comprobaciones de marisma, carga obligatoria, cambios de objetivos permanentes, mano, azar o cualquier transición adicional. La victoria no se revierte. No abarca reservas, movimientos especiales ni deshacer varios pasos. V1–V40 conservan su semántica. Pendiente regresión nativa y comprobación integral SQLite/HTTP/navegador.

### V42: modalidad acordada de dados de combate

Las nuevas partidas del catálogo empiezan en modo DIGITAL. Cualquiera de los participantes puede proponer el modo contrario antes de jugar una carta (`PROPOSE_SECTION_DICE_MODE_LAB`); solo el otro puede aceptarlo (`REVIEW_SECTION_DICE_MODE_LAB`). Cualquiera puede rechazar/retirar la propuesta. Jugar una carta sin respuesta hace caducar la propuesta, manteniendo el modo vigente; no se bloquea el turno por una propuesta pendiente. La modalidad es pública, persistente y se verifica en el servidor para tiradas principales y comprobaciones explícitas de baja de líder; las revisiones y repeticiones físicas existentes no cambian. Las tiradas automáticas de marisma, evasión, estampida y cartas continúan digitales: modo PHYSICAL no significa todavía todos los dados físicos. V1–V41 mantienen libre elección histórica. No se toca el esquema de base de datos. Pendientes regresión nativa, integración SQLite/HTTP/navegador y ampliación a tiradas auxiliares.

### V43: dados físicos de Reagrupar y Yo soy Espartaco

En modo PHYSICAL, la carta inicia una espera de declaración de exactamente el número de dados que corresponde a la mano al jugarla. Reagrupar sin líder conserva su alternativa sin tirada. Contraataque reutiliza el efecto copiado. Un único protocolo de declaración, revisión y repetición cubre ambas cartas. No se asignan órdenes ni aplican recuperaciones hasta la aceptación por el adversario. Los símbolos aceptados alimentan los selectores de órdenes existentes. Las tiradas digitales mantienen la semántica anterior; V1–V42 no cambian. Las tiradas de terreno, evasión y estampida permanecen digitales. Pendientes regresión nativa, replay, SQLite/HTTP y navegador.

### V44: declaración física de estampida

En modo PHYSICAL, los dos dados principales de cada pieza afectada se declaran por el adversario de su propietario, conforme a V33. El otro jugador revisa; el desacuerdo conserva el objetivo sin aplicar efectos y permite repetir. Solo la aceptación incorpora el registro al cálculo autoritativo de estampida. El replay reconstruye las pérdidas a partir de caras aceptadas y del estado previo, conservando el azar digital de las comprobaciones adicionales de bajas de líderes, que aún no son físicas. Las tiradas digitales mantienen el algoritmo anterior; V1–V43 conservan semántica. No se permite continuar la resolución ni cambiar modalidad mientras una declaración espera revisión. Pendientes regresión nativa, integración SQLite/HTTP/navegador y comprobaciones auxiliares de líderes, evasión y terreno.

### V45: comprobaciones físicas adicionales de líder en estampida

Tras aceptar los dos dados principales de una pieza, si hay una baja de bloque y un líder adjunto cuya comprobación procede, se espera uno o dos dados adicionales según sobreviva o no la unidad. Se mantiene el mismo actor y revisión por el adversario. Un desacuerdo en la comprobación adicional permite repetir solo esos dados, conservando los principales ya aceptados. La victoria por eliminación de la unidad omite la comprobación posterior como en V44. Una pieza que sea un líder solitario utiliza los dos dados principales y no una segunda tirada. En modo DIGITAL y en V1–V44 se conserva la semántica. Los registros aceptados identifican la procedencia física de ambas tiradas. No se cubren todavía las comprobaciones de pérdida de líderes por retirada bloqueada, evasiones ni terreno. Pendiente regresión nativa.


### V54: objetivo opcional de mayoría relativa temporal

El modo declarativo `MAJORITY_OCCUPY` conserva los seis campos del objetivo territorial. Concede `banners` al bando `side` mientras sus unidades ocupen al menos `minUnits` de las celdas indicadas y superen estrictamente en número a las unidades rivales en esas mismas celdas. Un empate no concede medallas; los líderes aislados no cuentan. No se registra una conquista permanente y las medallas se recalculan tras cambios del tablero. La vista pública incluye los dos recuentos. Se pueden definir dos objetivos simétricos con identificadores distintos. Esta variante es de evaluación inmediata, no una regla de mayoría al inicio del turno ni una afirmación de que un escenario oficial del básico la necesite. No altera los tres modos anteriores ni el formato de los diarios existentes. No cambia el esquema SQLite; los diarios que incorporen este modo requieren un motor que lo reconozca. Pendientes regresión nativa, integración SQLite/HTTP y navegador.


### V55: conquista por mayoría al inicio del turno y recompensa por puntuación total

`START_TURN_MAJORITY_CAPTURE` combina el umbral mínimo de unidades propias con la superioridad estricta sobre las rivales en las celdas indicadas. Solo concede la conquista permanente al comienzo del turno del beneficiario; no puntúa por ocupación intermedia ni empate. Usa los mismos seis campos que los objetivos anteriores. `VICTORY_BANNERS`, como disparador opcional de `specialRules.handGrowth`, utiliza la puntuación autoritativa completa (bajas, objetivos y salidas), después de resolver el comando y verificar que no terminó la partida. Se concede una única vez, incluso si luego disminuye una puntuación temporal; no se evalúa antes del primer comando aceptado. Requiere objetivos ordinarios de victoria. `CASUALTY_BANNERS` y `OWN_TURN_END` mantienen su significado. No se alteran los JSON del básico, ni se afirma que estos nuevos modos sean necesarios para ellos. Baecula conserva CAPTURE sin retirar terreno, conforme a su ficha; Beneventum conserva su recompensa original. Pendientes validación nativa, integración y escenarios completos.


### V61: verificación del lote básico y estado inicial

El comando de auditoría admite `--expect-base-15`, que exige los quince identificadores oficiales v1 del paquete preparado para el propietario. Permite otros escenarios de procedencia ORIGINAL o COMMUNITY, pero no sustituir una batalla oficial por otra ni incluir oficiales adicionales en ese modo. El parámetro anterior `--expect-official N` conserva su función de recuento genérico; ambos pueden combinarse si N es 15. Ejemplo: `node scripts/scenario-import.mjs .local-data/scenarios --expect-base-15`. El informe añade por archivo los tamaños de mano, bando inicial, unidades/líderes por bando, número de terrenos, objetivos ordinarios y versión reglamentaria, y comprueba el replay vacío y las proyecciones iniciales de ambos jugadores. Nunca serializa manos, mazo, semilla ni estado privado. Los errores de validación del motor ahora identifican también el fichero, incluido el caso de identificador duplicado. Se conserva la carga atómica del catálogo, sin escribir SQLite ni instalar datos. El chequeo exacto de IDs no acredita autenticidad ni coincidencia de mapas; los hashes de archivo permiten cotejo independiente. No se dispone aquí de los 15 JSON locales ni de checkout nativo del repositorio. Pendiente ejecución con el lote real y regresión nativa.


### V62: continuidad de la partida en el navegador

La bandeja de revisiones acepta una solicitud de actualización sin inventar una revisión nueva. Ancients la utiliza al recuperar visibilidad, reconectar SSE y en el sondeo periódico de respaldo; se agrupa con avisos pendientes, respeta pausa, retroceso y ámbito de sesión. El envío de comandos reserva una sola operación por vista antes de verificar sesión. Una respuesta POST tardía no borra claves de reintento de una sesión/partida posterior. La clave se conserva hasta que una vista autorizada nueva sustituye la anterior, incluso si el POST fue aceptado y falló el GET posterior. Los errores solicitan una actualización autenticada, nunca reenvían el comando automáticamente. La autoridad de revisión e idempotencia sigue en SQLite. Sin almacenamiento local de credenciales, manos o comandos; no se conserva la clave tras recargar completamente la página. No cambia el esquema ni la aceptación de comandos. Pendiente prueba integral de reconexión con SQLite/HTTP/navegador real.

### V64: arranque estricto para el candidato RC1

En el laboratorio local, configurar `CCW_ANCIENTS_EXPECT_BASE_15=1` junto con `CCW_ANCIENTS_BROWSER_LAB=1` y `CCW_ANCIENTS_SCENARIO_DIR` para exigir el lote básico. El mismo catálogo que se servirá se valida íntegramente en memoria (IDs oficiales exactos, replay vacío y proyecciones iniciales) antes de abrir SQLite o aprovisionar cuentas. No hay una segunda lectura del directorio entre comprobación e instalación. Un directorio ausente, incompleto o inválido impide el arranque. La opción acepta solo 0 o 1; sin ella se mantiene el modo de laboratorio compatible, incluidos escenarios originales y comunitarios. La auditoría no acredita autenticidad ni exactitud reglamentaria. No se introducen escenarios licenciados. El rechazo de lotes ausentes/incompletos antes de SQLite ya se ha comprobado en el lanzador real; queda pendiente el lote privado de 15 JSON.

### V69: preflight y arranque con un único comando

```powershell
node scripts/browser-lab.mjs --candidate --scenarios .local-data/scenarios --check
node scripts/browser-lab.mjs --candidate --scenarios .local-data/scenarios
```

`--candidate` activa Ancients y la puerta estricta anterior. La opción `--scenarios` sin `--candidate` permite el catálogo de laboratorio y también activa Ancients. La configuración por entorno sigue admitida. `--check` carga y valida el catálogo con el mismo procedimiento del arranque; consulta el esquema SQLite en solo lectura si la base existe, informa si se aprovisionarían cuentas de prueba y finaliza sin crear base, sesiones ni listener. No prueba disponibilidad del puerto; el arranque real vuelve a validar el lote antes de abrir SQLite.

### V74 — Vista previa y comprobación del lote privado

Antes de inicializar la partida, el creador puede consultar quién empieza, la mano inicial de cada bando en número de cartas, las medallas necesarias, el número de objetivos territoriales y las categorías de reglas especiales. El resumen se obtiene del catálogo validado y se oculta al iniciar la partida. No contiene cartas, posiciones ni composición de las reservas.

El lote privado de 15 archivos superó la importación estricta, la reproducción inicial y el arranque en modo candidato. Se crearon 15 partidas en SQLite temporal mediante invitaciones HTTP. Las vistas de ambos jugadores coincidieron con la vista previa en turno inicial, tamaños de mano y umbrales de victoria. Las categorías y el número de objetivos coincidieron con los documentos de entrada.

Seis escenarios declararon excepciones. Baecula incluye objetivos de captura, Crimissos incluye la Banda Sagrada, Castulo combina pérdida de líder y salida de unidades, Trebbia incluye reservas y Beneventum II y Trasimeno permiten ampliar la mano. Los otros nueve archivos no declaran excepciones. Queda por cotejar la fidelidad de los datos y comprobar los efectos de estas reglas durante el juego con el lote privado. El repositorio no incluye el lote.

### V75 — Seguimiento de las condiciones durante la partida

El panel identifica las unidades de la Banda Sagrada en el tablero, indica el estado de las reservas y muestra el progreso de las ampliaciones de mano pendientes. Se utiliza el mismo cálculo para mostrar el progreso y conceder la recompensa. Ambos jugadores reciben los contadores. Las cartas obtenidas siguen siendo privadas y solo el jugador autorizado recibe las opciones de entrada.

Se ensayaron siete secuencias con el lote privado, reparto controlado y reproducción del diario. Con los despliegues iniciales de Trasimeno y Trebbia se comprobaron las dos ampliaciones por turnos propios y la entrada de las reservas. En posiciones reducidas con el terreno y las reglas de cada archivo se comprobaron una captura en Baecula, la salida de una unidad y la pérdida del líder decisivo en Castulo, la moral de la Banda Sagrada en Crimissos y la concesión de dos cartas al alcanzar la tercera medalla por bajas en Beneventum II. Son comprobaciones de efectos concretos. Quedan pendientes las partidas completas desde las posiciones originales y el cotejo con las reglas de la edición física.

### V76 — Partidas completas e historial por páginas

El historial permite consultar las acciones anteriores y posteriores y volver a las últimas. Cada página contiene hasta 60 acciones públicas. Una revisión nueva devuelve la vista a la última página. Un movimiento rectificado conserva su aviso aunque la rectificación figure en otra página. La ruta de lectura `GET /api/matches/{id}/ancients-lab/history?before=N` exige una sesión participante y una revisión positiva exclusiva. La respuesta incluye el identificador de partida y el historial público, sin la vista privada del jugador.

Se completó una partida de motor por cada uno de los 15 archivos privados desde su despliegue original. Se conservaron terreno, efectivos, reglas y objetivos. Para reproducir las secuencias se priorizaron las cartas de sección en el reparto y se declararon tiradas físicas controladas. Las partidas sumaron 2.981 comandos. El estado reconstruido coincidió con el final en todos los casos, ambos jugadores vieron el mismo resultado y el motor rechazó continuar tras la victoria. La lectura paginada de los eventos reconstruidos cubrió 60 páginas sin pérdidas ni duplicados.

La prueba comprueba que existe un recorrido hasta la victoria con esas decisiones. Quedan fuera el equilibrio con azar natural, otras combinaciones de cartas, el cotejo reglamentario y la ejecución de las 15 partidas completas a través de dos navegadores. Las pruebas HTTP con SQLite e interfaz simulada usan partidas sintéticas.

### V77 — Reparto aleatorio, dados digitales y ayuda para Reagrupar

El jugador activo dispone de un selector por dado y puede pulsar «Proponer reparto». El cálculo asigna primero los dados de color y después los comodines de líder, sin superar los bloques que faltan a cada unidad. El jugador puede modificar la selección. La interfaz avisa si todavía queda un dado aprovechable o si se supera la capacidad de una unidad. Solo «Asignar órdenes» envía la decisión. El servidor conserva la validación original.

Se completó una partida de motor por cada uno de los 15 despliegues originales, con barajado normal y dados digitales. El controlador de pruebas enviaba una asignación vacía en Reagrupar. El motor la rechazó en Ticinus, Trasimeno y Zama porque había bloques recuperables. Se conservó el estado inicial de cada partida y se repitieron las secuencias con el reparto sugerido.

Las 15 partidas sumaron 531 turnos iniciados, 7.462 acciones y 879 tiradas digitales de combate. Se jugaron 29 tipos de carta. El diario reprodujo el estado final y ambos jugadores recibieron el mismo resultado. El controlador aplicó decisiones simplificadas, entre ellas declinar los contraataques y el primer golpe. Jugar una carta no acredita todas sus variantes. La interfaz se comprobó con un navegador simulado.

### V78 — Reacciones verificadas con reinicio de SQLite

Dos partidas sintéticas acotadas usan sesiones de ambos jugadores y el diario real de SQLite. En la primera, una decisión de Primer golpe sobrevive al cierre y reapertura de la base, sin revelar al atacante la carta del defensor ni dejarle tirar mientras espera. La tirada física acordada elimina al atacante, da la victoria inmediata al defensor y el resultado se conserva al volver a abrir. En la segunda, Contraataque copia una orden de izquierda en sentido relativo a cada jugador; la elección de piezas elegibles se conserva al reabrir y el turno se completa.

Estas pruebas no son partidas de escenarios oficiales ni verifican la interfaz en navegador. Quedan por ensayar esas reacciones junto con evasión y respuesta al combate durante partidas completas.

### V79 — Partida sintética completa en dos sesiones de Chromium

El ensayo opcional de navegador completa una partida mínima con Primer golpe. Ambos jugadores abren la misma partida en contextos independientes de escritorio y emulación móvil. El defensor es el único que puede activar su carta; tras reiniciar el servidor y volver a abrir la partida, el atacante confirma la tirada declarada por el defensor y ambos ven el resultado final. Se utiliza SQLite real y las acciones se realizan desde los controles de la página.

Con Node.js y Python con Playwright y Chromium disponibles: `python scripts/e2e/defensive-browser.py`. Se puede añadir la ruta de un ejecutable Chromium como argumento. El ensayo solo abre un puerto local y usa datos sintéticos temporales. No acredita partida con un escenario oficial, teléfono físico ni reconexión automática tras reinicio.
