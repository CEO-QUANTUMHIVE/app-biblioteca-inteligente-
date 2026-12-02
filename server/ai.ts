import { GoogleGenAI, Type } from '@google/genai';
import type { ClasificacionIA, PlataformaSoportada, Recurso, SearchResult } from '../src/shared/types';
import {
  canonicalizeTema,
  DEFAULT_CANONICAL_CATEGORIES,
  scoreConceptualSearch,
  type CanonicalCategory,
} from '../src/shared/taxonomy';
import type { ExtractedReelMetadata } from './extractor';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function truncateAtWord(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function buildDeterministicClassification(params: {
  plataforma: PlataformaSoportada;
  urlNormalizada: string;
  metadata: ExtractedReelMetadata;
  contextoCompartido: string | null;
  existingCategories: CanonicalCategory[];
}): ClasificacionIA {
  const cleanContext = (params.contextoCompartido || '')
    .replace(/https?:\/\/[^\s]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const parts: string[] = [];
  if (params.metadata.tituloEncontrado) parts.push(params.metadata.tituloEncontrado.trim());
  if (
    params.metadata.descripcionEncontrada &&
    params.metadata.descripcionEncontrada.trim() !== params.metadata.tituloEncontrado?.trim()
  ) {
    parts.push(params.metadata.descripcionEncontrada.trim());
  }
  if (
    cleanContext &&
    !parts.some((p) => p.toLowerCase().includes(cleanContext.toLowerCase()))
  ) {
    parts.push(cleanContext);
  }

  const textPool = parts.join(' ').trim();
  const lower = textPool.toLowerCase();
  let temaSugerido = 'Productividad Personal';
  let subtema = 'Sistemas y aprendizajes';

  if (/(agente|ia|ai|llm|gemini|gpt|prompt|inteligencia artificial)/.test(lower)) {
    temaSugerido = 'Inteligencia Artificial';
    subtema = 'Agentes y flujos con IA';
  } else if (/(venta|cliente|crm|n8n|make|zapier|automatiz)/.test(lower)) {
    temaSugerido = 'Automatización y Negocios';
    subtema = 'Automatización de procesos';
  } else if (/(app|software|codigo|código|mvp|web|producto)/.test(lower)) {
    temaSugerido = 'Producto y Software';
    subtema = 'Ideas de aplicaciones';
  } else if (/(video|reel|edicion|edición|camara|cámara|guion)/.test(lower)) {
    temaSugerido = 'Creación de Contenido';
    subtema = 'Producción audiovisual';
  }

  const knownTools = ['Gemini', 'n8n', 'Make', 'Zapier', 'WhatsApp', 'Notion', 'Figma', 'CapCut', 'Descript', 'Obsidian', 'Supabase'];
  const herramientasMencionadas = knownTools.filter((t) => lower.includes(t.toLowerCase()));

  const tema = canonicalizeTema(temaSugerido, params.existingCategories);
  const rawTitle =
    params.metadata.tituloEncontrado?.trim() ||
    (cleanContext.length > 10
      ? truncateAtWord(cleanContext, 72)
      : `Recurso guardado de ${params.plataforma}`);

  const resumenBreve =
    params.metadata.descripcionEncontrada
      ? truncateAtWord(params.metadata.descripcionEncontrada, 160)
      : cleanContext
        ? truncateAtWord(cleanContext, 160)
        : `Contenido guardado desde ${params.plataforma} listo para consultar en tu biblioteca.`;

  return {
    titulo: rawTitle,
    resumen_breve: resumenBreve,
    resumen_completo:
      params.metadata.descripcionEncontrada ||
      cleanContext ||
      `Enlace normalizado (${params.urlNormalizada}) incorporado con el contexto compartido por el usuario.`,
    idea_principal: resumenBreve,
    puntos_importantes: [
      `Fuente original en ${params.plataforma}${params.metadata.creador ? ` (${params.metadata.creador})` : ''}.`,
      herramientasMencionadas.length > 0
        ? `Herramientas mencionadas: ${herramientasMencionadas.join(', ')}.`
        : 'Disponible para búsqueda conceptual por tema, contexto o herramientas.',
    ],
    tema,
    subtema,
    etiquetas: [params.plataforma, tema.toLowerCase().split(' ')[0]].filter(Boolean),
    herramientas_mencionadas: herramientasMencionadas,
    personas_mencionadas: params.metadata.creador ? [params.metadata.creador] : [],
    aplicaciones_practicas: ['Revisar y aplicar en tu próximo flujo de trabajo o proyecto.'],
    idioma: 'es',
    transcripcion: '',
    nivel_relevancia: 7,
  };
}

export async function classifyReelWithAI(params: {
  plataforma: PlataformaSoportada;
  urlNormalizada: string;
  metadata: ExtractedReelMetadata;
  contextoCompartido: string | null;
  existingCategories: CanonicalCategory[];
}): Promise<ClasificacionIA> {
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicClassification(params);
  }

  const canonicalNames = (
    params.existingCategories.length > 0
      ? params.existingCategories
      : DEFAULT_CANONICAL_CATEGORIES
  ).map((c) => `${c.nombre_canonico} (subtemas: ${c.subtemas.join(', ')})`);

  const prompt = `Analizá la información extraída de un reel/video corto compartido por un usuario y devolvé la clasificación estricta en español.

Reglas estrictas:
1. Priorizá reutilizar una de estas categorías canónicas existentes si encaja bien (evitá crear variantes como "IA", "Herramientas de IA", "Artificial Intelligence"):
${canonicalNames.map((c) => `- ${c}`).join('\n')}
2. No inventes transcripciones ni datos que no estén respaldados por el texto disponible; si no hay transcripción literal disponible, dejá "transcripcion" como cadena vacía "".
3. Escribí títulos claros, humanos y recordables en español (sin clickbait).
4. "nivel_relevancia" debe ser un entero entre 1 y 10.

Datos disponibles del reel:
- Plataforma: ${params.plataforma}
- URL normalizada: ${params.urlNormalizada}
- Creador detectado: ${params.metadata.creador || 'No disponible'}
- Título extraído: ${params.metadata.tituloEncontrado || 'No disponible'}
- Descripción / Caption extraída: ${params.metadata.descripcionEncontrada || 'No disponible'}
- Contexto adicional compartido por el usuario: ${params.contextoCompartido || 'Ninguno'}
`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Sos el motor editorial de Biblioteca Inteligente. Organizás reels de redes sociales en fichas claras, útiles y sin jerga técnica.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titulo: { type: Type.STRING },
            resumen_breve: { type: Type.STRING },
            resumen_completo: { type: Type.STRING },
            idea_principal: { type: Type.STRING },
            puntos_importantes: { type: Type.ARRAY, items: { type: Type.STRING } },
            tema: { type: Type.STRING },
            subtema: { type: Type.STRING },
            etiquetas: { type: Type.ARRAY, items: { type: Type.STRING } },
            herramientas_mencionadas: { type: Type.ARRAY, items: { type: Type.STRING } },
            personas_mencionadas: { type: Type.ARRAY, items: { type: Type.STRING } },
            aplicaciones_practicas: { type: Type.ARRAY, items: { type: Type.STRING } },
            idioma: { type: Type.STRING },
            transcripcion: { type: Type.STRING },
            nivel_relevancia: { type: Type.INTEGER },
          },
          required: [
            'titulo',
            'resumen_breve',
            'resumen_completo',
            'idea_principal',
            'puntos_importantes',
            'tema',
            'subtema',
            'etiquetas',
            'herramientas_mencionadas',
            'personas_mencionadas',
            'aplicaciones_practicas',
            'idioma',
            'transcripcion',
            'nivel_relevancia',
          ],
        },
      },
    });

    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      return buildDeterministicClassification(params);
    }

    const parsed = JSON.parse(rawJson) as Partial<ClasificacionIA>;
    const canonicalTema = canonicalizeTema(
      parsed.tema || 'Conocimiento General',
      params.existingCategories
    );

    return {
      titulo: String(parsed.titulo || params.metadata.tituloEncontrado || 'Recurso guardado').trim(),
      resumen_breve: String(parsed.resumen_breve || '').trim(),
      resumen_completo: String(parsed.resumen_completo || parsed.resumen_breve || '').trim(),
      idea_principal: String(parsed.idea_principal || parsed.resumen_breve || '').trim(),
      puntos_importantes: Array.isArray(parsed.puntos_importantes)
        ? parsed.puntos_importantes.map(String).slice(0, 6)
        : [],
      tema: canonicalTema,
      subtema: String(parsed.subtema || 'General').trim(),
      etiquetas: Array.isArray(parsed.etiquetas)
        ? parsed.etiquetas.map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 6)
        : [],
      herramientas_mencionadas: Array.isArray(parsed.herramientas_mencionadas)
        ? parsed.herramientas_mencionadas.map(String).filter(Boolean).slice(0, 8)
        : [],
      personas_mencionadas: Array.isArray(parsed.personas_mencionadas)
        ? parsed.personas_mencionadas.map(String).filter(Boolean).slice(0, 6)
        : [],
      aplicaciones_practicas: Array.isArray(parsed.aplicaciones_practicas)
        ? parsed.aplicaciones_practicas.map(String).filter(Boolean).slice(0, 5)
        : [],
      idioma: String(parsed.idioma || 'es').trim(),
      transcripcion: String(parsed.transcripcion || '').trim(),
      nivel_relevancia: Math.max(1, Math.min(10, Number(parsed.nivel_relevancia || 7))),
    };
  } catch (err) {
    console.warn('Gemini classification fallback used:', err instanceof Error ? err.message : err);
    return buildDeterministicClassification(params);
  }
}

export async function semanticSearchResources(
  recursos: Recurso[],
  query: string
): Promise<SearchResult[]> {
  const lexicalResults = scoreConceptualSearch(recursos, query);
  const activeResources = recursos.filter((r) => !r.archivado);
  if (activeResources.length === 0 || !query.trim()) {
    return [];
  }

  const ai = getGeminiClient();
  if (!ai) {
    return lexicalResults;
  }

  try {
    const catalog = activeResources.slice(0, 35).map((r) => ({
      id: r.id,
      titulo: r.titulo,
      resumen: r.resumen_breve,
      idea: r.idea_principal,
      tema: `${r.tema} / ${r.subtema}`,
      etiquetas: r.etiquetas,
      herramientas: r.herramientas_mencionadas,
      creador: r.creador,
      transcripcion_extracto: r.transcripcion.slice(0, 180),
    }));

    const geminiPromise = ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Consulta del usuario: "${query}"\n\nCatálogo de recursos del usuario:\n${JSON.stringify(catalog)}`,
      config: {
        systemInstruction:
          'Seleccioná los recursos que coinciden conceptualmente con lo que el usuario recuerda o busca. Para cada coincidencia devolvé su id, relevancia (1-100) y una explicación breve y natural en español (ej: "Coincide porque trata sobre un agente que atiende consultas de clientes por WhatsApp.").',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  score: { type: Type.INTEGER },
                  motivo_coincidencia: { type: Type.STRING },
                },
                required: ['id', 'score', 'motivo_coincidencia'],
              },
            },
          },
          required: ['matches'],
        },
      },
    });

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 3500)
    );
    const response = await Promise.race([geminiPromise, timeoutPromise]);
    if (!response) {
      return lexicalResults;
    }

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      matches?: Array<{ id: string; score: number; motivo_coincidencia: string }>;
    };

    if (!Array.isArray(parsed.matches) || parsed.matches.length === 0) {
      return lexicalResults;
    }

    const byId = new Map(activeResources.map((r) => [r.id, r]));
    const merged = new Map<string, SearchResult>();

    for (const m of parsed.matches) {
      const rec = byId.get(m.id);
      if (rec && m.score >= 25) {
        merged.set(rec.id, {
          recurso: rec,
          score: m.score,
          motivo_coincidencia: m.motivo_coincidencia,
        });
      }
    }

    for (const lex of lexicalResults) {
      const existing = merged.get(lex.recurso.id);
      if (!existing) {
        merged.set(lex.recurso.id, lex);
      } else {
        existing.score = Math.max(existing.score, lex.score);
      }
    }

    return Array.from(merged.values()).sort((a, b) => b.score - a.score);
  } catch {
    return lexicalResults;
  }
}
