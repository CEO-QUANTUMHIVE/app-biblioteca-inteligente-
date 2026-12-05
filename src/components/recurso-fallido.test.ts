import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResourceCard } from './ResourceCard';
import type { Recurso } from '../shared/types';

test('una ficha fallida conserva descripción y fuente además del motivo de error', () => {
  const recurso = {
    id:'reel', titulo:'Título del video', descripcion_original:'Descripción de la publicación',
    url_original:'https://www.instagram.com/reel/ABC/', estado_analisis:'fallido',
    error_publico:'Este video supera el tamaño admitido.', resumen_breve:'',
    plataforma:'instagram', created_at:'2026-12-04T00:00:00Z', etiquetas:[],
  } as unknown as Recurso;
  const html = renderToStaticMarkup(React.createElement(ResourceCard, { recurso, onOpen:()=>{} }));
  assert.ok(html.includes('Título del video'));
  assert.ok(html.includes('Descripción de la publicación'));
  assert.ok(html.includes('Este video supera el tamaño admitido.'));
  assert.ok(html.includes('href="https://www.instagram.com/reel/ABC/"'));
  assert.ok(html.includes('Abrir enlace original'));
});
