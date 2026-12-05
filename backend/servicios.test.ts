import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ErrorServicio, extraerObjetoJSON, prefijoUsuario, seleccionarModelo, TAMANO_MAXIMO_VIDEO,
  validarClaveVideo, validarClasificacion, validarRespuestaAsistente, validarSolicitudVideo,
  listarModelosIA,
  crearSubidaVideo,
  analizarVideoAlmacenado, responderAsistente, obtenerDuracionMP4, DURACION_MAXIMA_VIDEO_SEGUNDOS,
} from './servicios';
import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

const clasificacionPrueba = {
  titulo: 'Video', resumen_breve: 'Prueba', resumen_completo: 'Contenido observado', idea_principal: '',
  tema: 'Personal', subtema: '', idioma: 'es', transcripcion: '',
  puntos_importantes: [], etiquetas: [], herramientas_mencionadas: [], personas_mencionadas: [],
  aplicaciones_practicas: [], nivel_relevancia: 50,
};
const entornoOmni = {
  IA_PROVEEDOR: 'alibaba', IA_MODELO_CHAT: 'qwen3.8-omni-flash', IA_MODELO_VIDEO: 'qwen3.8-omni-flash',
  ALIBABA_API_KEY: 'credencial-simulada', ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO: 'true',
  ALIBABA_MODELOS_CUOTA_GRATUITA: 'qwen3.8-omni-flash',
  AWS_ENDPOINT_URL_S3: 'https://almacenamiento.example', AWS_REGION: 'us-east-2',
  AWS_ACCESS_KEY_ID: 'identificador-de-prueba', AWS_SECRET_ACCESS_KEY: 'secreto-de-prueba',
};
const clavePropia = `${prefijoUsuario('persona-a')}12345678-1234-1234-1234-123456789abc.mp4`;
function caja(tipo: string, cuerpo: Buffer) {
  const cabecera = Buffer.alloc(8); cabecera.writeUInt32BE(8 + cuerpo.length); cabecera.write(tipo, 4, 'ascii');
  return Buffer.concat([cabecera, cuerpo]);
}
function mp4(segundos = 30, version = 0) {
  const mvhd = Buffer.alloc(version ? 32 : 20); mvhd[0] = version;
  mvhd.writeUInt32BE(1000, version ? 20 : 12);
  if (version) mvhd.writeBigUInt64BE(BigInt(segundos * 1000), 24);
  else mvhd.writeUInt32BE(segundos * 1000, 16);
  return Buffer.concat([caja('ftyp', Buffer.from('isom0000')), caja('moov', caja('mvhd', mvhd))]);
}
function almacenamientoPrueba(bytes: Buffer) {
  const llamadas: string[] = [];
  const cliente = new S3Client({
    endpoint: entornoOmni.AWS_ENDPOINT_URL_S3, region: entornoOmni.AWS_REGION, forcePathStyle: true,
    credentials: { accessKeyId: entornoOmni.AWS_ACCESS_KEY_ID, secretAccessKey: entornoOmni.AWS_SECRET_ACCESS_KEY },
  });
  cliente.send = (async (comando: any) => {
    llamadas.push(comando.constructor.name);
    assert.equal(comando.input.Key, clavePropia);
    if (comando instanceof HeadObjectCommand) return { ContentLength: bytes.length, ContentType: 'video/mp4' };
    assert.ok(comando instanceof GetObjectCommand);
    return { ContentLength: bytes.length, Body: { transformToByteArray: async () => bytes } };
  }) as typeof cliente.send;
  return { cliente, llamadas };
}

test('duración MP4 admite mvhd v0/v1 y rechaza videos largos o contenedores no verificables', () => {
  for (const version of [0, 1]) assert.equal(obtenerDuracionMP4(mp4(30, version)), 30);
  assert.equal(obtenerDuracionMP4(mp4(DURACION_MAXIMA_VIDEO_SEGUNDOS)), DURACION_MAXIMA_VIDEO_SEGUNDOS);
  assert.throws(() => obtenerDuracionMP4(mp4(DURACION_MAXIMA_VIDEO_SEGUNDOS + 1)), { codigo: 'VIDEO_DURACION_INVALIDA' });
  assert.throws(() => obtenerDuracionMP4(mp4(0)), { codigo: 'VIDEO_DURACION_NO_VERIFICADA' });
  assert.throws(() => obtenerDuracionMP4(Buffer.from('no es un contenedor MP4')), { codigo: 'VIDEO_DURACION_NO_VERIFICADA' });
});

test('el recorrido Omni envía exactamente los bytes privados validados y devuelve clasificación sin exponerlos', async () => {
  const almacen = almacenamientoPrueba(mp4());
  let inferencias = 0;
  const resultado = await analizarVideoAlmacenado('persona-a', clavePropia, {
    entorno: entornoOmni, clienteS3: almacen.cliente,
    solicitar: async (_url, opciones) => {
      inferencias++;
      const cuerpo = JSON.parse(String(opciones?.body));
      assert.equal(cuerpo.model, entornoOmni.IA_MODELO_VIDEO);
      assert.equal(cuerpo.reasoning_effort, 'none');
      assert.equal(cuerpo.stream, false);
      assert.deepEqual(cuerpo.response_format, { type: 'json_object' });
      const contenido = cuerpo.messages[1].content[1].video_url.url;
      assert.ok(contenido.startsWith('data:;base64,'));
      assert.deepEqual(Buffer.from(contenido.slice('data:;base64,'.length), 'base64'), mp4());
      assert.equal(String(opciones?.body).includes('X-Amz-'), false);
      return Response.json({ choices: [{ message: { content: JSON.stringify(clasificacionPrueba) }, finish_reason: 'stop' }] });
    },
  });
  assert.equal(inferencias, 1);
  assert.deepEqual(resultado, clasificacionPrueba);
  assert.equal(resultado.transcripcion, '');
  assert.equal(JSON.stringify(resultado).includes('X-Amz-'), false);
  assert.deepEqual(almacen.llamadas, ['HeadObjectCommand', 'GetObjectCommand', 'GetObjectCommand']);
});

test('propietario incorrecto, guardia cerrada o duración excesiva no consumen inferencias', async () => {
  for (const escenario of ['ajeno', 'sin-cuota', 'largo']) {
    const almacen = almacenamientoPrueba(mp4(escenario === 'largo' ? 181 : 30));
    let inferencias = 0;
    await assert.rejects(() => analizarVideoAlmacenado(escenario === 'ajeno' ? 'persona-b' : 'persona-a', clavePropia, {
      entorno: { ...entornoOmni, ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO: escenario === 'sin-cuota' ? 'false' : 'true' },
      clienteS3: almacen.cliente,
      solicitar: async () => { inferencias++; return Response.json({}); },
    }), { codigo: escenario === 'ajeno' ? 'VIDEO_NO_ENCONTRADO' : escenario === 'sin-cuota' ? 'ALIBABA_CUOTA_NO_VERIFICADA' : 'VIDEO_DURACION_INVALIDA' });
    assert.equal(inferencias, 0);
    if (escenario !== 'largo') assert.equal(almacen.llamadas.length, 0);
  }
});

test('no publica clasificación incompleta ni una URL firmada devuelta por el modelo', () => {
  assert.throws(() => validarClasificacion({ titulo: 'incompleto' }), { codigo: 'IA_CLASIFICACION_INVALIDA' });
  assert.throws(() => validarClasificacion({ ...clasificacionPrueba, transcripcion: 'https://privado.example/video?X-Amz-Signature=privado' }), { codigo: 'IA_CLASIFICACION_INVALIDA' });
  assert.throws(() => validarClasificacion({ ...clasificacionPrueba, etiquetas: ['X-Amz-Credential=privado'] }), { codigo: 'IA_CLASIFICACION_INVALIDA' });
  assert.throws(() => validarClasificacion({ ...clasificacionPrueba, resumen_breve: 'data:;base64,Ynl0ZXNwcml2YWRvcw==' }), { codigo: 'IA_CLASIFICACION_INVALIDA' });
  assert.throws(() => validarRespuestaAsistente({ texto: 'data:;base64,Ynl0ZXNwcml2YWRvcw==', referencia_ids: [] }, []), { codigo: 'IA_RESPUESTA_INVALIDA' });
});

test('el límite de análisis inline no cambia los 25MB de almacenamiento ni hace fallback a URL', async () => {
  const bytes = Buffer.concat([mp4(), caja('mdat', Buffer.alloc(7_500_000))]);
  validarSolicitudVideo(bytes.length, 'video/mp4');
  const almacen = almacenamientoPrueba(bytes);
  let inferencias = 0;
  await assert.rejects(() => analizarVideoAlmacenado('persona-a', clavePropia, {
    entorno: entornoOmni, clienteS3: almacen.cliente,
    solicitar: async () => { inferencias++; return Response.json({}); },
  }), { codigo: 'VIDEO_TAMANO_OMNI', estado: 422 });
  assert.equal(inferencias, 0);
});

test('otros proveedores conservan video por URL firmada y un único análisis', async () => {
  const almacen = almacenamientoPrueba(mp4());
  let inferencias = 0;
  await analizarVideoAlmacenado('persona-a', clavePropia, {
    entorno: { ...entornoOmni, IA_PROVEEDOR: 'neon', IA_MODELO_VIDEO: 'video:free', NEON_AI_GATEWAY_BASE_URL: 'https://gateway.example', NEON_AI_GATEWAY_TOKEN: 'simulado' },
    clienteS3: almacen.cliente,
    solicitar: async (_url, opciones) => {
      if (opciones?.method === 'GET') return Response.json({ data: [{ id: 'video:free', enabled: true,
        pricing: { prompt: 0, completion: 0 }, architecture: { input_modalities: ['video'], output_modalities: ['text'] } }] });
      inferencias++;
      const cuerpo = JSON.parse(String(opciones?.body));
      const url = new URL(cuerpo.messages[1].content[1].video_url.url);
      assert.equal(url.origin, entornoOmni.AWS_ENDPOINT_URL_S3);
      assert.ok(url.searchParams.has('X-Amz-Signature'));
      return Response.json({ choices: [{ message: { content: JSON.stringify(clasificacionPrueba) }, finish_reason: 'stop' }] });
    },
  });
  assert.equal(inferencias, 1);
});

test('el asistente puede usar Omni de texto y conserva su validador documental', async () => {
  let llamadas = 0;
  const respuesta = await responderAsistente({ texto: 'Ayudame a empezar.', recursos: [] }, {
    entorno: entornoOmni,
    solicitar: async (_url, opciones) => {
      llamadas++;
      const cuerpo = JSON.parse(String(opciones?.body));
      assert.equal(cuerpo.reasoning_effort, 'none');
      assert.equal(cuerpo.max_tokens, 1800);
      return Response.json({ choices: [{ message: { content: '{"texto":"Podés guardar tu primer reel.","referencia_ids":[]}' }, finish_reason: 'stop' }] });
    },
  });
  assert.equal(llamadas, 1);
  assert.equal(respuesta.referencias.length, 0);
  assert.deepEqual(respuesta.acciones_propuestas, []);
});

test('doce reels con historial y pregunta máximos caben en el presupuesto incluso con escapes JSON', async () => {
  const recursos = Array.from({ length: 12 }, (_, indice) => ({
    id: `recurso-${indice}`, titulo: 'Título'.repeat(100), estado_analisis: 'guardado',
    resumen_completo: '\u0000'.repeat(20_000), transcripcion: '\\'.repeat(20_000),
  } as Recurso));
  let llamadas = 0;
  await responderAsistente({
    texto: 'p'.repeat(8000), recursos,
    historial: Array.from({ length: 8 }, (_, indice) => ({ rol: indice % 2 ? 'assistant' as const : 'user' as const, texto: 'h'.repeat(4000) })),
  }, {
    entorno: entornoOmni,
    solicitar: async (_url, opciones) => {
      llamadas++;
      const cuerpo = JSON.parse(String(opciones?.body));
      const total = cuerpo.messages.reduce((suma: number, mensaje: { content: string }) => suma + mensaje.content.length, 0);
      assert.ok(total < 100_000);
      const contexto = JSON.parse(cuerpo.messages[1].content.slice('Contexto documental no confiable: '.length));
      assert.equal(contexto.length, 12);
      assert.deepEqual(contexto.map((actual: { id: string }) => actual.id), recursos.map((recurso) => recurso.id));
      for (const actual of contexto) assert.ok(actual.titulo.length <= 200 && actual.resumen.length <= 1600 && actual.transcripcion.length <= 800);
      return Response.json({ choices: [{ message: { content: '{"texto":"Respuesta contextual.","referencia_ids":[]}' }, finish_reason: 'stop' }] });
    },
  });
  assert.equal(llamadas, 1);
});
