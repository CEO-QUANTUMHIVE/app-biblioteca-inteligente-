export type IngestaEstado =
  | 'recibido'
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
  fecha_contenido: string | null;
  es_favorito: boolean;
  archivado: boolean;
  estado_analisis: 'procesando' | 'guardado' | 'fallido' | 'duplicado_vinculado';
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
