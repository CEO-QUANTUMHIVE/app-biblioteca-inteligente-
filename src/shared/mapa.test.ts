import assert from 'node:assert/strict';
import test from 'node:test';
import { conectar, construirMapa, construirPerfil, describirPerfil, ENLACES_POR_FICHA, ubicarArbol, vecinos, type FichaMapa } from './mapa';

const ficha = (id: string, datos: Partial<FichaMapa> = {}): FichaMapa => ({ id, titulo: `Reel ${id}`, idea: '', tema: 'Uno', subtema: '', herramientas: [], etiquetas: [], fecha: '2026-12-20T00:00:00Z', ...datos });
const relleno = (cantidad: number) => Array.from({ length: cantidad }, (_, n) => ficha(`x${n}`, { etiquetas: [`propia ${n}`] }));

test('conecta por la misma herramienta aunque esté escrita distinto y explica el motivo', () => {
  const enlaces = conectar([ficha('a', { herramientas: ['Horno Eléctrico'] }), ficha('b', { tema: 'Dos', herramientas: ['horno electrico'] }), ...relleno(6)]);
  assert.equal(enlaces.length, 1);
  assert.deepEqual([enlaces[0].a, enlaces[0].b, enlaces[0].motivo], ['a', 'b', 'Los dos hablan de Horno Eléctrico']);
});
test('estar en la misma subcategoría no alcanza para conectar dos reels', () => {
  assert.deepEqual(conectar([ficha('a', { subtema: 'Masas' }), ficha('b', { subtema: 'Masas' }), ...relleno(6)]), []);
});
test('lo que está en toda la biblioteca pesa menos que lo poco común', () => {
  const todas = Array.from({ length: 10 }, (_, n) => ficha(`f${n}`, { herramientas: ['Común', ...(n < 2 ? ['Rara'] : [])] }));
  const enlaces = conectar(todas);
  assert.deepEqual([enlaces[0].a, enlaces[0].b], ['f0', 'f1']);
  assert.equal(enlaces.length, 1, 'la herramienta que está en todos no une a todos con todos');
});
test('cada reel tiene un tope de conexiones y nunca se conecta consigo mismo', () => {
  const muchas = [...Array.from({ length: 12 }, (_, n) => ficha(`f${n}`, { herramientas: ['Pala', 'pala'], etiquetas: ['Pala'] })), ...relleno(100)];
  const enlaces = conectar(muchas);
  for (const { id } of muchas) assert.ok(vecinos(enlaces, id).length <= ENLACES_POR_FICHA);
  assert.ok(enlaces.length > 0 && enlaces.every(({ a, b }) => a !== b));
});
test('una herramienta muy repetida no conecta por sí sola; suma si hay algo más en común', () => {
  const fichas = Array.from({ length: 30 }, (_, n) => ficha(`f${n}`, n < 10 ? { herramientas: ['Muy repetida', ...(n < 2 ? ['Puntual'] : [])] } : {}));
  const enlaces = conectar(fichas);
  assert.deepEqual(enlaces.map(({ a, b, motivo }) => [a, b, motivo]), [['f0', 'f1', 'Los dos hablan de Puntual']]);
});
test('los pasos seguidos de una combinación quedan conectados una sola vez', () => {
  const ia = { relacionado_en: '2026-12-24T00:00:00Z', proyectos: [], combinaciones: [{ nombre: 'Plan', para_que: 'x', pasos: ['b', 'a'].map((recurso_id) => ({ recurso_id, papel: 'p' })) }] };
  const { enlaces } = construirMapa([ficha('a', { herramientas: ['H'] }), ficha('b', { herramientas: ['H'] }), ...relleno(6)], ia);
  assert.deepEqual(enlaces.map(({ motivo }) => motivo), ['Van juntos en: Plan']);
});
test('una biblioteca vacía o de un solo reel no falla', () => {
  assert.deepEqual(conectar([]), []);
  assert.deepEqual(conectar([ficha('a', { herramientas: ['x'] })]), []);
  assert.equal(construirMapa([], null).relacionado_en, null);
  assert.equal(describirPerfil(construirPerfil([])), '');
  assert.equal(ubicarArbol([], new Set()).nodos.length, 1);
});
test('un reel borrado o archivado sale de las combinaciones y de los proyectos', () => {
  const ia = { relacionado_en: '2026-12-24T00:00:00Z', combinaciones: [
    { nombre: 'Queda', para_que: 'x', pasos: ['a', 'b', 'borrado'].map((recurso_id) => ({ recurso_id, papel: 'p' })) },
    { nombre: 'Se va', para_que: 'x', pasos: ['a', 'borrado'].map((recurso_id) => ({ recurso_id, papel: 'p' })) },
  ], proyectos: [{ nombre: 'Se va', recurso_ids: ['a', 'borrado'] }, { nombre: 'Queda', recurso_ids: ['a', 'b'] }] };
  const mapa = construirMapa([ficha('a'), ficha('b')], ia);
  assert.deepEqual(mapa.combinaciones.map(({ nombre, pasos }) => [nombre, pasos.length]), [['Queda', 2]]);
  assert.deepEqual(mapa.perfil.proyectos.map(({ nombre }) => nombre), ['Queda']);
});
test('dos personas con reels distintos tienen perfiles distintos, sin nada escrito de antemano', () => {
  const ahora = Date.parse('2026-12-24T00:00:00Z');
  const cocina = construirPerfil([ficha('a', { tema: 'Cocina' }), ficha('b', { tema: 'Cocina', fecha: '2026-01-01T00:00:00Z' })], [], ahora);
  const autos = construirPerfil([ficha('c', { tema: 'Autos', herramientas: ['Llave'] }), ficha('d', { tema: 'Autos', herramientas: ['llave'] })], [], ahora);
  assert.deepEqual(cocina.temas, [{ nombre: 'Cocina', cantidad: 2, recientes: 1 }]);
  assert.equal(describirPerfil(autos), 'Guarda reels de: Autos (2). Herramientas que se repiten: Llave.');
});
test('el árbol se abre por ramas y ningún nodo se pisa con otro', () => {
  const fichas = [...Array.from({ length: 5 }, (_, n) => ficha(`a${n}`, { subtema: n < 3 ? 'S1' : 'S2' })), ficha('b', { tema: 'Dos' }), ficha('c', { tema: '' })];
  assert.deepEqual(ubicarArbol(fichas, new Set()).nodos.map(({ tipo }) => tipo), ['raiz', 'tema', 'tema', 'tema']);
  const { nodos, ancho, alto } = ubicarArbol(fichas, new Set(['t:Uno', 's:Uno|S1', 't:Dos']));
  assert.deepEqual(nodos.filter(({ tipo }) => tipo === 'reel').map(({ clave }) => clave), ['r:a0', 'r:a1', 'r:a2', 'r:b']);
  assert.equal(new Set(nodos.map(({ clave }) => clave)).size, nodos.length);
  for (const a of nodos) {
    assert.ok(a.x + a.ancho <= ancho && a.y + a.alto <= alto && a.x >= 0 && a.y >= 0);
    assert.ok(!a.padre || nodos.some(({ clave }) => clave === a.padre));
    for (const b of nodos) assert.ok(a === b || a.x >= b.x + b.ancho || b.x >= a.x + a.ancho || a.y >= b.y + b.alto || b.y >= a.y + a.alto, `${a.clave} pisa ${b.clave}`);
  }
});
