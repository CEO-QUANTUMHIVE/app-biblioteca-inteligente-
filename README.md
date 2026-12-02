# Biblioteca Inteligente — PWA Frontend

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

### 2. Backend externo pendiente de conexión en despliegue
- El backend definitivo (Node + Neon PostgreSQL + autenticación + descarga de video + Qwen + búsqueda y asistente) se enrutará bajo `/api/*` y `POST /share-target` en el mismo dominio según [`CONTRATO_API.md`](./CONTRATO_API.md).
- Los archivos `server.ts` y `server/*` permanecen únicamente como referencia de transición y para entorno local de desarrollo.

### 3. Recorrido real en Android pendiente de verificación física
- El funcionamiento de interfaz, tema claro/oscuro, asistente, preservación de enlace pendiente tras login y compilación se verificó en Chromium local.
- La recepción real desde el *Share Sheet* de Android requiere el despliegue HTTPS en `https://biblioteca.quantumhive.com.ar` con el backend externo conectado.

---

## Variables de entorno del frontend

Revisar [`.env.example`](./.env.example):
- `VITE_API_BASE_URL`: vacío por defecto para usar `/api/*` bajo el mismo dominio (no es necesario definirlo).
- `VITE_DEMO_MODE`: `'true'` (por defecto) o `'false'` para habilitar o deshabilitar el acceso explícito al modo demostración.

---

## Comandos y exportación para GitHub

```bash
npm install --no-audit --no-fund
npm test
npm run lint
npm run build
```

Al no haber repositorio Git inicializado en el entorno de trabajo, se generó el paquete limpio listo para incorporar a GitHub:
- `biblioteca-inteligente-frontend.tar.gz` (código fuente completo, configuración PWA, `CONTRATO_API.md` y documentación, excluyendo `node_modules`, `dist` y archivos temporales).
