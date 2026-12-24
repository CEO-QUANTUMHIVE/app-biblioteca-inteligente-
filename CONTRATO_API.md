# Contrato de API — Biblioteca Inteligente (PWA ↔ Backend Externo)

Este documento especifica el contrato HTTP entre la PWA (`src/services/apiClient.ts`) y su backend. La implementación Neon vigente está en `backend/`; el dominio previsto es **`https://biblioteca.quantumhive.com.ar`**.

## Implementación Neon vigente (2026-12-02)

- Alta, ingreso y cierre usan directamente el SDK de Neon Auth con
  `VITE_NEON_AUTH_URL`. Los antiguos `/api/auth/register` y `/api/auth/login`
  corresponden a la referencia SQLite, no a la función Neon. Cada llamada de
  la biblioteca envía un JWT en memoria y el servidor verifica firma, emisor
  y vencimiento. `/api/auth/me` sin token responde `401`.
- La API Neon implementa ingestas, recursos, colecciones, categorías,
  conversaciones e historial; la búsqueda es textual PostgreSQL. Las
  acciones propuestas, su reversión y el aprendizaje de preferencias siguen
  pendientes. La eliminación de cuenta responde `501` sin borrar datos.
- `POST /share-target` conserva `url`, `text`, `title` y redirige a `/recibir`;
  la página autenticada realiza la ingesta. No depende de recibir una cookie
  de sesión de Neon en el POST del sistema operativo.
- `POST /api/archivos/subida` recibe `{tipo:'video/mp4',tamano:number}` y
  devuelve `{clave,url,metodo,cabeceras,vence_en_segundos}`. La clave y las
  firmas quedan limitadas al propietario autenticado.
- `GET /api/archivos/lectura?clave=...` devuelve `{url}` firmada por cinco
  minutos. Una clave ajena responde `404`.
- `POST /api/ingestas/:id/video` recibe `{clave}` de un MP4 ya cargado,
  verifica pertenencia, tamaño y cabecera, reserva un arrendamiento y cupo
  durable, solicita análisis real y persiste su clasificación. La ingesta
  compartida por URL permanece pendiente hasta disponer del archivo y modelo.
- `POST /api/tiempo-real/ingestas` entrega `{url,consulta}` sellada para el
  usuario autenticado. La PWA la usa para progreso con sondeo de respaldo.
- `GET /api/ia/modelos` devuelve `{modelos}` sin credenciales. El catálogo
  disponible no implica inferencias habilitadas; las llamadas sin modelo o
  saldo fallan explícitamente y no generan respuestas de demostración.

Las tablas siguientes conservan el contrato de interfaz y las funciones
previstas; deben interpretarse con estas diferencias de implementación.

> **Regla de despliegue, aislamiento y configuración**
> - **Publicación en raíz**: La PWA se publica en la raíz `/` de `https://biblioteca.quantumhive.com.ar`, manteniendo las rutas SPA `/recibir`, `/asistente`, `/perfil`, `/instalar`, `/bienvenida`, `/recursos/:id` y el receptor `POST /share-target`.
> - **Mismo dominio (`/api/*`)**: El objetivo de producción es enrutar `/api/*` y `POST /share-target` hacia el backend bajo el mismo origen (`https://biblioteca.quantumhive.com.ar/api/...`) desde el proxy/plataforma de despliegue. No se requiere configurar `VITE_API_BASE_URL` en producción ni para revisar el modo demostración.
> - **Proxy vs SPA fallback**: El servidor estático/proxy **no** debe redirigir `/api/*` ni `POST /share-target` hacia `index.html`. Si `/api/*` aún no está conectado y devuelve HTML, el frontend lo detecta y no lo interpreta como respuesta válida de API.
> - **Sin secretos en frontend**: El navegador nunca solicita ni almacena claves de Neon, Qwen ni proveedores de IA.
> - **Sesión y autorización**: Todas las peticiones autenticadas envían `credentials: 'include'` y opcionalmente `Authorization: Bearer <token>` en memoria. El backend **siempre** debe derivar `user_id` y `workspace_id` desde la sesión/token autenticado; el frontend nunca envía `user_id` para autorizar lecturas ni escrituras.
> - **Modo Demostración**: Vive aislado en `src/services/demoStore.ts` únicamente cuando el usuario lo activa explícitamente (`Explorar con ejemplos` o `?autostart=1`). El frontend **nunca** cae en datos demo cuando el backend devuelve error o aún no está conectado.

---

## 1. Endpoints v1 (ya implementados en referencia local `server.ts` y esperados en el backend externo)

### Autenticación y Espacio de Trabajo
| Método | Ruta | Descripción | Respuesta esperada |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Crea usuario y su biblioteca privada (`workspace`). | `{ user: UserProfile, token?: string }` |
| `POST` | `/api/auth/login` | Inicia sesión. | `{ user: UserProfile, token?: string }` |
| `POST` | `/api/auth/logout` | Cierra sesión actual. | `204` o `{ ok: true }` |
| `GET` | `/api/auth/me` | Verifica sesión actual. Devuelve `{ user: null }` si no hay sesión. | `{ user: UserProfile \| null }` |
| `POST` | `/api/auth/onboarding` | Marca `onboarding_completado: true`. | `{ ok: true }` |
| `DELETE` | `/api/auth/account` | Elimina cuenta, workspace, fichas, ingestas y sesiones. | `204` o `{ ok: true }` |

### Web Share Target e Ingestas
| Método | Ruta | Descripción | Notas |
| --- | --- | --- | --- |
| `POST` | `/share-target` | Destino `share_target` del manifest (`application/x-www-form-urlencoded`). | Redirige (`303`) a `/recibir?ingestaId=...` si autenticado, o `/recibir?pendingUrl=...&title=...&text=...` si falta login. |
| `POST` | `/api/ingestas` | Crea ingesta idempotente (`{ url, title?, text?, origen?, idempotency_key? }`). | Devuelve `Ingesta`. Si el enlace normalizado o `external_id` ya existe en la biblioteca, devuelve `estado: "duplicado"` vinculado al recurso existente. |
| `GET` | `/api/ingestas/:id` | Estado actual de una ingesta. | `Ingesta` (`recibido` \| `pendiente` \| `descargando` \| `analizando` \| `clasificando` \| `guardado` \| `fallido` \| `duplicado`). |
| `GET` | `/api/ingestas/:id/events` | Stream SSE (`text/event-stream`) con progreso durable. | Emite `data: <Ingesta JSON>\n\n` hasta estado terminal. |
| `POST` | `/api/ingestas/:id/reintentar` | Reintenta análisis fallido (`{ contexto? }`). | `Ingesta` actualizada. |

### Recursos y Búsqueda Conceptual
| Método | Ruta | Descripción | Respuesta esperada |
| --- | --- | --- | --- |
| `GET` | `/api/recursos` | Lista recursos con filtros `?filtro=todos\|recientes\|temas\|favoritos\|colecciones&tema=...&categoria_id=...&coleccion_id=...&archivados=1`. | `{ recursos: Recurso[], temas: Array<{nombre, cantidad}>, categorias?: Categoria[], colecciones?: Coleccion[], total: number }` |
| `GET` | `/api/mapa` | Conexiones entre los reels analizados, combinaciones y temas de la biblioteca. | `{ mapa: MapaBiblioteca }` (`src/shared/mapa.ts`) |
| `GET` | `/api/recursos/:id` | Detalle de un recurso y relacionados. | `{ recurso: Recurso, relacionados: Recurso[], ingesta_id: string \| null }` |
| `PATCH` | `/api/recursos/:id` | Actualiza título, clasificación, colecciones, favorito o archivado. | `{ recurso: Recurso }` |
| `POST` | `/api/recursos/:id/reintentar` | Reencola análisis del recurso. | `{ ingesta_id: string }` |
| `GET` | `/api/buscar?q=...` | Búsqueda semántica/conceptual en la biblioteca del usuario. | `{ query: string, results: Array<{ recurso: Recurso, score: number, motivo_coincidencia: string }> }` |

---

## 2. Endpoints v2 Propuestos (Organización Adaptativa — Pendientes en Backend Externo)

> **Estado**: Consumidos por el frontend (`src/services/apiClient.ts`) y modelados en `src/shared/types.ts`. A implementar en el backend Neon/Qwen.

### Categorías Personales Adaptativas
- `GET /api/categorias` -> `{ categorias: Categoria[] }` o `Categoria[]`
  - Cada `Categoria`: `{ id: string, nombre: string, categoria_padre_id: string | null }`
  - Un recurso puede pertenecer a múltiples categorías (`recurso.categorias?: Categoria[]`).
  - Se conservan `tema` y `subtema` en `Recurso` como compatibilidad temporal con v1.

### Colecciones / Proyectos Personales
- `GET /api/colecciones` -> `{ colecciones: Coleccion[] }` o `Coleccion[]`
- `POST /api/colecciones` (`{ nombre, descripcion? }`) -> `{ coleccion: Coleccion }`
- `PATCH /api/colecciones/:id` (`{ nombre?, descripcion? }`) -> `{ coleccion: Coleccion }`
- Cada `Recurso` puede pertenecer a múltiples colecciones (`recurso.colecciones?: Coleccion[]`) sin duplicarse.
- `PATCH /api/recursos/:id` acepta opcionalmente `categoria_ids?: string[]` y `coleccion_ids?: string[]` (además de `tema`, `subtema`, `etiquetas`, `titulo`, `es_favorito`, `archivado`).

### Estados de Análisis Explícitos en `Recurso`
- `estado_analisis`: `'recibido' | 'procesando' | 'guardado' | 'fallido' | 'duplicado_vinculado'`
  - `'recibido'` / `'procesando'`: el enlace se guardó, pero el análisis audiovisual completo está pendiente. La UI y el asistente advierten explícitamente esta condición.
  - `'guardado'`: análisis audiovisual terminado.
  - `'fallido'`: fallo recuperable; conserva `url_original` y `error_publico`.

---

## 3. Endpoints Propuestos — Asistente Personal de Biblioteca (Pendientes en Backend Externo)

> **Estado**: Consumidos por `AssistantPage.tsx` y `src/services/apiClient.ts`. A implementar en el backend externo.

| Método | Ruta | Body / Query | Respuesta |
| --- | --- | --- | --- |
| `GET` | `/api/conversaciones` | — | `{ conversaciones: ConversacionAsistente[] }` |
| `POST` | `/api/conversaciones` | `{ recurso_contexto_id: string \| null }` | `{ conversacion: ConversacionAsistente }` |
| `GET` | `/api/conversaciones/:id/mensajes` | — | `{ mensajes: MensajeAsistente[] }` |
| `POST` | `/api/conversaciones/:id/mensajes` | `{ texto: string, recurso_contexto_id: string \| null, idempotency_key: string }` | Soporta **SSE** (`text/event-stream` con `{ delta }` incremental y evento final `{ mensaje: MensajeAsistente }`) **o JSON** (`{ mensaje_id, texto, secciones?, referencias, acciones_propuestas }`). |
| `POST` | `/api/conversaciones/:id/acciones/:accionId/aplicar` | — | `AccionPropuesta` con `estado: "aplicada"` confirmada por backend. |
| `POST` | `/api/conversaciones/:id/acciones/:accionId/deshacer` | — | `AccionPropuesta` con `estado: "deshecha"` si es reversible. |
| `GET` | `/api/asistente/preferencias` | — | `{ preferencias: PreferenciaAsistente[] }` |
| `PATCH` | `/api/asistente/preferencias/:id` | `{ valor: string }` | `PreferenciaAsistente` actualizada. |
| `DELETE` | `/api/asistente/preferencias/:id` | — | `204` o `{ ok: true }` |

### Estructura de Referencias y Acciones en `MensajeAsistente`
```ts
referencias: Array<{
  recurso_id: string;
  titulo: string;
  fragmento: string;
  marca_tiempo_segundos: number | null; // Solo presente cuando existe evidencia temporal verificada
  url_original?: string | null;
  estado_analisis?: 'recibido' | 'procesando' | 'guardado' | 'fallido' | 'duplicado_vinculado';
}>

acciones_propuestas: Array<{
  id: string;
  tipo: 'crear_coleccion' | 'agregar_a_coleccion' | 'cambiar_clasificacion';
  resumen: string;
  recursos_afectados: Array<{ id: string; titulo: string }>;
  payload: Record<string, unknown>;
  estado: 'propuesta' | 'aplicada' | 'deshecha';
  reversible: boolean;
}>
```
