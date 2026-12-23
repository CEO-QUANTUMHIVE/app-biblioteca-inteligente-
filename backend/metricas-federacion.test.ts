import test from 'node:test';
import assert from 'node:assert/strict';
import { armarMetricas, redactarHito, CONSULTA_INGESTAS_POR_ESTADO, CONSULTA_RECURSOS } from './metricas-federacion';

const COMMIT = 'b7a7e543dbb9467daaa7801598906c360c895b82';

test('suma conteos por estado sin IDs ni contenido', () => {
  const metricas = armarMetricas(
    [
      { estado: 'guardado', total: 12, ultimos_7_dias: 3 },
      { estado: 'fallido', total: 4, ultimos_7_dias: 4 },
    ],
    12,
    COMMIT,
    new Date('2026-12-23T00:00:00Z'),
  );
  assert.deepEqual(metricas.ingestas, {
    guardado: { total: 12, ultimos_7_dias: 3 },
    fallido: { total: 4, ultimos_7_dias: 4 },
  });
  assert.equal(metricas.recursos_total, 12);
  const texto = JSON.stringify(metricas);
  assert.doesNotMatch(texto, /usuario|https?:|url/i);
});

test('un estado con forma rara no se copia tal cual', () => {
  const metricas = armarMetricas(
    [{ estado: 'https://instagram.com/reel/abc', total: 1, ultimos_7_dias: 1 }],
    0,
    COMMIT,
    new Date('2026-12-23T00:00:00Z'),
  );
  assert.deepEqual(Object.keys(metricas.ingestas), ['otro']);
});

test('exige el SHA completo del commit', () => {
  assert.throws(() => armarMetricas([], 0, 'b7a7e54', new Date()));
});

test('el hito nombra el componente y aclara que es agregado', () => {
  const hito = redactarHito(armarMetricas([], 0, COMMIT, new Date('2026-12-23T00:00:00Z')));
  assert.equal(hito.titulo, 'Métricas de la app PWA al 2026-12-23');
  assert.match(hito.contenido, /app-pwa/);
  assert.match(hito.contenido, /sin ingestas/);
  assert.match(hito.contenido, /no incluye datos de usuarios/);
});

test('las consultas sólo cuentan', () => {
  for (const consulta of [CONSULTA_INGESTAS_POR_ESTADO, CONSULTA_RECURSOS]) {
    assert.match(consulta, /count\(\*\)/);
    assert.doesNotMatch(consulta, /\burl|usuario_id|\bdatos\b|\b(INSERT|UPDATE|DELETE)\b/i);
  }
});
