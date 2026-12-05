# Flujo gratuito

La versión activa no depende de Stripe ni de tablas de suscripción. Las rutas de pago devuelven `503 PAGOS_NO_HABILITADOS`; se conserva el código de suscripciones para trabajo posterior. Chat, análisis manual y cola automática usan el cupo global de IA: 45 solicitudes en ventana móvil de 24 horas, 18/minuto y una simultánea. No hay tope individual de 10. Se mantiene el máximo de 50 enlaces nuevos por usuario/día.

La validación del MP4 ocurre antes de reservar IA. Almacenamiento admite 25 MiB; Omni inline admite menos de 10 millones de bytes Base64 (exportación recomendada: hasta 7 MB), y la duración máxima es 180 segundos. Los videos incompatibles conservan su enlace y archivo; todavía falta compresión para analizar los grandes.

## Fichas de análisis fallido

El enlace original permanece accesible aunque falle el análisis. El título y texto recibidos al compartir se conservan como metadatos originales; al obtener la página pública de Instagram, se persisten los metadatos del shortcode correspondiente antes de descargar el MP4. Un error posterior de descarga, tamaño o IA no los elimina. La descripción se muestra separada del motivo de error en la tarjeta y en la ficha. Si la fuente no entrega metadatos, se indica su ausencia; los recursos antiguos que ya fallaron no adquieren esa información retroactivamente.

## Corrección del 4 de diciembre

Tras retirar el filtro por usuario, la consulta agregada conservaba un parámetro enviado a PostgreSQL aunque ya no tenía `$1`. Esto impedía reservar IA y se registraba como `PROCESAMIENTO_NO_COMPLETADO`. Se retiró el parámetro sobrante. El chat y la ruta manual ya no consultan la capa Stripe pendiente.

## Verificación

Evidencia del 4 de diciembre: reintento dirigido del reel existente `43fa27bd-f0ff-49a7-893b-066cfabfcaf9` con el código local corregido y servicios reales. Omni respondió HTTP 200 en 30,3 segundos; la ingesta y el recurso quedaron `guardado`, código de error nulo, transcripción de 1.307 caracteres, resumen de 917 y dos categorías persistidas. Esta prueba valida el pipeline local contra servicios reales; no demuestra que el artefacto corregido esté publicado. Las 102 pruebas y TypeScript pasaron. La revisión automática bloqueó el despliegue por el conjunto de cambios sin commit que podría incluir `neon deploy`; la corrección continúa local, pendiente de publicación.

- `npm run verificar:cambios`: tipos, pruebas y grafo incremental.
- `npx tsx scripts/verificar-reintento-gratuito.ts <id>`: sólo comprueba la persistencia del recurso existente.
- Agregar `--reintentar` requiere autorización para modificar esa ingesta y consumir una inferencia gratuita. Reutiliza su MP4, no crea recursos ni imprime contenido privado.
- Borrado completo de cuenta, compresión de videos y validación Android físico siguen pendientes. No declarar listo para Play hasta resolver los bloqueos documentados en `PLAY-STORE.md`.
