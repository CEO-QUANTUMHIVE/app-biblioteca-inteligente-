# Biblioteca Inteligente — PWA y backend Neon

## Integración Neon del 2 de diciembre de 2026

La API de esta rama está en `backend/api.ts` y se despliega como la función
`biblioteca` con `neon.ts`. Usa PostgreSQL privado por usuario, identidad de
Neon Auth, un bucket privado para MP4 y consultas Realtime selladas por el
servidor. La interfaz conserva su diseño y conecta mediante JWT renovado en
memoria; las credenciales de base, almacenamiento y proveedores no se compilan
en el frontend.

El frontend está publicado en `https://biblioteca.quantumhive.com.ar`.
El botón **Actualizar app**, visible en acceso, instalación y Perfil,
comprueba y aplica una versión nueva conservando el almacenamiento y la
misma instalación. Ver [actualizaciones](docs/ACTUALIZACION-PWA.md).
El registro y el ingreso usan `/api/neon-auth/*` bajo ese mismo dominio,
con cookies seguras propias; Neon sigue administrando las identidades.
La contraseña de registro requiere al menos ocho caracteres. El perfil
se crea en PostgreSQL a partir de la identidad verificada, sin una base
de usuarios paralela ni datos de demostración como sustituto.

```bash
npm install
neon login
neon deploy --env .env.local
npm run db:migrar
npm run entorno
npm run dev
```

`npm run dev` inicia la PWA en el puerto 3000 y una API local en el 3001.
`npm start` inicia sólo la API. `npm run referencia` conserva el servidor
SQLite anterior para consulta y transición; la app usa el backend Neon.
`npm run entorno` deriva las URLs públicas desde las variables obtenidas por
Neon sin reemplazar valores existentes. `npm run build` genera `dist` para
un alojamiento estático separado. Neon despliega el backend, no publica la
PWA ni cambia el DNS del dominio.

### Límites actuales

- Compartir una URL crea una ingesta privada e idempotente, con análisis
  pendiente. La descarga automática desde Instagram todavía necesita un
  proveedor de adquisición; no se simula el contenido del reel.
- La API permite cargar un MP4 privado y solicitar su análisis real. La
  interfaz de subida manual de MP4 todavía no está implementada.
- El desarrollo local usa **FreeLLMAPI** de esta PC en el puerto 31415,
  reutilizando su clave unificada. Se verificó una respuesta real con Qwen
  3.8 27B; no se necesita una nueva clave de OpenRouter. AI Gateway queda
  habilitado en Neon sin saldo, pero no se usa para el chat local. No se
  compraron créditos ni se cambiaron los proveedores de FreeLLMAPI.
- Para usar FreeLLMAPI desde la función en la nube hace falta una dirección
  HTTPS accesible desde Neon. El despliegue exige `FREELLMAPI_URL_REMOTA`;
  no copia el localhost de esta PC al servidor remoto. El análisis de audio
  y video por ese router sigue pendiente de validación.
- La función pública tiene Alibaba Model Studio como proveedor, con su
  clave guardada como secreto del servidor. Las inferencias permanecen
  bloqueadas hasta comprobar la cuota vigente y activar `Free Quota Only`
  para el modelo. El registro y la biblioteca no dependen de esa inferencia.
- Los límites globales persistentes son 18 solicitudes/minuto, 45/24 horas y
  una inferencia simultánea; no hay tope individual de 10 inferencias/24 horas.
  Los intentos fallidos también cuentan. Esto protege el cupo del proveedor;
  no constituye una garantía de capacidad para una app masiva.
- El asistente persiste conversaciones y fundamenta referencias cuando hay
  recursos analizados y un modelo disponible. Las acciones propuestas,
  su reversión y el aprendizaje de preferencias siguen pendientes. La baja
  cuenta con solicitud verificada y limpieza durable; Neon Auth requiere
  gestión administrativa de la identidad mientras su ruta de autoborrado
  devuelve404. Ver [preparación de producción](docs/PLAY-STORE.md).
  La búsqueda actual es textual PostgreSQL, no vectorial.
- El frontend HTTPS y su API están publicados en el dominio propio. El
  recorrido de instalación y Compartir en Android físico sigue pendiente
  de comprobarse en un teléfono real.

Evidencia, comandos y límites: [verificación Neon](docs/VERIFICACION-NEON.md).
Contexto federado y límites de integración: [QuantumHive](docs/FEDERACION-QUANTUMHIVE.md).
Después de cambiar el código, `npm run verificar:cambios` ejecuta tipos,
pruebas y actualización del grafo local. `npm run grafo:actualizar` actualiza
únicamente el mapa AST de código sin invocar modelos; no publica memoria
ni sustituye el registro central de QuantumCore.
Servicios y selección de modelos: [IA y almacenamiento](docs/SERVICIOS-IA.md).
Azure OpenAI (cuadros + transcripción) y diagnóstico del 22/12: [Azure](docs/AZURE.md).
Flujo gratuito actual y evidencia: [flujo gratuito](docs/FLUJO-GRATUITO.md).
Las migraciones son aditivas y llevan un procedimiento de retroceso que
conserva los datos. Los registros creados por las pruebas no se eliminan.

## Interfaz existente

Aplicación web progresiva (PWA) instalable y *mobile-first* preparada para publicarse en la raíz del dominio **`https://biblioteca.quantumhive.com.ar`**, recibir reels mediante Web Share Target (`POST /share-target` -> `/recibir`) y conectarse con el backend externo bajo `/api/*` en el mismo dominio.

---

## Publicación en `https://biblioteca.quantumhive.com.ar`

- **Raíz y rutas preservadas**: `vite.config.ts` (`base: '/'`), `manifest` (`id: '/'`, `start_url: '/'`, `scope: '/'`, `share_target.action: '/share-target'`) y Service Worker (`src/sw.ts`) preservan las rutas `/recibir`, `/asistente`, `/perfil`, `/instalar`, `/bienvenida`, `/recursos/:id` y `POST /share-target`.
- **Enrutamiento de backend en el mismo dominio (`/api/*`)**: El cliente HTTP (`src/services/apiClient.ts`) realiza todas las llamadas a rutas relativas `/api/*` por defecto. No requiere `VITE_API_BASE_URL` en producción ni para revisar la demostración.
- **Revisión previa sin backend conectado**:
  - Mientras el proxy hacia `/api/*` no esté activo en `https://biblioteca.quantumhive.com.ar`, la aplicación no considera al dominio público como una API conectada ni muestra errores falsos de JSON ante respuestas HTML.
  - Se puede recorrer toda la interfaz mediante el **Modo Demostración explícito** (`Explorar con ejemplos` o `/?autostart=1`), sin `VITE_API_BASE_URL` ni claves de Neon o modelos de IA.

---

## Estado real de implementación

### 1. Frontend implementado y aprobado para integración
- **Instalación PWA & Singletón de eventos**: `PWAInstallProvider` escucha una única vez `beforeinstallprompt` y `appinstalled`, confirmando instalación solo tras `appinstalled` o modo `standalone`. Aclara que el registro directo en el menú Compartir del sistema corresponde al **MVP en Android**.
- **Tema Claro / Oscuro**: `ThemeProvider` y `ThemeToggleButton` con variantes `dark:*` nativas de Tailwind v4 (`@custom-variant dark`) y persistencia en `localStorage` (`bi_theme`).
- **Preservación de enlace compartido previo al login**: al llegar a `/recibir` sin sesión, `src/services/pendingShare.ts` guarda el enlace en `sessionStorage` a través de `/bienvenida` (registro/login y onboarding) y lo reanuda automáticamente en `/recibir`.
- **Cola sin conexión aislada por cuenta**: `src/services/offlineQueue.ts` asocia cada envío pendiente a `accountId` (`user_id` o `'unassigned'`), nunca envía automáticamente ítems de otra cuenta ni descarta en silencio ante falta de espacio (`STORAGE_FULL`).
- **Service Worker (`src/sw.ts`)**: resuelve redirecciones offline de `POST /share-target` con URLs absolutas (`new URL(..., self.location.origin).toString()`) y excluye `/api/*` y `/share-target` del fallback SPA.
- **Navegación de 3 secciones**: **Biblioteca** (`/` con búsqueda conceptual integrada, filtros por Categorías personales y Colecciones), **Asistente** (`/asistente` con historial, contexto de reel, streaming SSE/JSON, referencias citadas, acciones reversibles y preferencias recordadas) y **Perfil** (`/perfil`).

### 2. Backend Neon y publicación del frontend
- La implementación vigente y sus límites están descritos al comienzo de este documento.
- Los archivos `server.ts` y `server/*` permanecen únicamente como referencia de transición.

### 3. Recorrido real en Android pendiente de verificación física
- El funcionamiento de interfaz, tema claro/oscuro, asistente, preservación de enlace pendiente tras login y compilación se verificó en Chromium local.
- La recepción real desde el *Share Sheet* de Android requiere comprobarse en un teléfono físico usando el dominio HTTPS publicado y su backend conectado.

---

## Variables de entorno del frontend

Revisar [`.env.example`](./.env.example):
- `VITE_API_BASE_URL`: vacío por defecto para usar `/api/*` bajo el mismo dominio (no es necesario definirlo).
- `VITE_NEON_AUTH_URL`: URL pública de Neon Auth, requerida para el inicio de sesión real.
- `VITE_DEMO_MODE`: `'false'` por defecto; `'true'` habilita el acceso explícito al modo demostración.

---

## Comandos y exportación para GitHub

```bash
npm install --no-audit --no-fund
npm test
npm run lint
npm run build
```

La integración se desarrolla en la rama `quantumcore/integracion-neon-20261202`
del repositorio de la app. Los archivos `.env*` privados, `.neon`, `dist` y
`node_modules` están excluidos de Git. Los pasos de compilación, publicación
y retroceso están en [publicación](docs/PUBLICACION.md). `/version.json`
identifica el commit del artefacto servido; no prueba por sí solo el
recorrido audiovisual ni la actualización del teléfono.
