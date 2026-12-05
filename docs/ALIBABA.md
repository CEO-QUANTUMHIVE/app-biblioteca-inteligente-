# Alibaba Cloud Model Studio

`backend/alibaba.ts` implementa el transporte de texto y video para Model Studio.
Permite consultar el catálogo y bloquea la inferencia mientras no se haya
verificado su protección de presupuesto. No conserva claves ni imprime
respuestas de error externas.

## Presupuesto y activación

La cuota de prueba internacional corresponde a **Singapur**. Tiene vigencia
limitada; al agotarse o vencer, las invocaciones pueden pasar a facturación.
La protección remota **Free Quota Only** está desactivada de origen y debe
habilitarse para cada modelo que utilice la aplicación. Una clave API por
sí sola no prueba el estado de ese ajuste.

En la [página de cuota gratuita de Singapur](https://modelstudio.console.alibabacloud.com/ap-southeast-1/costing-balance/free-quota):

1. Buscar `qwen3.8-omni-flash` y comprobar cuota y fecha vigentes.
2. Activar **Free Quota Only** para ese modelo.
3. Esperar la aplicación del cambio y comprobar que figura habilitado.

Después de esa comprobación, el operador configura en el servidor:

```dotenv
IA_PROVEEDOR=alibaba
ALIBABA_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1
ALIBABA_API_KEY=secreto_solo_del_servidor
IA_MODELO_CHAT=qwen3.8-omni-flash
IA_MODELO_VIDEO=qwen3.8-omni-flash
ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO=true
ALIBABA_MODELOS_CUOTA_GRATUITA=qwen3.8-omni-flash
ALIBABA_CUOTA_VENCE_EN=2026-12-16T00:00:00Z
```

Las dos últimas variables son una declaración local del control ya
verificado; **no activan el ajuste remoto ni consultan el saldo**. No deben
marcarse por haber recibido únicamente la clave. Si la protección devuelve
`AllocationQuota.FreeTierOnly`, la aplicación se detiene y no habilita pago.
La vigencia es una fecha ISO UTC conservadora comprobada por el operador:
si está presente pero es inválida o venció, también se bloquea la inferencia.
La omisión se admite por compatibilidad; un despliegue real debe declararla.

El operador comprobó una cuota de un millón de tokens de Omni, con fecha de
vencimiento 16 de diciembre de 2026, y releyó `autoStop:true` después de
activar Free Quota Only. Esto no habilita `qwen3.8-flash`, cuya cuota no quedó
confirmada. La clave de modelos y la identidad que administra la protección
deben corresponder a la misma cuenta; una respuesta del catálogo no prueba
esa vinculación.

La CLI oficial `bailian-cli` también permite la comprobación con una sesión
de consola autorizada. Preferir el inicio OAuth de consola disponible en
la versión instalada, o inyectar AK/SK autorizados por entorno privado para
que el CLI obtenga un ticket temporal. El flujo `--console` puede crear y guardar una clave
de inferencia adicional: no usarlo automáticamente para consultar cuotas.

```text
bl usage free --model qwen3.8-omni-flash --console-site international --console-region ap-southeast-1 --output json
bl usage freetier --on --model qwen3.8-omni-flash --yes --console-site international --console-region ap-southeast-1 --output json
```

Esas operaciones de consola requieren una sesión de consola; la clave de
inferencia no basta. El adaptador no instala ni inicia esa sesión.

## Regiones, formato y límites

Model Studio acepta el contrato OpenAI `/chat/completions`. Los endpoints
por workspace tienen la forma
`https://<workspace>.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`.
Existen regiones distintas y las claves no se intercambian entre ellas;
los hosts anteriores `dashscope-*` siguen admitidos. El adaptador acepta
sólo dominios oficiales HTTPS con la ruta exacta, sin redirecciones.

El helper de texto solicita JSON, limita la salida a 1800 tokens y valida
que no esté truncada. Omni usa explícitamente `reasoning_effort:none`,
`stream:false`, `modalities:["text"]` y JSON Mode. No se reenvían opciones
arbitrarias de búsqueda web o herramientas. Las referencias siguen sujetas al validador documental
de la biblioteca. El catálogo no se marca con `pricing=0`: estos modelos
pueden tener precio aunque haya una prueba gratuita.

`analizarVideoAlmacenado` permite ahora usar Omni con `video_url`. Verifica
la clave del propietario, el objeto privado en S3, el MIME, la cabecera MP4
y la duración `mvhd` del contenedor. Los límites son **25 MB y 180 segundos**.
Un contenedor sin duración verificable se rechaza; no se toma como prueba
una duración declarada por el navegador. Para leer esa información se
descarga desde S3 el objeto acotado por su tamaño verificado.

Omni recibe esos mismos bytes mediante `video_url.url` con el formato oficial
`data:;base64,...`. El contenido se construye en el servidor después de
comprobar el objeto propio; no se habilita una entrada pública de Base64.
La cadena completa debe ocupar **menos de 10.000.000 bytes**. Esto limita
el análisis de Omni a un archivo de aproximadamente **7,5 MB**, aunque el
almacenamiento conserve su límite de 25 MB. Si excede el límite se devuelve
`VIDEO_TAMANO_OMNI` con estado 422 y se conserva el archivo; no se hace una
llamada de prueba ni se reintenta automáticamente por URL.

El adaptador valida tamaño, sintaxis Base64 canónica, decodificación y
cabecera MP4 antes del transporte. Acepta un solo video por llamada,
únicamente con Omni, y rechaza URLs remotas como entrada de video. Los demás
proveedores conservan su transporte por URL firmada. Si una clasificación
o respuesta del asistente repite una firma S3 o datos inline privados,
se rechaza en lugar de publicarlos.

La salida de video tiene un máximo de 3000 tokens. JSON Mode garantiza
sintaxis, no el esquema: `validarClasificacion` exige los campos locales y
sus límites antes de persistirlos. La transcripción debe quedar vacía si
no se entiende el audio; no se sustituye con palabras inventadas. Las
pruebas de transporte y validación no demuestran por sí mismas una
inferencia audiovisual real: esa prueba sigue siendo parte de la
aceptación contra Alibaba y la biblioteca del usuario.

Un diagnóstico aislado contra Alibaba comparó el mismo MP4 de 2.974.768
bytes y 36,735 segundos. La entrada por URL firmada devolvió 400
`invalid_parameter_error` después de unos 123 segundos; la entrada Base64
devolvió 200 y una clasificación válida en unos 18 segundos. Esa prueba
no persistió la clasificación y no sustituye la aceptación del recorrido
automático de la PWA, la cola y Neon. Motivó elegir inline de antemano,
sin duplicar llamadas del modelo como fallback.

Un enlace de Instagram apunta a una página. Obtener el MP4 y almacenarlo
antes del análisis es una etapa separada; pasar ese enlace como texto no
demuestra que el modelo haya observado el reel.

Fuentes oficiales consultadas durante esta integración:
[cuota y protección](https://www.alibabacloud.com/help/en/model-studio/new-free-quota),
[API de chat](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions),
[CLI de uso](https://www.alibabacloud.com/help/en/model-studio/cli/usage-quota)
[autenticación de consola](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/cli/installation)
y [Omni: video, audio y JSON Mode](https://www.alibabacloud.com/help/en/model-studio/qwen-omni).
