import type { Recurso, SearchResult } from './types';

export interface CanonicalCategory {
  nombre_canonico: string;
  aliases: string[];
  subtemas: string[];
}

export const DEFAULT_CANONICAL_CATEGORIES: CanonicalCategory[] = [
  {
    nombre_canonico: 'Inteligencia Artificial',
    aliases: [
      'ia',
      'ai',
      'artificial intelligence',
      'herramientas de ia',
      'herramientas ia',
      'agentes ia',
      'agentes de ia',
      'modelos de lenguaje',
      'llm',
      'ia generativa',
    ],
    subtemas: ['Agentes autónomos', 'Generación de video', 'Productividad con IA', 'Prompts y flujos'],
  },
  {
    nombre_canonico: 'Automatización y Negocios',
    aliases: [
      'automatizacion',
      'automatizaciones',
      'ventas',
      'automatizacion de ventas',
      'crm',
      'operaciones',
      'no-code',
      'workflows',
      'n8n',
    ],
    subtemas: ['Automatización de ventas', 'Atención al cliente', 'Flujos No-Code', 'Sistemas comerciales'],
  },
  {
    nombre_canonico: 'Productividad Personal',
    aliases: [
      'productividad',
      'organizacion',
      'gestion del tiempo',
      'habitos',
      'segundo cerebro',
      'notas',
      'enfoque',
    ],
    subtemas: ['Gestión del conocimiento', 'Hábitos y enfoque', 'Sistemas de organización'],
  },
  {
    nombre_canonico: 'Producto y Software',
    aliases: [
      'desarrollo de apps',
      'ideas de apps',
      'programacion',
      'desarrollo web',
      'saas',
      'ux ui',
      'diseno de producto',
      'creacion de aplicaciones',
    ],
    subtemas: ['Ideas de aplicaciones', 'Diseño de interfaz', 'Arquitectura y lanzamiento'],
  },
  {
    nombre_canonico: 'Creación de Contenido',
    aliases: [
      'video',
      'edicion de video',
      'reels',
      'redes sociales',
      'contenido digital',
      'storytelling',
      'marketing de contenidos',
    ],
    subtemas: ['Edición y cámaras', 'Guiones y ganchos', 'Herramientas audiovisuales'],
  },
];

export function stripAccents(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function tokenizeNormalized(text: string): string[] {
  const clean = stripAccents(text)
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return Array.from(new Set(clean));
}

const STOPWORDS = new Set([
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'de',
  'del',
  'al',
  'en',
  'con',
  'por',
  'para',
  'sobre',
  'que',
  'como',
  'donde',
  'cuando',
  'cual',
  'ese',
  'esa',
  'este',
  'esta',
  'reel',
  'reels',
  'video',
  'videos',
  'vi',
  'semana',
  'pasada',
  'ayer',
  'hoy',
  'muy',
  'mas',
]);

export function meaningfulTokens(text: string): string[] {
  return tokenizeNormalized(text).filter((t) => !STOPWORDS.has(t));
}

export function jaccardSimilarity(a: string, b: string): number {
  const ta = new Set(meaningfulTokens(a));
  const tb = new Set(meaningfulTokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const item of ta) {
    if (tb.has(item)) intersection++;
  }
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function canonicalizeTema(
  proposedTema: string,
  existingCategories: CanonicalCategory[] = DEFAULT_CANONICAL_CATEGORIES
): string {
  const raw = (proposedTema || '').trim();
  if (!raw) return 'Conocimiento General';

  const normalized = stripAccents(raw);

  for (const cat of existingCategories) {
    if (stripAccents(cat.nombre_canonico) === normalized) {
      return cat.nombre_canonico;
    }
    for (const alias of cat.aliases) {
      if (stripAccents(alias) === normalized) {
        return cat.nombre_canonico;
      }
    }
  }

  let bestMatch: { name: string; score: number } | null = null;
  for (const cat of existingCategories) {
    const scoreCanon = jaccardSimilarity(raw, cat.nombre_canonico);
    if (scoreCanon >= 0.5 && (!bestMatch || scoreCanon > bestMatch.score)) {
      bestMatch = { name: cat.nombre_canonico, score: scoreCanon };
    }
    for (const alias of cat.aliases) {
      const scoreAlias = jaccardSimilarity(raw, alias);
      if (scoreAlias >= 0.6 && (!bestMatch || scoreAlias > bestMatch.score)) {
        bestMatch = { name: cat.nombre_canonico, score: scoreAlias };
      }
    }
  }

  if (bestMatch) return bestMatch.name;

  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function findDuplicateRecurso(
  existing: Recurso[],
  candidate: {
    url_normalizada: string;
    plataforma: string;
    external_id: string | null;
    content_hash?: string | null;
    titulo?: string | null;
    idea_principal?: string | null;
  }
): { recurso: Recurso; motivo: 'url_normalizada' | 'external_id' | 'content_hash' | 'similitud_semantica' } | null {
  for (const item of existing) {
    if (item.url_normalizada === candidate.url_normalizada) {
      return { recurso: item, motivo: 'url_normalizada' };
    }
  }

  if (candidate.external_id) {
    for (const item of existing) {
      if (item.plataforma === candidate.plataforma && item.external_id === candidate.external_id) {
        return { recurso: item, motivo: 'external_id' };
      }
    }
  }

  if (candidate.content_hash) {
    for (const item of existing) {
      if (item.content_hash && item.content_hash === candidate.content_hash) {
        return { recurso: item, motivo: 'content_hash' };
      }
    }
  }

  if (candidate.titulo && candidate.idea_principal) {
    const sig = `${candidate.titulo} ${candidate.idea_principal}`;
    for (const item of existing) {
      const existingSig = `${item.titulo} ${item.idea_principal}`;
      if (jaccardSimilarity(sig, existingSig) >= 0.78) {
        return { recurso: item, motivo: 'similitud_semantica' };
      }
    }
  }

  return null;
}

const CONCEPT_SYNONYMS: Record<string, string[]> = {
  agente: ['bot', 'asistente', 'ia', 'whatsapp', 'soporte', 'clientes', 'responde', 'atencion'],
  respondia: ['responde', 'respuesta', 'atencion', 'clientes', 'mensajes', 'soporte'],
  clientes: ['cliente', 'ventas', 'leads', 'soporte', 'atencion', 'consultas'],
  videos: ['video', 'reel', 'reels', 'edicion', 'generar', 'audiovisual', 'clip', 'avatar'],
  generar: ['crear', 'producir', 'generacion', 'sintetizar', 'ia'],
  automatizacion: ['automatizar', 'flujo', 'workflow', 'n8n', 'make', 'zapier', 'proceso'],
  ventas: ['comercial', 'crm', 'leads', 'clientes', 'embudo', 'seguimiento'],
  productividad: ['tiempo', 'habitos', 'organizacion', 'notas', 'enfoque', 'sistema'],
  aplicacion: ['app', 'aplicaciones', 'software', 'producto', 'mvp', 'saas', 'web'],
  ideas: ['idea', 'concepto', 'oportunidad', 'proyecto', 'negocio'],
};

function expandQueryTokens(tokens: string[]): string[] {
  const expanded = new Set(tokens);
  for (const token of tokens) {
    const syns = CONCEPT_SYNONYMS[token];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
    for (const [key, list] of Object.entries(CONCEPT_SYNONYMS)) {
      if (list.includes(token)) {
        expanded.add(key);
        for (const s of list) expanded.add(s);
      }
    }
  }
  return Array.from(expanded);
}

export function scoreConceptualSearch(recursos: Recurso[], query: string): SearchResult[] {
  const rawQuery = stripAccents(query);
  if (!rawQuery) return [];

  const coreTokens = meaningfulTokens(query);
  const expandedTokens = expandQueryTokens(coreTokens);

  const results: SearchResult[] = [];

  for (const recurso of recursos) {
    if (recurso.archivado) continue;

    let score = 0;
    const reasons: string[] = [];

    const tituloNorm = stripAccents(recurso.titulo);
    const resumenNorm = stripAccents(`${recurso.resumen_breve} ${recurso.resumen_completo} ${recurso.idea_principal}`);
    const transcripcionNorm = stripAccents(recurso.transcripcion);
    const temaNorm = stripAccents(`${recurso.tema} ${recurso.subtema}`);
    const etiquetasNorm = recurso.etiquetas.map(stripAccents);
    const herramientasNorm = recurso.herramientas_mencionadas.map(stripAccents);
    const appsNorm = stripAccents(recurso.aplicaciones_practicas.join(' '));
    const creadorNorm = stripAccents(recurso.creador || '');

    if (tituloNorm.includes(rawQuery)) {
      score += 40;
      reasons.push('coincide exactamente en el título');
    }

    const matchedTitle = coreTokens.filter((t) => tituloNorm.includes(t));
    if (matchedTitle.length > 0) {
      score += matchedTitle.length * 14;
      if (reasons.length === 0) reasons.push(`título menciona «${matchedTitle.slice(0, 2).join(', ')}»`);
    }

    const matchedTools = expandedTokens.filter((t) => herramientasNorm.some((h) => h.includes(t)));
    if (matchedTools.length > 0) {
      score += matchedTools.length * 12;
      const matchingToolNames = recurso.herramientas_mencionadas.filter((h) =>
        expandedTokens.some((t) => stripAccents(h).includes(t))
      );
      reasons.push(`herramientas mencionadas (${matchingToolNames.slice(0, 2).join(', ')})`);
    }

    const matchedTags = expandedTokens.filter((t) => etiquetasNorm.some((e) => e.includes(t)));
    if (matchedTags.length > 0) {
      score += matchedTags.length * 10;
      reasons.push(`etiquetas relacionadas`);
    }

    const matchedTema = expandedTokens.filter((t) => temaNorm.includes(t));
    if (matchedTema.length > 0) {
      score += matchedTema.length * 10;
      reasons.push(`tema «${recurso.tema}»`);
    }

    const matchedSummary = expandedTokens.filter((t) => resumenNorm.includes(t));
    if (matchedSummary.length > 0) {
      const exactCore = coreTokens.filter((t) => resumenNorm.includes(t));
      score += exactCore.length * 9 + (matchedSummary.length - exactCore.length) * 4;
      reasons.push(`resumen e idea principal`);
    }

    const matchedTranscript = coreTokens.filter((t) => transcripcionNorm.includes(t));
    if (matchedTranscript.length > 0) {
      score += matchedTranscript.length * 8;
      reasons.push(`mencionado en la transcripción`);
    }

    const matchedApps = expandedTokens.filter((t) => appsNorm.includes(t));
    if (matchedApps.length > 0) {
      score += matchedApps.length * 6;
      if (reasons.length < 2) reasons.push(`aplicaciones prácticas`);
    }

    if (creadorNorm && coreTokens.some((t) => creadorNorm.includes(t))) {
      score += 18;
      reasons.push(`creador ${recurso.creador}`);
    }

    if (score >= 10) {
      const uniqueReasons = Array.from(new Set(reasons)).slice(0, 2);
      results.push({
        recurso,
        score,
        motivo_coincidencia: `Coincide por ${uniqueReasons.join(' y ')}.`,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
