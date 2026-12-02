import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIdempotencyKey, parseSharePayload } from './shareParser';
import { findDuplicateRecurso } from './taxonomy';
import type { Recurso } from './types';

test('idempotency key remains identical across repeated share invocations with different tracking params', () => {
  const firstShare = parseSharePayload({
    text: 'Mirá este reel https://www.instagram.com/reel/C8Idem01/?igsh=aaa111',
  });
  const secondShare = parseSharePayload({
    url: 'https://m.instagram.com/reels/C8Idem01/?utm_source=ig_web_copy_link',
  });

  assert.equal(firstShare.ok, true);
  assert.equal(secondShare.ok, true);

  if (firstShare.ok && secondShare.ok) {
    const key1 = buildIdempotencyKey('ws-user-a', firstShare.urlNormalizada);
    const key2 = buildIdempotencyKey('ws-user-a', secondShare.urlNormalizada);
    assert.equal(key1, key2);

    // Different workspaces get isolated idempotency keys
    const keyOtherUser = buildIdempotencyKey('ws-user-b', secondShare.urlNormalizada);
    assert.notEqual(key1, keyOtherUser);
  }
});

test('explicit client idempotency_key prevents duplicate submissions during retries', () => {
  const k = buildIdempotencyKey('ws-1', 'https://www.instagram.com/reel/ABC', 'client-req-998877');
  assert.equal(k, 'client-req-998877');
});

test('duplicate detection links existing saved resource across URL format variants', () => {
  const saved: Recurso[] = [
    {
      id: 'rec-existing',
      user_id: 'u1',
      workspace_id: 'ws1',
      url_original: 'https://youtu.be/AbCdEf12345?si=old',
      url_normalizada: 'https://www.youtube.com/shorts/AbCdEf12345',
      plataforma: 'youtube',
      external_id: 'AbCdEf12345',
      content_hash: 'hash-1',
      creador: '@canal',
      thumbnail_url: null,
      video_url: null,
      titulo: 'Atajos de teclado para editar más rápido',
      resumen_breve: 'Resumen breve',
      resumen_completo: 'Resumen completo',
      idea_principal: 'Editar con atajos ahorra 40% del tiempo.',
      puntos_importantes: [],
      tema: 'Creación de Contenido',
      subtema: 'Edición y cámaras',
      etiquetas: ['edición'],
      herramientas_mencionadas: [],
      personas_mencionadas: [],
      aplicaciones_practicas: [],
      idioma: 'es',
      transcripcion: '',
      nivel_relevancia: 8,
      fecha_contenido: null,
      es_favorito: false,
      archivado: false,
      estado_analisis: 'guardado',
      error_publico: null,
      es_demo: false,
      ultimo_acceso_at: '2026-11-28T00:00:00.000Z',
      created_at: '2026-11-28T00:00:00.000Z',
      updated_at: '2026-11-28T00:00:00.000Z',
    },
  ];

  const incoming = parseSharePayload({
    url: 'https://www.youtube.com/shorts/AbCdEf12345?feature=share',
  });
  assert.equal(incoming.ok, true);
  if (incoming.ok) {
    const dup = findDuplicateRecurso(saved, {
      url_normalizada: incoming.urlNormalizada,
      plataforma: incoming.plataforma,
      external_id: incoming.externalId,
    });
    assert.equal(dup?.recurso.id, 'rec-existing');
  }
});
