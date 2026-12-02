import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import type { Ingesta, IngestaEstado, Recurso, UserProfile } from '../src/shared/types';
import { DEFAULT_CANONICAL_CATEGORIES } from '../src/shared/taxonomy';

const DATA_DIR = path.resolve(process.cwd(), '.data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'biblioteca.db');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    onboarding_completado INTEGER NOT NULL DEFAULT 0,
    es_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    nombre TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS categorias (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    nombre_canonico TEXT NOT NULL,
    subtemas_json TEXT NOT NULL DEFAULT '[]',
    aliases_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    UNIQUE(workspace_id, nombre_canonico),
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS recursos (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    url_original TEXT NOT NULL,
    url_normalizada TEXT NOT NULL,
    plataforma TEXT NOT NULL,
    external_id TEXT,
    content_hash TEXT,
    creador TEXT,
    thumbnail_url TEXT,
    video_url TEXT,
    titulo TEXT NOT NULL,
    resumen_breve TEXT NOT NULL,
    resumen_completo TEXT NOT NULL,
    idea_principal TEXT NOT NULL,
    puntos_importantes_json TEXT NOT NULL DEFAULT '[]',
    tema TEXT NOT NULL,
    subtema TEXT NOT NULL,
    etiquetas_json TEXT NOT NULL DEFAULT '[]',
    herramientas_mencionadas_json TEXT NOT NULL DEFAULT '[]',
    personas_mencionadas_json TEXT NOT NULL DEFAULT '[]',
    aplicaciones_practicas_json TEXT NOT NULL DEFAULT '[]',
    idioma TEXT NOT NULL DEFAULT 'es',
    transcripcion TEXT NOT NULL DEFAULT '',
    nivel_relevancia INTEGER NOT NULL DEFAULT 5,
    fecha_contenido TEXT,
    es_favorito INTEGER NOT NULL DEFAULT 0,
    archivado INTEGER NOT NULL DEFAULT 0,
    estado_analisis TEXT NOT NULL DEFAULT 'guardado',
    error_publico TEXT,
    es_demo INTEGER NOT NULL DEFAULT 0,
    ultimo_acceso_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_recursos_workspace_url ON recursos(workspace_id, url_normalizada);
  CREATE INDEX IF NOT EXISTS idx_recursos_workspace_ext ON recursos(workspace_id, plataforma, external_id);

  CREATE TABLE IF NOT EXISTS ingestas (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    url_original TEXT NOT NULL,
    url_normalizada TEXT NOT NULL,
    plataforma TEXT NOT NULL,
    external_id TEXT,
    contexto_compartido TEXT,
    origen TEXT NOT NULL,
    estado TEXT NOT NULL,
    progreso INTEGER NOT NULL DEFAULT 0,
    recurso_id TEXT,
    error_publico TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(workspace_id, idempotency_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS analytics_events (
    id TEXT PRIMARY KEY,
    event_name TEXT NOT NULL,
    workspace_id TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );
`);

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function mapRecursoRow(row: Record<string, unknown>): Recurso {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id),
    url_original: String(row.url_original),
    url_normalizada: String(row.url_normalizada),
    plataforma: String(row.plataforma) as Recurso['plataforma'],
    external_id: row.external_id ? String(row.external_id) : null,
    content_hash: row.content_hash ? String(row.content_hash) : null,
    creador: row.creador ? String(row.creador) : null,
    thumbnail_url: row.thumbnail_url ? String(row.thumbnail_url) : null,
    video_url: row.video_url ? String(row.video_url) : null,
    titulo: String(row.titulo),
    resumen_breve: String(row.resumen_breve),
    resumen_completo: String(row.resumen_completo),
    idea_principal: String(row.idea_principal),
    puntos_importantes: parseJsonArray(row.puntos_importantes_json),
    tema: String(row.tema),
    subtema: String(row.subtema),
    etiquetas: parseJsonArray(row.etiquetas_json),
    herramientas_mencionadas: parseJsonArray(row.herramientas_mencionadas_json),
    personas_mencionadas: parseJsonArray(row.personas_mencionadas_json),
    aplicaciones_practicas: parseJsonArray(row.aplicaciones_practicas_json),
    idioma: String(row.idioma || 'es'),
    transcripcion: String(row.transcripcion || ''),
    nivel_relevancia: Number(row.nivel_relevancia || 5),
    fecha_contenido: row.fecha_contenido ? String(row.fecha_contenido) : null,
    es_favorito: Boolean(row.es_favorito),
    archivado: Boolean(row.archivado),
    estado_analisis: String(row.estado_analisis) as Recurso['estado_analisis'],
    error_publico: row.error_publico ? String(row.error_publico) : null,
    es_demo: Boolean(row.es_demo),
    ultimo_acceso_at: String(row.ultimo_acceso_at),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapIngestaRow(row: Record<string, unknown>, recurso?: Recurso | null): Ingesta {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    workspace_id: String(row.workspace_id),
    idempotency_key: String(row.idempotency_key),
    url_original: String(row.url_original),
    url_normalizada: String(row.url_normalizada),
    plataforma: String(row.plataforma) as Ingesta['plataforma'],
    external_id: row.external_id ? String(row.external_id) : null,
    origen: String(row.origen),
    estado: String(row.estado) as IngestaEstado,
    progreso: Number(row.progreso || 0),
    recurso_id: row.recurso_id ? String(row.recurso_id) : null,
    error_publico: row.error_publico ? String(row.error_publico) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    recurso: recurso ?? null,
  };
}

export function seedWorkspaceCategories(workspaceId: string): void {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO categorias (id, workspace_id, nombre_canonico, subtemas_json, aliases_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const cat of DEFAULT_CANONICAL_CATEGORIES) {
    stmt.run(
      crypto.randomUUID(),
      workspaceId,
      cat.nombre_canonico,
      JSON.stringify(cat.subtemas),
      JSON.stringify(cat.aliases),
      now
    );
  }
}

export function seedDemoResourcesForWorkspace(userId: string, workspaceId: string): void {
  const countRow = db
    .prepare('SELECT COUNT(*) as total FROM recursos WHERE workspace_id = ? AND user_id = ?')
    .get(workspaceId, userId) as { total: number };
  if (countRow && countRow.total > 0) return;

  const now = Date.now();
  const demoItems = [
    {
      id: 'demo-rec-1',
      url_original: 'https://www.instagram.com/reel/C8AgenteClientes01/?igsh=demo1',
      url_normalizada: 'https://www.instagram.com/reel/C8AgenteClientes01',
      plataforma: 'instagram',
      external_id: 'C8AgenteClientes01',
      creador: '@martin.flujos',
      thumbnail_url: '/src/assets/images/reel_ai_agents_1796187623547.jpg',
      titulo: 'Agente autónomo que responde consultas de clientes por WhatsApp',
      resumen_breve: 'Flujo práctico para conectar un agente conversacional al catálogo y responder dudas frecuentes sin intervención manual.',
      resumen_completo:
        'Explica cómo estructurar un asistente conectado a webhooks de WhatsApp que consulta stock en tiempo real, califica el interés del cliente y agenda una llamada cuando detecta intención de compra.',
      idea_principal: 'Automatizar el primer contacto comercial manteniendo respuestas humanas y precisas sobre el catálogo.',
      puntos_importantes: [
        'Conectar WhatsApp Cloud API mediante un webhook de entrada.',
        'Separar la base de conocimiento de productos de las reglas de tono.',
        'Derivar automáticamente a una persona cuando el cliente pide presupuesto a medida.',
      ],
      tema: 'Automatización y Negocios',
      subtema: 'Atención al cliente',
      etiquetas: ['agentes', 'whatsapp', 'atención al cliente'],
      herramientas_mencionadas: ['n8n', 'WhatsApp Cloud API', 'Gemini'],
      personas_mencionadas: ['Martín Paredes'],
      aplicaciones_practicas: [
        'Responder consultas de precios y horarios fuera de oficina.',
        'Filtrar leads calificados antes de pasarlos al equipo comercial.',
      ],
      idioma: 'es',
      transcripcion:
        'Si seguís respondiendo uno por uno los mensajes de WhatsApp, mirá este flujo con un agente que lee tu catálogo y contesta en cinco segundos.',
      nivel_relevancia: 9,
      fecha_contenido: '2026-11-18',
      es_favorito: 1,
      estado_analisis: 'guardado',
      offsetHours: 6,
    },
    {
      id: 'demo-rec-2',
      url_original: 'https://www.instagram.com/reel/C8VideoTools02/?utm_source=ig_web',
      url_normalizada: 'https://www.instagram.com/reel/C8VideoTools02',
      plataforma: 'instagram',
      external_id: 'C8VideoTools02',
      creador: '@clara.studio',
      thumbnail_url: '/src/assets/images/reel_video_tools_1796187624552.jpg',
      titulo: 'Tres herramientas para generar videos cortos y subtítulos limpios',
      resumen_breve: 'Comparativa rápida de edición asistida por IA para recortar silencios, doblar voz y crear clips verticales.',
      resumen_completo:
        'Repasa tres flujos concretos para transformar una grabación larga en piezas verticales con encuadre automático, corrección de audio y subtítulos legibles sin saturar la pantalla.',
      idea_principal: 'Reducir el tiempo de edición de reels de dos horas a quince minutos automatizando cortes y subtitulado.',
      puntos_importantes: [
        'Detectar pausas y muletillas automáticamente antes de exportar.',
        'Usar iluminación lateral suave para mejorar la nitidez sin cámaras costosas.',
        'Mantener los subtítulos en el tercio central para evitar solaparse con los botones.',
      ],
      tema: 'Creación de Contenido',
      subtema: 'Herramientas audiovisuales',
      etiquetas: ['video', 'edición', 'herramientas'],
      herramientas_mencionadas: ['Descript', 'CapCut', 'Runway'],
      personas_mencionadas: ['Clara Méndez'],
      aplicaciones_practicas: [
        'Generar clips educativos semanales a partir de reuniones grabadas.',
        'Estandarizar subtítulos legibles en formato vertical.',
      ],
      idioma: 'es',
      transcripcion:
        'Estas son las tres herramientas que uso cada semana para generar videos verticales sin pasar la tarde editando cuadro por cuadro.',
      nivel_relevancia: 8,
      fecha_contenido: '2026-11-22',
      es_favorito: 0,
      estado_analisis: 'guardado',
      offsetHours: 24,
    },
    {
      id: 'demo-rec-3',
      url_original: 'https://www.tiktok.com/@sofia.comercial/video/7419283746519283746?_r=1',
      url_normalizada: 'https://www.tiktok.com/@sofia.comercial/video/7419283746519283746',
      plataforma: 'tiktok',
      external_id: '7419283746519283746',
      creador: '@sofia.comercial',
      thumbnail_url: '/src/assets/images/reel_sales_automation_1796187624548.jpg',
      titulo: 'Automatización de seguimiento de ventas sin perder el toque personal',
      resumen_breve: 'Sistema de tres recordatorios inteligentes cuando un cliente pide propuesta y no responde.',
      resumen_completo:
        'Muestra una secuencia simple entre formulario, CRM y correo para hacer seguimiento a propuestas comerciales a los 2, 5 y 10 días con mensajes breves de valor.',
      idea_principal: 'La mayoría de las ventas se pierden por falta de seguimiento oportuno y no por precio.',
      puntos_importantes: [
        'Registrar automáticamente cada propuesta enviada con fecha de vencimiento.',
        'Enviar un caso práctico breve en el segundo seguimiento en lugar de preguntar solo si vieron el mail.',
        'Cerrar el ciclo con cortesía si no hay respuesta al día diez.',
      ],
      tema: 'Automatización y Negocios',
      subtema: 'Automatización de ventas',
      etiquetas: ['ventas', 'crm', 'seguimiento'],
      herramientas_mencionadas: ['Make', 'Notion', 'HubSpot'],
      personas_mencionadas: ['Sofía Ríos'],
      aplicaciones_practicas: [
        'Implementar recordatorios automáticos para presupuestos enviados.',
        'Medir tasa de respuesta por tipo de seguimiento.',
      ],
      idioma: 'es',
      transcripcion:
        'La semana pasada armé esta automatización de ventas que evita que se enfríen las propuestas después de la primera reunión.',
      nivel_relevancia: 9,
      fecha_contenido: '2026-11-25',
      es_favorito: 1,
      estado_analisis: 'guardado',
      offsetHours: 72,
    },
    {
      id: 'demo-rec-4',
      url_original: 'https://www.youtube.com/shorts/ProdSistema04?si=share123',
      url_normalizada: 'https://www.youtube.com/shorts/ProdSistema04',
      plataforma: 'youtube',
      external_id: 'ProdSistema04',
      creador: '@diego.orden',
      thumbnail_url: '/src/assets/images/reel_productivity_system_1796187625269.jpg',
      titulo: 'Método de archivo semanal para convertir lecturas en decisiones',
      resumen_breve: 'Rutina de 20 minutos los viernes para revisar notas guardadas y elegir una sola acción aplicable.',
      resumen_completo:
        'Propone dejar de acumular enlaces sin leer creando una revisión semanal fija: clasificar por proyecto activo, extraer una idea accionable y archivar el resto.',
      idea_principal: 'Guardar conocimiento solo tiene valor si existe un ritual breve para recuperarlo y aplicarlo.',
      puntos_importantes: [
        'Limitar las prioridades activas de la semana a tres tarjetas.',
        'Etiquetar cada recurso por proyecto futuro y no solo por tema genérico.',
        'Archivar sin culpa lo que ya cumplió su ciclo.',
      ],
      tema: 'Productividad Personal',
      subtema: 'Gestión del conocimiento',
      etiquetas: ['productividad', 'método', 'archivo'],
      herramientas_mencionadas: ['Obsidian', 'Tarjetas de índice'],
      personas_mencionadas: ['Diego Navarro'],
      aplicaciones_practicas: [
        'Bloque de 20 minutos los viernes para repasar reels guardados.',
        'Convertir notas sueltas en tareas concretas.',
      ],
      idioma: 'es',
      transcripcion:
        'Si guardás cientos de reels sobre productividad pero nunca volvés a verlos, probá esta regla de revisión cada viernes.',
      nivel_relevancia: 8,
      fecha_contenido: '2026-11-26',
      es_favorito: 0,
      estado_analisis: 'guardado',
      offsetHours: 120,
    },
    {
      id: 'demo-rec-5',
      url_original: 'https://www.instagram.com/reel/C8AppIdeas05/?igsh=demo5',
      url_normalizada: 'https://www.instagram.com/reel/C8AppIdeas05',
      plataforma: 'instagram',
      external_id: 'C8AppIdeas05',
      creador: '@valen.producto',
      thumbnail_url: '/src/assets/images/reel_app_ideas_1796187625330.jpg',
      titulo: 'Cómo validar ideas para crear una aplicación en un fin de semana',
      resumen_breve: 'Marco en cuatro pasos para detectar fricciones cotidianas y lanzar un MVP enfocado en un solo problema.',
      resumen_completo:
        'Detalla cómo observar tareas repetitivas que la gente resuelve con capturas de pantalla o chats consigo misma y transformarlas en una herramienta mínima instalable.',
      idea_principal: 'Las mejores ideas de software nacen de reemplazar hábitos improvisados (como enviarse enlaces por chat).',
      puntos_importantes: [
        'Buscar flujos donde la persona copia y pega enlaces en su propio chat.',
        'Diseñar una única puerta de entrada sin formularios largos.',
        'Probar la utilidad real con cinco usuarios antes de agregar funciones extra.',
      ],
      tema: 'Producto y Software',
      subtema: 'Ideas de aplicaciones',
      etiquetas: ['ideas', 'mvp', 'diseño de producto'],
      herramientas_mencionadas: ['Figma', 'Supabase'],
      personas_mencionadas: ['Valentina Cruz'],
      aplicaciones_practicas: [
        'Auditar qué chats propios usás como bloc de notas para detectar ideas de producto.',
        'Definir criterios de aceptación simples antes de programar.',
      ],
      idioma: 'es',
      transcripcion:
        'Cuando buscás ideas para crear una aplicación útil, fijate en qué se envía la gente a sí misma por WhatsApp todos los días.',
      nivel_relevancia: 9,
      fecha_contenido: '2026-11-28',
      es_favorito: 1,
      estado_analisis: 'guardado',
      offsetHours: 140,
    },
  ];

  const insertStmt = db.prepare(`
    INSERT INTO recursos (
      id, user_id, workspace_id, url_original, url_normalizada, plataforma, external_id,
      content_hash, creador, thumbnail_url, video_url, titulo, resumen_breve, resumen_completo,
      idea_principal, puntos_importantes_json, tema, subtema, etiquetas_json,
      herramientas_mencionadas_json, personas_mencionadas_json, aplicaciones_practicas_json,
      idioma, transcripcion, nivel_relevancia, fecha_contenido, es_favorito, archivado,
      estado_analisis, error_publico, es_demo, ultimo_acceso_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of demoItems) {
    const ts = new Date(now - item.offsetHours * 3600 * 1000).toISOString();
    insertStmt.run(
      `${workspaceId.slice(0, 8)}-${item.id}`,
      userId,
      workspaceId,
      item.url_original,
      item.url_normalizada,
      item.plataforma,
      item.external_id,
      null,
      item.creador,
      item.thumbnail_url,
      null,
      item.titulo,
      item.resumen_breve,
      item.resumen_completo,
      item.idea_principal,
      JSON.stringify(item.puntos_importantes),
      item.tema,
      item.subtema,
      JSON.stringify(item.etiquetas),
      JSON.stringify(item.herramientas_mencionadas),
      JSON.stringify(item.personas_mencionadas),
      JSON.stringify(item.aplicaciones_practicas),
      item.idioma,
      item.transcripcion,
      item.nivel_relevancia,
      item.fecha_contenido,
      item.es_favorito,
      0,
      item.estado_analisis,
      null,
      1,
      ts,
      ts,
      ts
    );
  }
}

export function getUserProfileById(userId: string): UserProfile | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.nombre, u.onboarding_completado, u.es_demo, u.created_at,
              w.id as workspace_id, w.nombre as workspace_nombre
       FROM users u
       JOIN workspaces w ON w.owner_user_id = u.id
       WHERE u.id = ?
       LIMIT 1`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    nombre: String(row.nombre),
    workspace_id: String(row.workspace_id),
    workspace_nombre: String(row.workspace_nombre),
    onboarding_completado: Boolean(row.onboarding_completado),
    es_demo: Boolean(row.es_demo),
    created_at: String(row.created_at),
  };
}

export function recordAnalyticsEvent(
  eventName: string,
  workspaceId: string | null,
  metadata: Record<string, unknown> = {}
): void {
  try {
    db.prepare(
      `INSERT INTO analytics_events (id, event_name, workspace_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      eventName,
      workspaceId,
      JSON.stringify(metadata),
      new Date().toISOString()
    );
  } catch {
    // Non-blocking privacy-first analytics
  }
}
