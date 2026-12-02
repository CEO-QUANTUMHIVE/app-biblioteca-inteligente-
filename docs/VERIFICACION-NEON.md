# Verificación de la integración Neon

La configuración de un servicio y la existencia de sus variables no demuestran que el recorrido funciona. Esta guía distingue pruebas locales de las solicitudes reales contra Neon. No hay datos de ejemplo que sustituyan errores del backend.

## Comandos

Desde la raíz de esta app:

```powershell
npm run build
npm run lint
node scripts/ejecutar-pruebas.mjs
npm run dev
```

El ejecutor encuentra `src/**/*.test.ts` y `backend/**/*.test.ts`, ordena las rutas e invoca Node con `tsx` sin usar `find`, sustituciones de shell ni comandos exclusivos de Unix. Devuelve un código distinto de cero si alguna prueba falla.

Para la verificación de los servicios reales:

```powershell
npx tsx scripts/probar-servicios.ts --crear-datos-prueba
```

El script carga `.env.local` y después `.env`, sin sobrescribir variables existentes ni imprimir sus valores. Usa `functionBaseUrl('biblioteca')` con las variables obtenidas de Neon. Para apuntar a un proxy local o un despliegue distinto, se puede definir `NEON_PRUEBA_API_URL`. `NEON_PRUEBA_ORIGEN` debe coincidir con un origen autorizado para Auth y Realtime; su valor predeterminado es `http://localhost:3000`.

La opción `--crear-datos-prueba` autoriza al ejecutor a crear dos cuentas desechables, colecciones, ingestas, una conversación y un objeto pequeño. Las direcciones utilizan el dominio reservado `example.invalid`. Si la política de Auth exige verificación de email o rechaza ese dominio, la prueba de Auth falla y las pruebas dependientes quedan pendientes; el script no evita esa política. No imprime contraseñas, cookies, JWT, capacidades selladas, URLs firmadas ni respuestas externas completas. No borra cuentas ni objetos al terminar.

El script no compra créditos. Una inferencia sin saldo, sin modelo gratuito compatible o sin credencial configurada es una prueba fallida, incluso si el catálogo de modelos respondió. El código de salida global es distinto de cero mientras falte una comprobación.

## Qué comprueba

| Servicio | Evidencia necesaria |
| --- | --- |
| Functions | `/api/salud` responde; `/api/recursos` y el sellado de Realtime rechazan al visitante anónimo con `401`. |
| Auth | Alta, cierre, ingreso con contraseña y obtención de JWT para dos usuarios; Functions identifica correctamente a ambos. |
| Postgres | Una colección creada por API existe en PostgreSQL al consultar por su ID y propietario. El segundo usuario no puede verla ni modificarla. La ingesta es idempotente y sus detalles son privados. |
| Object Storage | Subida real con URL firmada, lectura real que conserva los bytes y rechazo tanto de lectura pública como de firma por otro usuario. El contenido es un texto inocuo de prueba con MIME de subida de video: no se presenta como un video analizado. |
| Realtime | Dos consultas selladas entregan instantáneas separadas por usuario, una ingesta nueva aparece por WebSocket y se puede renovar la capacidad con otra petición autenticada. |
| AI Gateway | El catálogo contiene modelos y, por separado, una inferencia del asistente produce un mensaje persistido sin referencias inventadas. |

No se declara el recorrido audiovisual operativo con una prueba de almacenamiento ni con una respuesta textual del asistente. Obtener el MP4 de un enlace social y analizar sus imágenes y audio requiere su propia comprobación con contenido real y un proveedor disponible.

Para comprobar el acceso desde la interfaz publicada, sin inferencias:

```powershell
$env:NEON_PRUEBA_UI_ORIGENES = 'https://biblioteca.quantumhive.com.ar,http://127.0.0.1:3000'
npx tsx scripts/probar-acceso.ts --crear-cuenta
```

Esta opción crea **una sola cuenta** en el primer origen y reutiliza esa cuenta en el segundo. Verifica registro o ingreso, perfil real, biblioteca, recarga, cierre de sesión confirmado por Neon, nuevo ingreso en el mismo origen y otra recarga. Para reutilizar una cuenta existente, se omite `--crear-cuenta` y se suministran `NEON_PRUEBA_UI_CORREO` y `NEON_PRUEBA_UI_CLAVE` por entorno privado. No importa archivos `/src/` desde el navegador y sirve para un bundle de producción. No imprime datos de acceso, cookies, identificadores personales ni JWT. La última evidencia se conserva en `.data/prueba-acceso-cierre.log`.

## Aislamiento de Realtime

`backend/tiempo-real.ts` define una consulta con parámetro `$1` que selecciona únicamente el progreso de las cien ingestas más recientes de la identidad autenticada. El ID se obtiene de la sesión verificada en el backend. No se aceptan SQL, nombres de tabla, propietarios ni parámetros de autorización enviados por el navegador.

El endpoint `POST /api/tiempo-real/ingestas` debe ejecutarse después del middleware de autenticación y responder con `Cache-Control: no-store`. Devuelve `{ url, consulta }`: la URL es pública y la consulta es una capacidad cifrada de corta duración. La capacidad se mantiene en memoria y nunca se almacena en una URL, en `localStorage` ni en los registros.

El servicio aún no admite tablas con RLS en las consultas en vivo. La autorización se expresa dentro del SQL sellado y en cada petición a la API; no se interpreta la ausencia de RLS como acceso público. Las tablas necesitan una clave primaria para tener una identidad de réplica estable. Véase la [guía oficial de consultas y autorización](https://neon.com/docs/realtime/guides/queries.md).

`src/services/tiempoReal.ts` comparte una conexión por URL mientras existan suscriptores, renueva diez segundos antes del vencimiento y cierra una suscripción si cambian su URL o su huella de consulta. La API puede recurrir al sondeo cuando falla la conexión. Al cerrar o cambiar la sesión debe llamar a `cerrarTiempoReal()` para descartar conexiones y datos de la identidad anterior. Véase la [guía oficial de suscripciones](https://neon.com/docs/realtime/guides/subscribing.md).

## Estado actual de la evidencia — 2 de diciembre de 2026

- Pruebas unitarias: **49 aprobadas, 0 fallidas**; `npm run lint` y
  `npm run build`, código 0.
- El frontend se publica por un Worker de Cloudflare en
  `https://biblioteca.quantumhive.com.ar`, con HTTPS y las rutas `/api/*`
  dirigidas a la función de Neon. El dominio sirve la aplicación sin
  redirigir al usuario a un túnel temporal.
- La autenticación usa el proxy del mismo origen `/api/neon-auth/*` hacia
  Neon Managed Auth. Las cookies quedan asociadas al dominio de la PWA,
  conservando sus atributos seguros. El proxy limita operaciones, destino,
  tamaño de solicitudes y orígenes, y cuenta con ocho pruebas unitarias.
- `scripts/probar-acceso.ts --crear-cuenta` terminó con **código 0** y
  **APROBADO en ambos orígenes**, dominio público y `127.0.0.1:3000`.
  Creó una sola cuenta en el dominio público y la reutilizó en local:
  registro/ingreso, perfil persistido, onboarding, biblioteca, recarga,
  cierre con sesión vacía confirmada, nuevo ingreso en el mismo origen,
  recuperación de la misma identidad y otra recarga. Registro, cierre,
  ingreso y consultas autenticadas respondieron 200. Los 401 de `/token`
  anteriores al ingreso o posteriores al cierre son esperados. No hubo
  errores JavaScript, fallos de red ni respuestas HTTP inesperadas;
  las solicitudes canceladas al navegar se informan por separado.
  Evidencia: `.data/prueba-acceso-cierre.log`, sin credenciales ni
  inferencias. El navegador fue Chrome real con contexto limpio y vista
  móvil; no sustituye una prueba de la PWA instalada en Android.
- La base remota ya contiene **21 tablas**; las migraciones aditivas 001 y
  002 están aplicadas. `scripts/verificar-base.ts` comprobó las doce tablas
  de biblioteca y las tablas de `neon_auth`, con salida 0. Las identidades
  y los perfiles de biblioteca existen en Neon. Un error de ingreso no
  significa que falte crear la base.
- El proveedor remoto configurado para IA es **Alibaba Model Studio**,
  pero las inferencias permanecen bloqueadas hasta comprobar y activar
  `Free Quota Only` para el modelo autorizado. Un catálogo de modelos
  accesible no prueba cuota gratuita ni una inferencia. No se activaron
  pagos ni se presenta el Gateway de Neon como proveedor actual de chat.
- La recepción desde el menú Compartir de Android y la actualización de
  la PWA instalada todavía requieren una prueba en un teléfono físico.

## Evidencia histórica conservada

Los resultados siguientes corresponden a configuraciones y ejecuciones
anteriores; no certifican por sí mismos el proveedor de IA remoto actual.

- Una ejecución previa de `npm test` aprobó 33 pruebas; `npm run build`
  terminó con código 0 y generó `dist/sw.js`. El paquete principal mostró
  una advertencia de tamaño de 713 kB; la auditoría npm registró cuatro
  avisos moderados transitivos de PWA/build, sin corrección compatible
  automática disponible. No se ejecutó `--force`.
- `neon deploy --env .env.local` desplegó las funciones `hello` y
  `biblioteca` en `long-salad-31969469`, rama `production`; descargó 15
  variables privadas. Se aplicaron las migraciones aditivas 001 y 002.
- Prueba histórica con Gateway: **6 de 7 aprobadas**, salida global 1 porque la
  inferencia no pasó. Pasaron Functions con rechazo anónimo, dos cuentas
  Auth, persistencia y aislamiento PostgreSQL, PUT/GET privado de Storage,
  instantáneas/mutación/renovación Realtime y catálogo Gateway. Falló la
  inferencia del asistente con HTTP 503: no hay créditos/modelo gratuito
  habilitado en el Gateway de esta cuenta. No se compraron créditos.
- Realtime necesitó declarar sus dos variables explícitamente en el env de
  la función; el sellado local por sí solo no detectaba esta falta remota.
- Chrome detectó CORS incompleto después del alta y obtención de JWT:
  la API necesitaba `Access-Control-Allow-Credentials: true` para el cliente
  existente y el origen local `127.0.0.1:3000` en su lista explícita. Se
  corrigieron ambos y se agregaron dos pruebas de regresión.
- Antes de la publicación, `npm run dev` inició la PWA en `127.0.0.1:3000` (HTTP 200) y la API en
  `localhost:3001`, `/api/salud` respondió JSON. El dominio de producción se
  agregó a los orígenes de Auth; no se cambió DNS ni se publicó el frontend.
- Las tres ejecuciones completas de servicios crearon seis cuentas de prueba
  y sus colecciones, ingestas, conversaciones y objetos pequeños. Se
  cerraron sus sesiones. Las iteraciones de navegador crearon otras cinco
  cuentas de prueba; sus contextos de navegador se cerraron. Los datos se
  conservaron siguiendo la regla de no borrar.
- Prueba histórica en Chrome con la API local y FreeLLMAPI: **6/6 aprobadas**,
  código 0. Verifica enlace anterior al login, alta y JWT real, ingesta en
  PostgreSQL con análisis pendiente, persistencia tras recargar, logout/login
  y chat con respuesta real e historial persistido. El script es
  `node --import tsx scripts/probar-interfaz.ts --probar-asistente`.
- Se reutilizó FreeLLMAPI de Windows Store, puerto 31415, sin modificar
  proveedores ni extraer sus claves individuales. Una prueba directa y el
  chat de la PWA recibieron respuestas reales de `qwen3.8-27b`. La clave
  unificada sólo está en el entorno privado de la app.
- En esa ejecución histórica la API local usaba FreeLLMAPI de la PC para
  chat y la función remota conservaba el Gateway de Neon sin saldo.
  `localhost` nunca se publicó como si fuera accesible desde la nube.
  Esos resultados no demuestran una inferencia en el despliegue actual.
