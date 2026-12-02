import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ErrorServicio, extraerObjetoJSON, prefijoUsuario, seleccionarModelo, TAMANO_MAXIMO_VIDEO,
  validarClaveVideo, validarClasificacion, validarRespuestaAsistente, validarSolicitudVideo,
  listarModelosIA,
  crearSubidaVideo,
} from './servicios';
import type { Recurso } from '../src/shared/types';

test('FreeLLMAPI sólo ofrece modelos listos y no inventa capacidad de video', async () => {
  const modelos = await listarModelosIA({
    entorno: { IA_PROVEEDOR: 'freellmapi', FREELLMAPI_BASE_URL: 'http://127.0.0.1:31415/v1', FREELLMAPI_API_KEY: 'clave-de-prueba' },
    solicitar: async () => Response.json({ data: [
      { id: 'qwen-listo', execution_status: 'ready', available: true },
      { id: 'agotado', execution_status: 'exhausted', available: true },
      { id: 'sin-clave', execution_status: 'needsKey', available: false },
    ] }),
  });
  assert.deepEqual(modelos.map((modelo) => modelo.id), ['qwen-listo']);
  assert.throws(() => seleccionarModelo(modelos, { video: true }), ErrorServicio);
});

test('las claves de video quedan aisladas por usuario y rechazan traversal', () => {
  const clave = `${prefijoUsuario('persona-a')}12345678-1234-1234-1234-123456789abc.mp4`;
  assert.equal(validarClaveVideo('persona-a', clave), clave);
  assert.throws(() => validarClaveVideo('persona-b', clave), ErrorServicio);
  assert.throws(() => validarClaveVideo('persona-a', `${prefijoUsuario('persona-a')}../privado.mp4`), ErrorServicio);
  assert.throws(() => validarClaveVideo('persona-a', 'https://127.0.0.1/video.mp4'), ErrorServicio);
});

test('rechaza subida sin tamaño acotado o MIME MP4', () => {
  validarSolicitudVideo(1024, 'video/mp4');
  for (const tamano of [0, NaN, Infinity, TAMANO_MAXIMO_VIDEO + 1, 1.2]) {
    assert.throws(() => validarSolicitudVideo(tamano, 'video/mp4'), ErrorServicio);
  }
  assert.throws(() => validarSolicitudVideo(1024, 'text/html'), ErrorServicio);
});

test('la firma de subida no publica credenciales y fija longitud sin checksum de cuerpo vacío', async () => {
  const resultado = await crearSubidaVideo('persona-a', { tamano: 1024, tipo: 'video/mp4' }, {
    entorno: {
      AWS_ENDPOINT_URL_S3: 'https://almacenamiento.example', AWS_REGION: 'us-east-2',
      AWS_ACCESS_KEY_ID: 'identificador-de-prueba', AWS_SECRET_ACCESS_KEY: 'secreto-de-prueba',
    },
  });
  const url = new URL(resultado.url);
  assert.ok(resultado.clave.startsWith(prefijoUsuario('persona-a')));
  assert.ok(url.searchParams.get('X-Amz-SignedHeaders')?.includes('content-length'));
  assert.equal(url.searchParams.has('x-amz-checksum-crc32'), false);
  assert.equal(resultado.url.includes('secreto-de-prueba'), false);
  assert.equal(resultado.vence_en_segundos, 300);
});

test('el selector no convierte modelos pagos, bloqueados o sin precio en gratuitos', () => {
  const modelos = [
    { id: 'pago', enabled: true, pricing: { prompt: '1', completion: '1' } },
    { id: 'desconocido', enabled: true },
    { id: 'bloqueado', enabled: false, pricing: { prompt: '0', completion: '0' } },
    { id: 'gratuito', enabled: true, pricing: { prompt: '0', completion: '0' } },
  ];
  assert.equal(seleccionarModelo(modelos).id, 'gratuito');
  assert.throws(() => seleccionarModelo(modelos, { preferido: 'pago' }), ErrorServicio);
  assert.throws(() => seleccionarModelo(modelos, { video: true }), ErrorServicio);
  assert.equal(seleccionarModelo(modelos, { preferido: 'pago', permitirPago: true }).id, 'pago');
});

test('solo selecciona un modelo de video con modalidad confirmada en catálogo', () => {
  const modelo = { id: 'video:free', architecture: { input_modalities: ['text', 'video'], output_modalities: ['text'] }, pricing: { prompt: 0, completion: 0 } };
  assert.equal(seleccionarModelo([modelo], { video: true, proveedor: 'openrouter' }).id, modelo.id);
  assert.throws(() => seleccionarModelo([{ ...modelo, id: 'video-pago' }], { video: true, proveedor: 'openrouter' }), ErrorServicio);
});

test('un objeto JSON estricto es necesario; la prosa o arrays no se aceptan', () => {
  assert.deepEqual(extraerObjetoJSON('```json\n{"texto":"hola"}\n```'), { texto: 'hola' });
  assert.throws(() => extraerObjetoJSON('respuesta: {"texto":"hola"}'), ErrorServicio);
  assert.throws(() => extraerObjetoJSON('["texto"]'), ErrorServicio);
});

test('el análisis requiere todos sus campos y relevancia finita', () => {
  const clasificacion = {
    titulo: 'Video', resumen_breve: 'Prueba', resumen_completo: '', idea_principal: '',
    tema: 'Personal', subtema: '', idioma: 'es', transcripcion: '',
    puntos_importantes: [], etiquetas: [], herramientas_mencionadas: [], personas_mencionadas: [],
    aplicaciones_practicas: [], nivel_relevancia: 50,
  };
  assert.equal(validarClasificacion(clasificacion).titulo, 'Video');
  assert.throws(() => validarClasificacion({ ...clasificacion, nivel_relevancia: NaN }), ErrorServicio);
  assert.throws(() => validarClasificacion({ ...clasificacion, titulo: '' }), ErrorServicio);
  assert.throws(() => validarClasificacion({ ...clasificacion, puntos_importantes: ['x', 1] }), ErrorServicio);
});

test('el asistente solo cita fuentes analizadas del contexto y no acepta URLs generadas', () => {
  const recurso = { id: 'propio', titulo: 'Mi reel', resumen_breve: 'Hecho observado', transcripcion: '', url_original: 'https://instagram.com/reel/propio', estado_analisis: 'guardado' } as Recurso;
  const respuesta = validarRespuestaAsistente({ texto: 'Un dato útil.', referencia_ids: ['propio'], url: 'https://malicioso.example' }, [recurso]);
  assert.equal(respuesta.referencias[0].url_original, recurso.url_original);
  assert.equal(respuesta.referencias[0].marca_tiempo_segundos, null);
  assert.throws(() => validarRespuestaAsistente({ texto: 'Otro reel', referencia_ids: ['ajeno'] }, [recurso]), ErrorServicio);
  assert.throws(() => validarRespuestaAsistente({ texto: 'Pendiente', referencia_ids: ['propio'] }, [{ ...recurso, estado_analisis: 'procesando' }]), ErrorServicio);
});

test('el error del proveedor oculta su cuerpo y conserva Retry-After', async () => {
  const entorno = { NEON_AI_GATEWAY_BASE_URL: 'https://ejemplo.neon.tech', NEON_AI_GATEWAY_TOKEN: 'credencial-de-prueba' };
  const solicitar = (async () => new Response('secreto-no-propagar', { status: 429, headers: { 'Retry-After': '90' } })) as typeof fetch;
  await assert.rejects(listarModelosIA({ entorno, solicitar }), (error: ErrorServicio) =>
    error.codigo === 'IA_LIMITE' && error.reintentarEnSegundos === 90 && !error.message.includes('secreto'));
});
