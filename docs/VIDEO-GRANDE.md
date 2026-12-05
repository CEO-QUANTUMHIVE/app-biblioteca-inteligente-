# Preparación de videos grandes

El helper `backend/preparacion-video.ts` crea una copia H.264/AAC con imagen y audio para inferencia. Lee/escribe por pipes en memoria, conserva los bytes originales, no crea ni borra archivos, limita el resultado a menos de 7.400.000 bytes, rechaza duración mayor de 180 segundos y comprueba que duración y presencia de audio se mantengan. Timeout de cada proceso: 120 s; una sola hebra de codificación. No utiliza `-t` ni `-fs` para que la reducción no corte contenido.

## Evidencia y frontera

La PC tiene FFmpeg/ffprobe 8.1.1 Windows. **Esto no demuestra que Neon pueda ejecutar ese binario.** El runtime destino es Linux ARM64/glibc con Node.js 24. La configuración actual sólo empaqueta JavaScript y no incluye FFmpeg. Para habilitar el helper en producción se necesita construir/verificar un binario Linux ARM64 con libx264 y AAC, revisar licencia/procedencia/checksum y tamaño y validar el recorrido en Neon. No se descargó un binario externo ni se activó otro proveedor.

Prueba sintética local del 5 de diciembre, sin IA ni archivos temporales: MP4 con imagen de prueba y tono de 5 segundos, 10.263.824 bytes de entrada, 1.373.307 bytes de salida; el helper verificó que imagen, audio y duración se conservaran. También pasaron tres pruebas unitarias y TypeScript. Una primera generación de fixture de 15 segundos excedió el límite de 25 MiB y se abortó; no se usó como evidencia de compresión.

Neon permite un archivo de despliegue de hasta 10 MiB comprimidos / 64 MiB descomprimidos. Un ejecutable debe viajar por un bundler personalizado y copiarse a `/run` con permiso de ejecución; el bundle es de sólo lectura y `/tmp` no permite ejecutar. No agregar la ruta Windows como variable del backend publicado.

## Integración pendiente

`prepararVideoParaAnalisis` debe llamar al helper sólo para originales que excedan el tamaño inline, antes de `conCupoIA`, y construir la entrada inline con la copia retornada. Almacenar siempre el original privado existente. Hay que evitar que la prevalidación y la inferencia repitan descarga/transcodificación: transportar la copia ya preparada a la inferencia o persistir una referencia privada diferenciada. El MP4 de salida es fragmentado para admitir pipes; el verificador de duración actual del original no debe reaplicarse a su `mvhd` vacío: ffprobe verifica la copia completa. Todavía falta validar esa copia contra Omni real.

Fuentes oficiales consultadas el 5 de diciembre de 2026:

- [Qwen-Omni: video con audio, H.264/AAC, Base64 menor de 10 MB](https://www.alibabacloud.com/help/en/model-studio/qwen-omni).
- [Neon Functions: despliegue y límites](https://neon.com/docs/compute/functions/deploy).
- [Límites de runtime](https://neon.com/docs/compute/functions/reference/runtime-limits).

La API también admite videos mayores mediante URL, pero las pruebas anteriores con la URL firmada del bucket privado fallaron. No se reintroduce ese transporte como supuesto arreglo ni se vuelve público el MP4.
