# Azure OpenAI para analizar reels

## Por qué dejó de analizar (diagnóstico del 22 de diciembre de 2026)

- El único proveedor que analizó un reel real fue Alibaba Model Studio con
  `qwen3.8-omni-flash` (ver `FLUJO-GRATUITO.md`, 4 de diciembre).
- `neon.ts` exige `ALIBABA_CUOTA_VENCE_EN` con ese proveedor y la documentación
  registra el corte de la cuota gratuita el **16/12/2026**. Pasada esa fecha,
  `exigirCuotaGratuitaAlibaba` bloquea toda inferencia (`ALIBABA_CUOTA_VENCIDA`)
  antes de enviar nada. No se comprobó contra las variables ni los registros de
  producción: es la causa que explica el código y la documentación.
- `backend/ejecutor.ts` exigía la guardia de Alibaba aunque el proveedor fuera
  otro, así que la cola automática no podía usar ningún otro proveedor. Corregido.
- Otros motivos que siguen vigentes y no dependen del proveedor: la descarga
  desde Instagram puede ser rechazada (`INSTAGRAM_REQUIERE_ACCESO`), y la cola
  automática sólo corre con `PROCESAMIENTO_AUTOMATICO=true`.

## Qué acepta Azure (documentación de Microsoft, consultada el 22/12/2026)

- Modelos con visión (series GPT-4o, GPT-4.1, GPT-5 y o): reciben **imágenes**
  JPEG, PNG, GIF o WEBP, hasta 10 por solicitud y 20 MB cada una. La guía no
  documenta entrada de video:
  https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/gpt-with-vision
- Transcripción: acepta mp3, mp4, mpeg, mpga, m4a, wav y webm de hasta 25 MB:
  https://learn.microsoft.com/en-us/azure/foundry/openai/whisper-quickstart
- Cuotas: la suscripción en Free tier (Tier 0) no puede pedir aumentos y la
  página no publica sus límites por modelo:
  https://learn.microsoft.com/en-us/azure/ai-foundry/openai/quotas-limits

## Cómo analiza el proveedor `azure`

1. Verifica el MP4 privado (dueño, MIME, cabecera, duración ≤ 180 s).
2. Con `FFMPEG_RUTA`: saca `AZURE_VIDEO_CUADROS` cuadros JPEG (1 a 10, en el
   centro de cada tramo del video) y copia la pista de audio a M4A, en un
   directorio temporal propio que se borra al terminar.
3. Transcribe el audio con `AZURE_OPENAI_DESPLIEGUE_AUDIO` (opcional).
4. Envía cuadros + transcripción al despliegue `AZURE_OPENAI_DESPLIEGUE_VIDEO`
   con salida JSON y guarda la transcripción del servicio de audio, no una
   reescritura del modelo.

Cada análisis hace hasta dos llamadas a Azure (transcripción y chat) y reserva
una sola vez el cupo global de la app (45 por 24 horas).

Sin FFmpeg (caso de Neon Functions, ver `VIDEO-GRANDE.md`) el análisis se
detiene con `VIDEO_CUADROS_SIN_CONFIGURAR`. Sólo si se declara
`AZURE_VIDEO_PERMITIR_SOLO_AUDIO=true` analiza el audio del MP4 (hasta 25 MB)
sin ver la imagen, y se lo indica al modelo.

`AZURE_OPENAI_CONSUMO_AUTORIZADO=true` es obligatorio para inferir: Azure gasta
el crédito de la suscripción y una clave sola no lo autoriza.

## Pendiente, sin verificar

- Ninguna llamada real a Azure: las pruebas usan un proveedor simulado.
- Qué modelos y cuánta cuota tiene la suscripción de prueba: se ve en el portal
  de Azure (Cuotas) o con `az cognitiveservices usage list -l <región>`.
- Si el despliegue acepta `max_completion_tokens` con la versión de API elegida;
  si no, `AZURE_OPENAI_PARAMETRO_TOKENS=max_tokens`.
- Ejecutar con FFmpeg en el servidor de producción.
