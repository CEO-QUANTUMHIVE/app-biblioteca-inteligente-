import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  completarChatAzure, construirMensajesVideoAzure, ErrorAzure, LIMITE_AUDIO_TRANSCRIPCION,
  obtenerConfiguracionAzure, transcribirAudioAzure,
} from './azure';
import { extraerAudioVideo, extraerCuadrosVideo, marcasDeCuadros } from './cuadros-video';
import { analizarVideoAlmacenado, listarModelosIA, prefijoUsuario, prepararVideoParaAnalisis } from './servicios';

// Proveedor simulado: ninguna prueba sale a la red ni usa claves reales.
const entornoAzure = {
  IA_PROVEEDOR: 'azure',
  AZURE_OPENAI_ENDPOINT: 'https://recurso-prueba.openai.azure.com/',
  AZURE_OPENAI_API_KEY: 'clave-simulada',
  AZURE_OPENAI_API_VERSION: '2024-10-21',
  AZURE_OPENAI_DESPLIEGUE_VIDEO: 'vision-mini',
  AZURE_OPENAI_DESPLIEGUE_AUDIO: 'transcripcion',
  AZURE_OPENAI_CONSUMO_AUTORIZADO: 'true',
  AWS_ENDPOINT_URL_S3: 'https://almacenamiento.example', AWS_REGION: 'us-east-2',
  AWS_ACCESS_KEY_ID: 'identificador-de-prueba', AWS_SECRET_ACCESS_KEY: 'secreto-de-prueba',
};

const clasificacion = {
  titulo: 'Reel de prueba', resumen_breve: 'Breve', resumen_completo: 'Completo', idea_principal: 'Idea',
  puntos_importantes: ['uno'], tema: 'Tema', subtema: 'Subtema', etiquetas: ['prueba'],
  herramientas_mencionadas: [], personas_mencionadas: [], aplicaciones_practicas: [],
  idioma: 'es', transcripcion: 'texto inventado por el modelo', nivel_relevancia: 50,
};

const respuestaChat = (contenido: unknown, finish_reason = 'stop') =>
  Response.json({ choices: [{ message: { content: JSON.stringify(contenido) }, finish_reason }] });

const FFMPEG = process.env.FFMPEG_RUTA_PRUEBAS || 'ffmpeg';
const hayFFmpeg = spawnSync(FFMPEG, ['-version'], { stdio: 'ignore' }).status === 0;

/** MP4 sintético (imagen de prueba + tono), con el índice moov al final como muchos reels. */
function videoSintetico(segundos = 6, conAudio = true): Buffer {
  const directorio = mkdtempSync(join(tmpdir(), 'prueba-azure-'));
  try {
    const salida = join(directorio, 'v.mp4');
    const resultado = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc=size=320x240:rate=10:duration=${segundos}`,
      ...(conAudio ? ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${segundos}`, '-c:a', 'aac'] : []),
      '-c:v', 'mpeg4', '-shortest', salida]);
    assert.equal(resultado.status, 0, 'no se pudo generar el video de prueba');
    return readFileSync(salida);
  } finally { rmSync(directorio, { recursive: true, force: true }); }
}

const clavePropia = `${prefijoUsuario('persona-a')}12345678-1234-1234-1234-123456789abc.mp4`;
function almacenamientoPrueba(bytes: Buffer) {
  const cliente = new S3Client({
    endpoint: entornoAzure.AWS_ENDPOINT_URL_S3, region: entornoAzure.AWS_REGION, forcePathStyle: true,
    credentials: { accessKeyId: entornoAzure.AWS_ACCESS_KEY_ID, secretAccessKey: entornoAzure.AWS_SECRET_ACCESS_KEY },
  });
  cliente.send = (async (comando: any) => {
    assert.equal(comando.input.Key, clavePropia);
    if (comando instanceof HeadObjectCommand) return { ContentLength: bytes.length, ContentType: 'video/mp4' };
    assert.ok(comando instanceof GetObjectCommand);
    const rango = /^bytes=(\d+)-(\d+)$/.exec(comando.input.Range || '');
    const parte = rango ? bytes.subarray(Number(rango[1]), Number(rango[2]) + 1) : bytes;
    return { ContentLength: parte.length, Body: { transformToByteArray: async () => parte } };
  }) as typeof cliente.send;
  return cliente;
}

test('la configuración de Azure exige endpoint oficial, despliegue y autorización de consumo', () => {
  const configuracion = obtenerConfiguracionAzure(entornoAzure);
  assert.equal(configuracion.endpoint, 'https://recurso-prueba.openai.azure.com');
  assert.equal(configuracion.despliegueChat, 'vision-mini'); // Sin despliegue de chat usa el de video.
  assert.equal(configuracion.parametroTokens, 'max_completion_tokens');
  assert.equal(configuracion.cuadros, 8);
  for (const endpoint of ['http://recurso.openai.azure.com', 'https://atacante.example', 'https://recurso.openai.azure.com/openai/v1', 'https://recurso.openai.azure.com.atacante.example']) {
    assert.throws(() => obtenerConfiguracionAzure({ ...entornoAzure, AZURE_OPENAI_ENDPOINT: endpoint }), { codigo: 'AZURE_ENDPOINT_SIN_CONFIGURAR' });
  }
  assert.throws(() => obtenerConfiguracionAzure({ ...entornoAzure, AZURE_OPENAI_CONSUMO_AUTORIZADO: 'false' }), { codigo: 'AZURE_CONSUMO_SIN_CONFIGURAR' });
  assert.doesNotThrow(() => obtenerConfiguracionAzure({ ...entornoAzure, AZURE_OPENAI_CONSUMO_AUTORIZADO: undefined }, { inferencia: false }));
  assert.throws(() => obtenerConfiguracionAzure({ ...entornoAzure, AZURE_VIDEO_CUADROS: '11' }), { codigo: 'AZURE_PARAMETRO_SIN_CONFIGURAR' });
  assert.throws(() => obtenerConfiguracionAzure({ ...entornoAzure, AZURE_OPENAI_DESPLIEGUE_VIDEO: '../otro' }), { codigo: 'AZURE_DESPLIEGUE_SIN_CONFIGURAR' });
  assert.throws(() => obtenerConfiguracionAzure({ ...entornoAzure, AZURE_OPENAI_API_VERSION: 'ultima' }), { codigo: 'AZURE_VERSION_SIN_CONFIGURAR' });
});

test('el chat usa el despliegue configurado, la clave por cabecera y JSON, sin consumir si no está autorizado', async () => {
  let llamadas = 0;
  const texto = await completarChatAzure([{ role: 'user', content: 'Respondé en JSON' }], { video: false, maximoTokens: 1234 }, {
    entorno: { ...entornoAzure, AZURE_OPENAI_DESPLIEGUE_CHAT: 'chat-mini', AZURE_OPENAI_ESFUERZO_RAZONAMIENTO: 'minimal' },
    solicitar: async (url, opciones) => {
      llamadas++;
      assert.equal(String(url), 'https://recurso-prueba.openai.azure.com/openai/deployments/chat-mini/chat/completions?api-version=2024-10-21');
      const cabeceras = opciones?.headers as Record<string, string>;
      assert.equal(cabeceras['api-key'], 'clave-simulada');
      assert.equal('Authorization' in cabeceras, false);
      const cuerpo = JSON.parse(String(opciones?.body));
      assert.equal(cuerpo.max_completion_tokens, 1234);
      assert.equal(cuerpo.reasoning_effort, 'minimal');
      assert.deepEqual(cuerpo.response_format, { type: 'json_object' });
      assert.equal('model' in cuerpo, false); // El modelo lo define el despliegue, no el código.
      return respuestaChat({ ok: true });
    },
  });
  assert.equal(llamadas, 1);
  assert.deepEqual(JSON.parse(texto), { ok: true });
  await assert.rejects(() => completarChatAzure([{ role: 'user', content: 'x' }], { video: false, maximoTokens: 100 }, {
    entorno: { ...entornoAzure, AZURE_OPENAI_CONSUMO_AUTORIZADO: 'false' },
    solicitar: async () => { llamadas++; return respuestaChat({}); },
  }), { codigo: 'AZURE_CONSUMO_SIN_CONFIGURAR' });
  assert.equal(llamadas, 1);
});

test('los errores de Azure se traducen sin exponer el cuerpo del proveedor', async () => {
  const casos: Array<[Response, string, number]> = [
    [Response.json({ error: { code: 'content_filter', message: 'prompt privado' } }, { status: 400 }), 'AZURE_FILTRO_CONTENIDO', 422],
    [new Response('{}', { status: 429, headers: { 'retry-after': '30' } }), 'AZURE_LIMITE', 429],
    [Response.json({ error: { message: 'clave-simulada' } }, { status: 401 }), 'AZURE_CREDENCIAL_INVALIDA', 503],
    [Response.json({}, { status: 404 }), 'AZURE_DESPLIEGUE_SIN_CONFIGURAR', 503],
    [Response.json({}, { status: 500 }), 'AZURE_ERROR_PROVEEDOR', 503],
    [respuestaChat({}, 'content_filter'), 'AZURE_FILTRO_CONTENIDO', 422],
    [respuestaChat({}, 'length'), 'AZURE_RESPUESTA_INVALIDA', 503],
  ];
  for (const [respuesta, codigo, estado] of casos) {
    await assert.rejects(() => completarChatAzure([{ role: 'user', content: 'JSON' }], { video: false, maximoTokens: 100 }, {
      entorno: entornoAzure, solicitar: async () => respuesta,
    }), (error: ErrorAzure) => {
      assert.equal(error.codigo, codigo);
      assert.equal(error.estado, estado);
      assert.equal(error.message.includes('clave-simulada') || error.message.includes('prompt privado'), false);
      if (codigo === 'AZURE_LIMITE') assert.equal(error.reintentarEnSegundos, 30);
      return true;
    });
  }
});

test('Azure admite hasta 10 imágenes por solicitud y la transcripción hasta 25 MB', async () => {
  const cuadros = Array.from({ length: 12 }, (_v, indice) => ({ segundo: indice, jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) }));
  const mensajes = construirMensajesVideoAzure(cuadros, 'hola', 'low', 12);
  const partes = mensajes[1].content as Array<{ type: string; image_url?: { url: string; detail?: string } }>;
  const imagenes = partes.filter((parte) => parte.type === 'image_url');
  assert.equal(imagenes.length, 10);
  assert.ok(imagenes.every((parte) => parte.image_url!.url.startsWith('data:image/jpeg;base64,') && parte.image_url!.detail === 'low'));
  let llamadas = 0;
  await assert.rejects(() => completarChatAzure([{ role: 'user', content: Array.from({ length: 11 }, () => ({ type: 'image_url' as const, image_url: { url: 'data:image/jpeg;base64,AA==' } })) }],
    { video: true, maximoTokens: 100 }, { entorno: entornoAzure, solicitar: async () => { llamadas++; return respuestaChat({}); } }),
  { codigo: 'AZURE_SOLICITUD_RECHAZADA' });
  await assert.rejects(() => transcribirAudioAzure(new Uint8Array(LIMITE_AUDIO_TRANSCRIPCION + 1), { nombreArchivo: 'video.mp4', tipo: 'video/mp4' },
    { entorno: entornoAzure, solicitar: async () => { llamadas++; return Response.json({ text: '' }); } }), { codigo: 'VIDEO_TAMANO_AZURE' });
  assert.equal(llamadas, 0);
});

test('la transcripción va como multipart al despliegue de audio', async () => {
  const texto = await transcribirAudioAzure(Buffer.from('audio-simulado-m4a'), { nombreArchivo: 'audio.m4a', tipo: 'audio/mp4' }, {
    entorno: { ...entornoAzure, AZURE_OPENAI_API_VERSION_AUDIO: '2024-06-01' },
    solicitar: async (url, opciones) => {
      assert.equal(String(url), 'https://recurso-prueba.openai.azure.com/openai/deployments/transcripcion/audio/transcriptions?api-version=2024-06-01');
      const formulario = opciones?.body as FormData;
      assert.ok(formulario instanceof FormData);
      assert.equal((formulario.get('file') as File).name, 'audio.m4a');
      assert.equal(formulario.get('response_format'), 'json');
      return Response.json({ text: '  hola mundo  ' });
    },
  });
  assert.equal(texto, 'hola mundo');
});

test('las marcas de cuadros cubren todo el video y nunca pasan de 10', () => {
  assert.deepEqual(marcasDeCuadros(10, 5), [1, 3, 5, 7, 9]);
  assert.equal(marcasDeCuadros(60, 50).length, 10);
  assert.deepEqual(marcasDeCuadros(0, 3), [0]);
});

test('el catálogo de Azure informa despliegues sin presentarlos como gratuitos', async () => {
  const modelos = await listarModelosIA({ entorno: { ...entornoAzure, AZURE_OPENAI_CONSUMO_AUTORIZADO: 'false' }, solicitar: async () => assert.fail('no consulta la red') });
  assert.deepEqual(modelos.map((modelo) => modelo.id), ['vision-mini']);
  assert.equal(modelos[0].pricing, undefined);
});

test('sin FFmpeg ni autorización de sólo audio, Azure no reserva inferencias ni lee el video', async () => {
  let llamadas = 0;
  const cliente = almacenamientoPrueba(Buffer.alloc(32));
  cliente.send = (async () => { llamadas++; throw new Error('no debería leer'); }) as typeof cliente.send;
  await assert.rejects(() => prepararVideoParaAnalisis('persona-a', clavePropia, { entorno: entornoAzure, clienteS3: cliente }), { codigo: 'VIDEO_CUADROS_SIN_CONFIGURAR' });
  await assert.rejects(() => analizarVideoAlmacenado('persona-a', clavePropia, {
    entorno: entornoAzure, clienteS3: cliente, solicitar: async () => { llamadas++; return respuestaChat({}); },
  }), { codigo: 'VIDEO_CUADROS_SIN_CONFIGURAR' });
  assert.equal(llamadas, 0);
});

test('FFmpeg extrae cuadros JPEG y separa el audio de un MP4 real', { skip: !hayFFmpeg && 'FFmpeg no está instalado' }, async () => {
  const video = videoSintetico(6, true);
  const cuadros = await extraerCuadrosVideo(video, { ffmpeg: FFMPEG, duracionSegundos: 6, cantidad: 4, anchoMaximo: 256 });
  assert.equal(cuadros.length, 4);
  assert.deepEqual(cuadros.map((cuadro) => cuadro.segundo), [0.8, 2.3, 3.8, 5.3]);
  assert.ok(cuadros.every((cuadro) => cuadro.jpeg[0] === 0xff && cuadro.jpeg[1] === 0xd8));
  const audio = await extraerAudioVideo(video, { ffmpeg: FFMPEG });
  assert.ok(audio && audio.toString('ascii', 4, 8) === 'ftyp');
  assert.equal(await extraerAudioVideo(videoSintetico(3, false), { ffmpeg: FFMPEG }), null);
});

test('Azure analiza con cuadros + transcripción y guarda la transcripción real, no la del modelo', { skip: !hayFFmpeg && 'FFmpeg no está instalado' }, async () => {
  const video = videoSintetico(6, true);
  const llamadas: string[] = [];
  const resultado = await analizarVideoAlmacenado('persona-a', clavePropia, {
    entorno: { ...entornoAzure, FFMPEG_RUTA: FFMPEG, AZURE_VIDEO_CUADROS: '3' },
    clienteS3: almacenamientoPrueba(video),
    solicitar: async (url, opciones) => {
      const ruta = new URL(String(url)).pathname;
      llamadas.push(ruta);
      if (ruta.endsWith('/audio/transcriptions')) return Response.json({ text: 'esto es lo que se dice' });
      const cuerpo = JSON.parse(String(opciones?.body));
      const partes = cuerpo.messages[1].content as Array<{ type: string; text?: string }>;
      assert.equal(partes.filter((parte) => parte.type === 'image_url').length, 3);
      assert.ok(partes.some((parte) => parte.text?.includes('esto es lo que se dice')));
      assert.equal(String(opciones?.body).includes('X-Amz-'), false);
      return respuestaChat(clasificacion);
    },
  });
  assert.deepEqual(llamadas, ['/openai/deployments/transcripcion/audio/transcriptions', '/openai/deployments/vision-mini/chat/completions']);
  assert.equal(resultado.transcripcion, 'esto es lo que se dice');
  assert.equal(resultado.titulo, 'Reel de prueba');
});

test('sin FFmpeg y con sólo audio autorizado, transcribe el MP4 y avisa al modelo que no hay imagen', async () => {
  // MP4 mínimo con duración en mvhd: no hace falta FFmpeg en este recorrido.
  const caja = (tipo: string, cuerpo: Buffer) => { const c = Buffer.alloc(8); c.writeUInt32BE(8 + cuerpo.length); c.write(tipo, 4, 'ascii'); return Buffer.concat([c, cuerpo]); };
  const mvhd = Buffer.alloc(20); mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(30_000, 16);
  const video = Buffer.concat([caja('ftyp', Buffer.from('isom0000')), caja('moov', caja('mvhd', mvhd))]);
  const resultado = await analizarVideoAlmacenado('persona-a', clavePropia, {
    entorno: { ...entornoAzure, AZURE_VIDEO_PERMITIR_SOLO_AUDIO: 'true' },
    clienteS3: almacenamientoPrueba(video),
    solicitar: async (url, opciones) => {
      if (String(url).includes('/audio/transcriptions')) {
        assert.equal(((opciones?.body as FormData).get('file') as File).name, 'video.mp4');
        return Response.json({ text: 'solo audio' });
      }
      const partes = JSON.parse(String(opciones?.body)).messages[1].content as Array<{ type: string; text?: string }>;
      assert.equal(partes.some((parte) => parte.type === 'image_url'), false);
      assert.ok(partes[0].text?.includes('No hay cuadros'));
      return respuestaChat(clasificacion);
    },
  });
  assert.equal(resultado.transcripcion, 'solo audio');
});
