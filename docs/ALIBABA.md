# Alibaba Cloud Model Studio

`backend/alibaba.ts` implementa el transporte de texto para Model Studio.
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

1. Buscar `qwen3.8-flash` y comprobar cuota y fecha vigentes.
2. Activar **Free Quota Only** para ese modelo.
3. Esperar la aplicación del cambio y comprobar que figura habilitado.

Después de esa comprobación, el operador configura en el servidor:

```dotenv
IA_PROVEEDOR=alibaba
ALIBABA_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1
ALIBABA_API_KEY=secreto_solo_del_servidor
IA_MODELO_CHAT=qwen3.8-flash
ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO=true
ALIBABA_MODELOS_CUOTA_GRATUITA=qwen3.8-flash
```

Las dos últimas variables son una declaración local del control ya
verificado; **no activan el ajuste remoto ni consultan el saldo**. No deben
marcarse por haber recibido únicamente la clave. Si la protección devuelve
`AllocationQuota.FreeTierOnly`, la aplicación se detiene y no habilita pago.

La CLI oficial `bailian-cli` también permite la comprobación con una sesión
de consola autorizada. Preferir el inicio OAuth de consola disponible en
la versión instalada. El flujo `--console` puede crear y guardar una clave
de inferencia adicional: no usarlo automáticamente para consultar cuotas.

```text
bl usage free --model qwen3.8-flash --output json
bl usage freetier --model qwen3.8-flash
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
que no esté truncada. Las referencias siguen sujetas al validador documental
de la biblioteca. El catálogo no se marca con `pricing=0`: estos modelos
pueden tener precio aunque haya una prueba gratuita.

El soporte de video y audio **no fue implementado ni probado por este
adaptador**. Qwen-VL y Qwen-Omni tienen capacidades diferentes; una ficha de
catálogo o un archivo MP4 no prueba que se haya escuchado el audio. El
adaptador de texto rechaza bloques multimedia antes de consumir inferencias.

Fuentes oficiales consultadas el 2 de diciembre de 2026:
[cuota y protección](https://www.alibabacloud.com/help/en/model-studio/new-free-quota),
[API de chat](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions),
[CLI de uso](https://www.alibabacloud.com/help/en/model-studio/cli/usage-quota)
y [autenticación de consola](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/cli/installation).
