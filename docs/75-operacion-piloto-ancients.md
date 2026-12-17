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
