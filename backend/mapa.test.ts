import assert from 'node:assert/strict';
import test from 'node:test';
import { INSTRUCCION_RELACIONAR, mensajesRelacionar, validarRelaciones } from './mapa';
import type { FichaMapa } from '../src/shared/mapa';

const fichas: FichaMapa[] = ['a', 'b', 'c'].map((id) => ({ id, titulo: `Reel ${id}`, idea: 'idea '.repeat(100), tema: 'T', subtema: '', herramientas: ['H'], etiquetas: [], fecha: '2026-12-24T00:00:00Z' }));
const combinacion = (pasos: unknown[]) => ({ nombre: 'Plan', para_que: 'Lograr algo', pasos });

test('el pedido numera las fichas, no manda identificadores y no sugiere ningún tema', () => {
  const [sistema, usuario] = mensajesRelacionar(fichas.map((ficha, n) => ({ ...ficha, id: `identificador-${n}` })));
  assert.equal(usuario.content.includes('identificador-'), false);
  assert.ok(usuario.content.length < 1500);
  assert.equal(sistema.content, INSTRUCCION_RELACIONAR);
  assert.doesNotMatch(INSTRUCCION_RELACIONAR, /inteligencia|trading|programaci|marketing|fitness|cocina|dieta/i);
});
test('descarta reels inventados, repetidos o sin papel y conserva lo válido', () => {
  const { combinaciones } = validarRelaciones({ proyectos: [], combinaciones: [
    combinacion([{ n: 0, papel: 'Primero' }, { n: 0, papel: 'Otra vez' }, { n: 9, papel: 'No existe' }, { n: '1', papel: 'Texto' }, { n: 2, papel: 'Después' }, { n: 1, papel: ' ' }]),
    combinacion([{ n: 0, papel: 'Sola' }, { n: 7, papel: 'No existe' }]),
    { nombre: '', para_que: 'x', pasos: [{ n: 0, papel: 'a' }, { n: 1, papel: 'b' }] }, null, 'texto',
  ] }, fichas);
  assert.deepEqual(combinaciones, [{ nombre: 'Plan', para_que: 'Lograr algo', pasos: [{ recurso_id: 'a', papel: 'Primero' }, { recurso_id: 'c', papel: 'Después' }] }]);
});
test('un proyecto necesita por lo menos dos reels reales distintos', () => {
  const { proyectos } = validarRelaciones({ combinaciones: [], proyectos: [{ nombre: 'Uno', n: [0, 0, 8] }, { nombre: 'Dos', n: [0, 1, 1] }, { nombre: 'Sin lista' }] }, fichas);
  assert.deepEqual(proyectos, [{ nombre: 'Dos', recurso_ids: ['a', 'b'] }]);
});
test('una respuesta con otra forma se rechaza entera para no pisar el mapa anterior', () => {
  assert.throws(() => validarRelaciones({}, fichas));
  assert.throws(() => validarRelaciones({ combinaciones: [], proyectos: 'no' }, fichas));
});
