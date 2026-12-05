export type IngestaEstado =
  | 'recibido'
  | 'pendiente'
  | 'descargando'
  | 'analizando'
  | 'clasificando'
  | 'guardado'
  | 'fallido'
  | 'duplicado';

export type PlataformaSoportada =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'facebook'
  | 'threads';

export interface Categoria {
  id: string;
  nombre: string;
  categoria_padre_id: string | null;
}

export interface Coleccion {
  id: string;
  nombre: string;
  descripcion?: string | null;
}

export interface ClasificacionIA {
  titulo: string;
  resumen_breve: string;
  resumen_completo: string;
  idea_principal: string;
  puntos_importantes: string[];
  tema: string;
  subtema: string;
  etiquetas: string[];
  herramientas_mencionadas: string[];
  personas_mencionadas: string[];
  aplicaciones_practicas: string[];
  idioma: string;
  transcripcion: string;
  nivel_relevancia: number;
}

export type RecursoEstadoAnalisis =
  | 'recibido'
  | 'procesando'
  | 'guardado'
  | 'fallido'
  | 'duplicado_vinculado';

export interface Recurso {
  id: string;
  user_id: string;
  workspace_id: string;
  url_original: string;
  url_normalizada: string;
  plataforma: PlataformaSoportada;
  external_id: string | null;
  content_hash: string | null;
  creador: string | null;
  thumbnail_url: string | null;
  video_url: string | null;
  titulo: string;
  titulo_original?: string;
  descripcion_original?: string;
  resumen_breve: string;
  resumen_completo: string;
  idea_principal: string;
  puntos_importantes: string[];
  /** Multi-category adaptive classification */
  categorias?: Categoria[];
  /** Personal user collections / projects */
  colecciones?: Coleccion[];
  /** Temporary compatibility fields from v1 API */
  tema: string;
  subtema: string;
  etiquetas: string[];
  herramientas_mencionadas: string[];
  personas_mencionadas: string[];
  aplicaciones_practicas: string[];
  idioma: string;
  transcripcion: string;
  nivel_relevancia: number;
  fecha_contenido: string | null;
  es_favorito: boolean;
  archivado: boolean;
  estado_analisis: RecursoEstadoAnalisis;
  error_publico: string | null;
  es_demo: boolean;
  ultimo_acceso_at: string;
  created_at: string;
  updated_at: string;
}

export interface Ingesta {
  id: string;
  user_id: string;
  workspace_id: string;
  idempotency_key: string;
  url_original: string;
  url_normalizada: string;
  plataforma: PlataformaSoportada;
  external_id: string | null;
  origen: string;
  estado: IngestaEstado;
  progreso: number;
  recurso_id: string | null;
  error_publico: string | null;
  created_at: string;
  updated_at: string;
  recurso?: Recurso | null;
}

export interface SearchResult {
  recurso: Recurso;
  score: number;
  motivo_coincidencia: string;
}

export interface UserProfile {
  id: string;
  email: string;
  nombre: string;
  workspace_id: string;
  workspace_nombre: string;
  onboarding_completado: boolean;
  es_demo: boolean;
  created_at: string;
}

export interface RecursoDetailResponse {
  recurso: Recurso;
  relacionados: Recurso[];
  ingesta_id: string | null;
}

// ---------- ASISTENTE PERSONAL DE BIBLIOTECA ----------

export interface ReferenciaBiblioteca {
  recurso_id: string;
  titulo: string;
  fragmento: string;
  marca_tiempo_segundos: number | null;
  url_original?: string | null;
  estado_analisis?: RecursoEstadoAnalisis;
}

export type AccionPropuestaTipo =
  | 'crear_coleccion'
  | 'agregar_a_coleccion'
  | 'cambiar_clasificacion';

export interface AccionPropuesta {
  id: string;
  tipo: AccionPropuestaTipo;
  resumen: string;
  recursos_afectados: Array<{ id: string; titulo: string }>;
  payload: Record<string, unknown>;
  estado: 'propuesta' | 'aplicada' | 'deshecha';
  reversible: boolean;
}

export interface SeccionRespuestaAsistente {
  contenido_reel?: string | null;
  relacion?: string | null;
  sugerencia_practica?: string | null;
  advertencia_no_analizado?: string | null;
}

export interface MensajeAsistente {
  id: string;
  conversacion_id: string;
  rol: 'user' | 'assistant';
  texto: string;
  secciones?: SeccionRespuestaAsistente;
  recurso_contexto_id?: string | null;
  referencias: ReferenciaBiblioteca[];
  acciones_propuestas: AccionPropuesta[];
  created_at: string;
}

export interface ConversacionAsistente {
  id: string;
  titulo: string;
  recurso_contexto_id: string | null;
  updated_at: string;
  created_at: string;
}

export interface PreferenciaAsistente {
  id: string;
  clave: string;
  valor: string;
  updated_at: string;
}
