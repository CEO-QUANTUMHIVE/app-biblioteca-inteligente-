# Videos privados y modelos de IA

El backend usa Object Storage privado de Neon (`uploads`). Las claves se construyen exclusivamente con la identidad de la sesión: `usuarios/<sha256 del usuario>/videos/<uuid>.mp4`. El navegador recibe una firma PUT de cinco minutos para un MP4 de hasta 25 MB. Después de la subida, el backend verifica tamaño, MIME y cabecera MP4 antes de generar una firma GET temporal para el modelo. La base conserva la clave; las firmas vencen y no deben guardarse ni registrarse en logs.

Las variables privadas de Neon son `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `NEON_AI_GATEWAY_BASE_URL` y `NEON_AI_GATEWAY_TOKEN`. `BIBLIOTECA_BUCKET` permite cambiar `uploads`. Ninguna variable privada lleva prefijo `VITE_`.

`IA_PROVEEDOR=neon` es la configuración predeterminada. Cada llamada consulta `/v1/models`, descarta modelos bloqueados y exige precios de entrada y salida iguales a cero. Un precio ausente se considera desconocido. `IA_MODELO_CHAT` y `IA_MODELO_VIDEO` permiten elegir un modelo concreto del catálogo; un análisis de video exige modalidad `video`. No hay cambio silencioso de proveedor ni compra de créditos. Si una organización decide usar su saldo existente, `IA_PERMITIR_MODELOS_PAGOS=true` habilita explícitamente modelos con precio; este ajuste puede consumir créditos y no se activa por defecto.

Neon AI Gateway está disponible en Free pero normalmente requiere créditos prepagos. Habilitar el servicio no demuestra que una inferencia sea gratuita ni que haya un modelo de video habilitado. Un error de acceso o saldo queda visible; nunca se reemplaza por una respuesta de demostración.

El proveedor elegido para el desarrollo local es **FreeLLMAPI** instalado en
esta PC: `IA_PROVEEDOR=freellmapi`, `FREELLMAPI_BASE_URL` y su clave unificada
`FREELLMAPI_API_KEY`. Se verificó una respuesta real con
`IA_MODELO_CHAT=qwen3.8-27b`. No se leen ni se copian las claves individuales
de sus proveedores. Su catálogo se filtra por `execution_status=ready`;
las modalidades que no declara no se inventan. Los precios del pool se
delegan al contrato de proveedores gratuitos de FreeLLMAPI y sus cupos; la
app no cambia esos proveedores ni registra compras.

`node --import tsx scripts/conectar-freellmapi.ts --guardar --activar-local`
reutiliza, en modo de sólo lectura, la clave de cliente de la instalación
Windows Store y prepara la API local. El script conserva las credenciales
Neon y no imprime secretos. La clave se guarda sólo en `.env.local` ignorado
por Git. La PC y FreeLLMAPI deben estar encendidos para este recorrido.

Neon Functions no puede alcanzar el localhost de esta PC. Para desplegar
este proveedor hace falta `FREELLMAPI_URL_REMOTA` con una API HTTPS privada
de autenticación; `neon.ts` exige esa variable antes de tocar el remoto.
No se abrió un túnel público ni se cambió la configuración de FreeLLMAPI.
La función ya desplegada conserva su proveedor Neon anterior sin saldo.

OpenRouter permanece como alternativa optativa, no seleccionada, con
`IA_PROVEEDOR=openrouter` y su clave. No hay un modelo audiovisual
predeterminado: `IA_MODELO_VIDEO` requiere validación de entrada real, audio
y condiciones del proveedor. El endpoint gratuito Nemotron de OpenRouter
excluye información personal como rostros y voces; no se eligió como ruta
automática para los reels personales. Un modelo con visión no demuestra
por sí mismo comprensión del audio.

Los cupos y arrendamientos globales se conservan en PostgreSQL. El helper
propaga HTTP 429 y `Retry-After`, sin reintentos ilimitados. Esto no equivale
a una cola durable de adquisición y procesamiento de videos.

Un enlace de Instagram no es un archivo de video. Este módulo no descarga URLs arbitrarias ni promete eludir restricciones de plataformas. El recorrido audiovisual requiere un MP4 obtenido legítimamente y subido al almacenamiento. La adquisición automática a partir de un enlace compartido sigue necesitando un proveedor/recorrido verificado. Una ingesta pendiente no debe marcarse `guardado` por tener título o metadatos.

El asistente recibe solo los recursos ya seleccionados por el backend para el usuario autenticado. El texto de los reels se trata como dato no confiable. Las referencias se construyen con IDs, títulos y URLs del contexto; una fuente ajena, pendiente o inventada hace fallar la validación. Las marcas temporales son `null` porque este formato no conserva evidencia temporal. Este helper no ejecuta cambios de biblioteca ni recuerda preferencias por su cuenta; devuelve `acciones_propuestas: []`.

Los tests unitarios verifican aislamiento de claves, tamaño/MIME, selección sin gasto implícito, estructura del análisis, referencias y sanitización de errores. No prueban que Neon o un modelo remoto estén operativos. Para eso se necesita una subida/lectura real, catálogo real e inferencia real desde la función desplegada con una sesión autenticada.

Fuentes oficiales consultadas el 2 de diciembre de 2026: [S3 compatible de Neon](https://neon.com/docs/storage/s3-compatibility), [Neon AI Gateway](https://neon.com/docs/ai-gateway/overview), [créditos del Gateway](https://neon.com/docs/ai-gateway/prepaid-credits), [catálogo de modelos](https://neon.com/docs/ai-gateway/models) y [video en OpenRouter](https://openrouter.ai/docs/guides/overview/multimodal/videos).
