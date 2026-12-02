import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarCambioRecurso, validarId, validarIds } from './dominio';

test('las ediciones públicas nunca cambian dueño, origen ni certifican análisis', () => {
  assert.deepEqual(validarCambioRecurso({ titulo: '  Mi reel  ', user_id: 'otro', workspace_id: 'otro', estado_analisis: 'guardado', video_url: 'https://ejemplo.com/video', transcripcion: 'inventada' }), { titulo: 'Mi reel' });
});
test('las selecciones rechazan identificadores inválidos antes de consultar PostgreSQL', () => {
  assert.throws(() => validarId("' OR 1=1--"));
  assert.throws(() => validarIds(['no-es-uuid']));
  assert.throws(() => validarIds(new Array(51).fill('ce00df9e-cad1-43dd-81ff-74bf04ed1ce1')));
  assert.deepEqual(validarIds(['ce00df9e-cad1-43dd-81ff-74bf04ed1ce1', 'ce00df9e-cad1-43dd-81ff-74bf04ed1ce1']), ['ce00df9e-cad1-43dd-81ff-74bf04ed1ce1']);
});
test('los cambios admitidos validan tipos y tamaños sin coerciones', () => {
  assert.throws(() => validarCambioRecurso({ es_favorito: 'false' }));
  assert.throws(() => validarCambioRecurso({ etiquetas: ['válida', 15] }));
  assert.throws(() => validarCambioRecurso({ titulo: 'x'.repeat(201) }));
  assert.throws(() => validarCambioRecurso(null as never));
  assert.deepEqual(validarCambioRecurso({ es_favorito: false, archivado: true, etiquetas: [' IA ', 'IA'] }), { es_favorito: false, archivado: true, etiquetas: ['IA'] });
});
