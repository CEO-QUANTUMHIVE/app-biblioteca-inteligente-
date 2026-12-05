# Operación de la versión gratuita

## Evidencia 5 de diciembre de 2026

La versión pública `244424b` respondió disponible. Consulta agregada: una solicitud de IA/24h, cero inferencias activas, cero trabajos pendientes y cero leases vencidos. Se consultó la configuración, no el saldo de Alibaba. El corte configurado de inferencias es `2026-12-16T00:00:00Z`; al vencer, el servidor bloquea nuevas inferencias sin habilitar pago. El lanzamiento no puede prometer disponibilidad gratuita indefinida.

## Comprobación de salud

Ejecutar `npx tsx scripts/estado-produccion.ts`. Sólo imprime salud pública, versión y métricas agregadas. No llama al modelo ni modifica datos. Si la cola crece o quedan leases vencidos, inspeccionar únicamente los códigos de error y el cron `procesar-ingestas`, sin imprimir URLs firmadas, mensajes ni correos.

## Capacidad y costos

45 solicitudes globales/24h para chat y video, 18/minuto y una inferencia simultánea. 50 enlaces nuevos por usuario/día. Antes de anunciar disponibilidad masiva, comprobar cuota vigente y saldo en Model Studio, manteniendo Free Quota Only. No aumentar límites para tapar un error de la cola. No comprar créditos de Neon para este flujo.

## Retención y recuperación

No existe todavía una política automática de purga por edad. No publicar promesas de 30/90 días hasta implementar y verificar el proceso. El borrado solicitado por el dueño se documenta por separado. No activar limpieza masiva de archivos existentes como parte del despliegue.

Antes del lanzamiento: comprobar en Neon la ventana real de restauración que ofrece el plan vigente y ensayar restauración a una rama aislada, incluyendo almacenamiento. No asumir que existe una copia externa ni prometer un RPO sin evidencia. Crear ramas o recursos que puedan aumentar costo requiere revisar antes la capacidad del plan.

## Retroceso

Restaurar el artefacto previo de Cloudflare o Neon si fallan ingreso, lectura privada, creación de ingestas o procesamiento. Mantener las migraciones aditivas; no borrar tablas ni restaurar un esquema que desconozca solicitudes de eliminación pendientes. Los tombstones de eliminación deben seguir bloqueando JWT aunque se retroceda código.

## Pruebas que requieren dispositivo

En Android real: instalar, iniciar sesión, compartir desde Instagram, cerrar durante el procesamiento, reabrir y ver la ficha, probar error de tamaño con fuente visible, probar sin conexión, cerrar sesión/cambiar de cuenta y aplicar actualización conservando la sesión. Registrar modelo de teléfono, versión Android/Chrome y versión publicada. Un resultado de Node o navegador de escritorio no sustituye esta evidencia.
