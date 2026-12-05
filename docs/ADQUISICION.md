# Obtención pública del MP4 de Instagram

`backend/adquisicion.ts` obtiene el archivo audiovisual desde la página pública de inserción de un reel. No requiere un proveedor de descarga pago, una cuenta de Instagram, cookies personales, un ejecutable externo ni nuevas dependencias de npm.

## Contrato

```ts
const video = await adquirirVideoInstagram(url, { signal });
// { bytes: Uint8Array, tipo: 'video/mp4', tamano: number, externalId: string }
```

El resultado sólo se produce después de descargar y validar los bytes. El llamador debe subirlos al bucket privado del usuario, persistir su clave y continuar con el modelo audiovisual. El módulo no modifica propietarios, usuarios, recursos, estado de análisis ni tablas. Obtener el MP4 por sí solo no significa que el análisis haya terminado.

Los fallos usan `ErrorAdquisicion`, con `codigo`, `message`, `estado`, `reintentable` y, cuando corresponde, `reintentarEnSegundos`. Una URL inválida, un destino prohibido o un archivo incompatible produce `422`. Un fallo de red transitorio produce `503`. La limitación de Instagram produce `429` con una espera de 60 segundos; el ejecutor conserva sus propios límites y política de reintentos. Los mensajes públicos no contienen URLs firmadas ni detalles de la sesión.

## Recorrido y protección de red

1. Normaliza una URL HTTPS de `instagram.com` o `instagr.am`, con ruta de reel o publicación. Elimina seguimiento y fragmentos. No acepta credenciales, puertos alternativos ni dominios parecidos.
2. Consulta `/reel/{shortcode}/embed/` sin enviar cookies. Analiza exclusivamente JSON de las etiquetas `script`, incluyendo las cadenas JSON anidadas de la inserción. No usa `eval` ni ejecuta JavaScript, y tampoco obedece el texto de la publicación.
3. Selecciona `video_url` únicamente cuando el objeto contiene el mismo `shortcode` solicitado. No considera una imagen ni un enlace en la descripción como prueba del video.
4. Descarga únicamente desde subdominios de `cdninstagram.com` o `fbcdn.net`, por HTTPS. Resuelve todas las direcciones DNS, rechaza cualquier dirección privada, reservada o de transición y fija las direcciones aprobadas en la conexión TLS. Conserva la selección IPv6/IPv4 del runtime sin una segunda resolución DNS. Repite los controles en cada redirección.
5. Transfiere en un único flujo con un máximo real de **25 MiB**, incluso sin `Content-Length` o si el tamaño declarado es incorrecto. Comprueba el MIME y la firma `ftyp` del contenedor MP4. La página tiene un límite separado de **2 MiB**. El plazo total es de **45 segundos**, el DNS de **8 segundos**, el de conexión de **15 segundos** y se permiten como máximo **cuatro redirecciones** por descarga. Una redirección a la pantalla de acceso devuelve un error explícito.

El archivo se conserva sólo en memoria, limitado por tamaño; no se escriben temporales ni se deja una copia del video en el repositorio. La copia de salida permite al llamador subir los bytes mediante el servicio privado existente.

## Compatibilidad con Neon

Sólo se usan módulos estándar de Node (`https`, `dns`, `net`, `Buffer` y señales de cancelación). La función puede incluirse en el bundle normal de Neon Functions, cuyo runtime es Node.js 24. No necesita Python, FFmpeg ni descargar un ejecutable al iniciar. La compatibilidad del runtime no garantiza que Instagram permita el acceso desde la IP del centro de datos. Véase la [documentación de Neon Functions](https://neon.com/docs/compute/functions/overview).

Se revisó el descargador anterior del departamento como referencia, sin modificarlo ni reutilizar sus cookies. La versión local instalada de yt-dlp, `2026.03.17`, rechazó el reel de aceptación sin autenticación. Esa observación no evalúa todas las versiones de yt-dlp; el flujo implementado no depende de ese programa. Si se necesitara otro extractor en el futuro, habría que demostrar también su empaquetado real para linux/arm64 y los límites del archivo de despliegue antes de prometer que funciona en Neon. El [extractor oficial de Instagram de yt-dlp](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/instagram.py) muestra que los cambios de Instagram requieren mantenimiento continuo.

## Evidencia y límites

La prueba de sólo lectura con el reel público proporcionado por Sergio devolvió un MP4 de **2.974.768 bytes**, MIME `video/mp4`, con SHA-256 `bb5e013edec9cbd82a880d3bc0e9ba70618c78e19856adca079659270ae2e164`. Una segunda ejecución devolvió los mismos bytes y huella, en aproximadamente 1,5 segundos. No se usaron cookies, créditos de modelos ni almacenamiento remoto en esa comprobación.

Las pruebas unitarias cubren dominios engañosos, URL con credenciales, redes privadas y reservadas, IPv6, JSON anidado, coincidencia del reel, ausencia de ejecución de scripts, límites de documento y profundidad, MIME, firma y tamaño del archivo, y clasificación de errores. Sus cabeceras MP4 sintéticas sólo prueban validaciones; no se presentan como evidencia de adquisición audiovisual.

Instagram no ofrece una garantía de disponibilidad de esta página para descargas anónimas. Puede devolver una pantalla de acceso o limitar una IP, y puede cambiar la estructura del JSON. En la red local de aceptación se observó una redirección a acceso al forzar una dirección IPv4; conservar la selección IPv6/IPv4 de Node permitió la descarga pública. Por eso la comprobación local debe complementarse con una invocación real desde Neon. Si el centro de datos recibe un bloqueo, el backend debe conservar el enlace y su error recuperable, sin fabricar un análisis ni copiar cookies personales para ocultar el problema.
