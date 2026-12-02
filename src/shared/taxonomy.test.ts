import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalizeTema,
  findDuplicateRecurso,
  scoreConceptualSearch,
} from './taxonomy';
import type { Recurso } from './types';

function makeRecurso(overrides: Partial<Recurso>): Recurso {
  return {
    id: 'rec-1',
    user_id: 'user-1',
    workspace_id: 'ws-1',
    url_original: 'https://www.instagram.com/reel/ABC123',
    url_normalizada: 'https://www.instagram.com/reel/ABC123',
    plataforma: 'instagram',
    external_id: 'ABC123',
    content_hash: null,
    creador: '@lucas.tech',
    thumbnail_url: null,
    video_url: null,
    titulo: 'Agente de WhatsApp para responder clientes automáticamente',
    resumen_breve: 'Cómo conectar un bot con IA a WhatsApp Business para responder consultas 24/7.',
    resumen_completo: 'Paso a paso para automatizar soporte y calificación de leads.',
    idea_principal: 'Un agente conectado al catálogo responde dudas y agenda reuniones.',
    puntos_importantes: ['Conectar webhook', 'Definir base de conocimiento'],
    tema: 'Automatización y Negocios',
    subtema: 'Atención al cliente',
    etiquetas: ['whatsapp', 'agentes', 'soporte'],
    herramientas_mencionadas: ['n8n', 'WhatsApp API'],
    personas_mencionadas: [],
    aplicaciones_practicas: ['Atender consultas fuera de horario'],
    idioma: 'es',
    transcripcion: 'Hoy te muestro el agente que responde clientes en segundos.',
    nivel_relevancia: 9,
    fecha_contenido: '2026-11-15',
    es_favorito: false,
    archivado: false,
    estado_analisis: 'guardado',
    error_publico: null,
    es_demo: false,
    ultimo_acceso_at: '2026-11-20T10:00:00.000Z',
    created_at: '2026-11-20T10:00:00.000Z',
    updated_at: '2026-11-20T10:00:00.000Z',
    ...overrides,
  };
}

test('canonicalizeTema avoids near-duplicate IA category variants', () => {
  assert.equal(canonicalizeTema('IA'), 'Inteligencia Artificial');
  assert.equal(canonicalizeTema('Artificial Intelligence'), 'Inteligencia Artificial');
  assert.equal(canonicalizeTema('Herramientas de IA'), 'Inteligencia Artificial');
  assert.equal(canonicalizeTema('Inteligencia Artificial'), 'Inteligencia Artificial');
});

test('findDuplicateRecurso detects duplicate by normalized URL or external_id', () => {
  const existing = [makeRecurso({})];
  const dupByUrl = findDuplicateRecurso(existing, {
    url_normalizada: 'https://www.instagram.com/reel/ABC123',
    plataforma: 'instagram',
    external_id: 'OTHER',
  });
  assert.equal(dupByUrl?.motivo, 'url_normalizada');

  const dupById = findDuplicateRecurso(existing, {
    url_normalizada: 'https://www.instagram.com/p/ABC123',
    plataforma: 'instagram',
    external_id: 'ABC123',
  });
  assert.equal(dupById?.motivo, 'external_id');
});

test('scoreConceptualSearch matches natural-language memory queries with reasons', () => {
  const items = [
    makeRecurso({ id: 'rec-agent' }),
    makeRecurso({
      id: 'rec-prod',
      url_normalizada: 'https://www.instagram.com/reel/PROD99',
      external_id: 'PROD99',
      titulo: 'Método semanal con tarjetas físicas para enfocarse mejor',
      resumen_breve: 'Organizá tus tareas clave del día sin aplicaciones complejas.',
      resumen_completo: 'Sistema analógico de bloques de tiempo.',
      idea_principal: 'Reducir la fricción diaria usando tres prioridades.',
      tema: 'Productividad Personal',
      subtema: 'Hábitos y enfoque',
      etiquetas: ['productividad', 'enfoque'],
      herramientas_mencionadas: ['Tarjetas de índice'],
      transcripcion: 'Cada mañana anoto solo tres objetivos.',
    }),
  ];

  const agentSearch = scoreConceptualSearch(items, 'El reel sobre un agente que respondía clientes');
  assert.equal(agentSearch[0]?.recurso.id, 'rec-agent');
  assert.ok(agentSearch[0]?.motivo_coincidencia.includes('Coincide por'));

  const prodSearch = scoreConceptualSearch(items, 'Reels sobre productividad');
  assert.equal(prodSearch[0]?.recurso.id, 'rec-prod');
});
