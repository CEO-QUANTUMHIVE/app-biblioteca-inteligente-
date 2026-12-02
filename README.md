# Biblioteca Inteligente

PWA móvil-first instalable en Android (con **Web Share Target API**) que convierte los reels compartidos desde Instagram, TikTok, YouTube Shorts, Facebook y Threads en una biblioteca personal de conocimiento organizada automáticamente por inteligencia artificial.

---

## Requisitos e inicio local

1. **Requisitos**: Node.js 22+ y una clave `GEMINI_API_KEY` configurada en el entorno del servidor (ver `.env.example`, sin secretos en el repositorio).
2. **Instalación**:
   ```bash
   npm install
   ```
3. **Ejecución en desarrollo** (servidor Express + middleware Vite en puerto `3000`):
   ```bash
   npm run dev
   ```
4. **Pruebas unitarias** (parser de enlaces compartidos, canonicalización, búsqueda conceptual e idempotencia):
   ```bash
   npm test
   ```
5. **Compilación de producción**:
   ```bash
   npm run build
   npm start
   ```

---

## Verificación de instalación y Web Share Target en Android

Para probar el recorrido real en un teléfono Android:

1. Publicá la aplicación en un dominio propio con **HTTPS obligatorio** (Cloud Run, Fly.io, Railway, Render o VPS con Caddy/Nginx + TLS). *Nota: Android Chrome no registra `share_target` sobre HTTP plano ni dentro de iframes embebidos.*
2. Abrí `https://tu-dominio.com` o `https://tu-dominio.com/instalar` desde **Google Chrome en Android**.
3. Tocá **“Instalar Biblioteca”** (o en el menú de Chrome `⋮` -> **Instalar aplicación**).
4. Abrí la app instalada por primera vez, creá tu cuenta o iniciá sesión y tocá **“Entendido, abrir mi biblioteca”**.
5. Abrí **Instagram** (o TikTok / YouTube), elegí un reel y tocá **Compartir**.
6. Seleccioná **Biblioteca Inteligente** en la hoja de compartir del sistema.
7. Verificá que aparece inmediatamente **“Reel recibido”** con el progreso en 5 etapas, podés cerrar la app y al volver encontrarás la ficha analizada en **Mi Biblioteca**.

---

## Despliegue en producción

- **Comando de build**: `npm run build`
- **Comando de arranque**: `npm start`
- **Variables de entorno** (`.env.example`):
  - `GEMINI_API_KEY`: clave del servidor para `@google/genai` (`gemini-4-hydrogen`). Nunca se expone al navegador.
  - `APP_URL`: URL pública HTTPS del dominio.
  - `SESSION_SECRET`: secreto estable para firmar sesiones entre reinicios.
  - `PORT`: puerto HTTP (por defecto `3000`).
- **Cabeceras de seguridad incluidas**: `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` y `Strict-Transport-Security` en producción.
- **Páginas legales y privacidad incluidas**: `/privacidad`, `/terminos`, `/eliminar-cuenta`.

---

## Elementos preparados para conectar con backend externo de escala

Esta aplicación incluye un backend real funcional con SQLite local (`.data/biblioteca.db`), cola en proceso y Gemini en servidor. Al migrar a infraestructura distribuida de producción, conectá estos 5 componentes externos:

1. **Autenticación y base multi-región con RLS nativo (Supabase Auth + PostgreSQL)**:
   - Reemplazar las tablas locales en `server/db.ts` y `server/auth.ts` por PostgreSQL + Supabase Auth activando políticas `Row Level Security` (`workspace_id` / `user_id = auth.uid()`).
2. **Cola durable distribuida (BullMQ + Redis / Cloud Tasks / Inngest)**:
   - Reemplazar la cola en memoria + SQLite (`server/worker.ts`) por un broker externo para reintentos con backoff ante reinicios o múltiples réplicas.
3. **Worker extractor multimedia (`yt-dlp` / API oficial o proxies residenciales)**:
   - Instagram y TikTok restringen descargas directas desde IPs de datacenter. El módulo `server/extractor.ts` hoy extrae oEmbed y OpenGraph públicos; conectar un worker dedicado permite descargar MP4/audio para transcripción completa con `gemini-3.5-transcribe`.
4. **Almacenamiento de objetos (S3 / Supabase Storage / GCS)**:
   - Persistir copias de miniaturas y clips extraídos para evitar que caduquen las URLs firmadas de redes sociales.
5. **Búsqueda vectorial con embeddings (`pgvector` + `gemini-embedding-2`)**:
   - Complementar `semanticSearchResources` (`server/ai.ts`) con índices `pgvector` para bibliotecas con miles de reels.
