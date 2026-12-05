# Preparación de Data safety

Este inventario describe el flujo observado en el código; no marca como completados formularios de Play Console. Confirmar las categorías exactas del formulario y los contratos de los proveedores antes de enviarlo.

| Dato | Uso | Tratamiento observado |
|---|---|---|
| Correo, nombre e identificador de cuenta | Autenticación y propiedad de biblioteca | Neon Auth y PostgreSQL |
| Enlaces, título y descripción de publicaciones | Crear fichas privadas y conservar fuentes | Backend Neon |
| Video y audio del MP4 | Análisis audiovisual solicitado por el usuario | Bucket privado Neon; inferencia Alibaba en Singapur |
| Transcripción, resúmenes y etiquetas | Biblioteca y búsqueda | PostgreSQL privado |
| Mensajes al asistente y contexto de fichas | Responder y guardar historial | Backend y Alibaba; historial en PostgreSQL |
| Errores, tiempos y datos técnicos de acceso | Seguridad y diagnóstico | Infraestructura Neon y Cloudflare |
| Enlaces pendientes sin conexión | Enviar al recuperar conexión | Almacenamiento local del dispositivo separado por cuenta |

No hay compras activas, anuncios ni solicitudes de cámara, contactos, micrófono o GPS en el flujo actual. Esto no sustituye inspeccionar el manifiesto y dependencias del AAB final.

Preguntas pendientes de Play Console: responsable y contacto verificables, países, audiencia/edad, clasificación, tratamiento de datos por proveedores, retención y excepciones a la declaración de compartición aplicables a encargados del tratamiento. No declarar 'no recopilamos datos' ni 'todo se procesa en el dispositivo'.

URLs canónicas: `/privacidad`, `/terminos` y `/eliminar-cuenta`. El formulario de eliminación debe comprobarse desde un navegador sin la app instalada. La política servida debe coincidir con estos flujos; los HTML antiguos sin commit de `public/legal/` son borradores y no deben entrar automáticamente en el paquete.

Fuentes oficiales: [datos de usuarios](https://support.google.com/googleplay/android-developer/answer/10144311) y [eliminación de cuenta](https://support.google.com/googleplay/android-developer/answer/13327111).
