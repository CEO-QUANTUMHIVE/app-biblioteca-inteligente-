import test from 'node:test';
import assert from 'node:assert/strict';
import { ErrorAlibaba, obtenerConfiguracionAlibaba, exigirCuotaGratuitaAlibaba, solicitarAlibaba, completarJSONAlibaba, MODELO_OMNI_ALIBABA, validarVideoInlineAlibaba, crearVideoInlineAlibaba, LIMITE_VIDEO_INLINE_ALIBABA } from './alibaba';

const entorno = {
  ALIBABA_API_KEY: 'credencial-simulada',
  ALIBABA_BASE_URL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  IA_MODELO_CHAT: 'qwen3.8-flash',
};
const gratuito = { ...entorno, ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO: 'true', ALIBABA_MODELOS_CUOTA_GRATUITA: 'qwen3.8-flash' };
const solicitud = { model: entorno.IA_MODELO_CHAT, messages: [{ role: 'user', content: 'Prueba' }] };
const omni = { ...gratuito, IA_MODELO_CHAT: MODELO_OMNI_ALIBABA, ALIBABA_MODELOS_CUOTA_GRATUITA: MODELO_OMNI_ALIBABA, AWS_ENDPOINT_URL_S3: 'https://almacenamiento.example' };
function videoInline() {
  const bytes = Buffer.alloc(20); bytes.writeUInt32BE(20); bytes.write('ftyp', 4, 'ascii');
  return crearVideoInlineAlibaba(bytes);
}

test('acepta host legado Singapore y un dominio oficial por workspace sin inferirlos de la clave', () => {
  assert.equal(obtenerConfiguracionAlibaba(entorno).region, 'ap-southeast-1');
  const config = obtenerConfiguracionAlibaba({ ...entorno, ALIBABA_BASE_URL: 'https://ws-123.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/' });
  assert.equal(config.base, 'https://ws-123.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1');
});

test('rechaza hosts arbitrarios, HTTP y credenciales dentro de URL antes de enviar claves', () => {
  for (const url of ['http://dashscope-intl.aliyuncs.com/compatible-mode/v1', 'https://otro.example/compatible-mode/v1', 'https://usuario:clave@dashscope-intl.aliyuncs.com/compatible-mode/v1', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1?destino=otro']) {
    assert.throws(() => obtenerConfiguracionAlibaba({ ...entorno, ALIBABA_BASE_URL: url }), ErrorAlibaba);
  }
});

test('una clave válida no basta para permitir una inferencia de presupuesto gratuito', async () => {
  let llamadas = 0;
  await assert.rejects(() => solicitarAlibaba('/chat/completions', { entorno, solicitar: async () => { llamadas++; return Response.json({}); } }, solicitud), { codigo: 'ALIBABA_CUOTA_NO_VERIFICADA' });
  assert.equal(llamadas, 0);
  assert.throws(() => exigirCuotaGratuitaAlibaba('otro-modelo', gratuito), ErrorAlibaba);
  assert.throws(() => exigirCuotaGratuitaAlibaba(entorno.IA_MODELO_CHAT, { ...gratuito, ALIBABA_BASE_URL: 'https://dashscope-us.aliyuncs.com/compatible-mode/v1' }), ErrorAlibaba);
});

test('consultar catálogo no activa inferencia ni requiere habilitar gasto', async () => {
  let metodo = '';
  const resultado = await solicitarAlibaba('/models', { entorno, solicitar: async (_url, opciones) => {
    metodo = String(opciones?.method);
    return Response.json({ data: [{ id: 'qwen3.8-flash' }] });
  } });
  assert.equal(metodo, 'GET');
  assert.equal(resultado.data[0].id, 'qwen3.8-flash');
});

test('cuota agotada y errores externos no filtran mensajes privados del proveedor', async () => {
  await assert.rejects(() => solicitarAlibaba('/chat/completions', {
    entorno: gratuito, solicitar: async () => Response.json({ error: { code: 'AllocationQuota.FreeTierOnly', message: 'SECRETO_EXTERNO' } }, { status: 403 }),
  }, solicitud), (error: unknown) => error instanceof ErrorAlibaba && error.codigo === 'ALIBABA_CUOTA_AGOTADA' && !error.message.includes('SECRETO_EXTERNO'));
});

test('respeta Retry-After y no hace reintentos automáticos que multipliquen consumo', async () => {
  let llamadas = 0;
  await assert.rejects(() => solicitarAlibaba('/chat/completions', {
    entorno: gratuito, solicitar: async () => { llamadas++; return Response.json({ error: { message: 'privado' } }, { status: 429, headers: { 'Retry-After': '11' } }); },
  }, solicitud), { codigo: 'ALIBABA_LIMITE', reintentarEnSegundos: 11 });
  assert.equal(llamadas, 1);
});

test('rechaza contenido multimedia no validado y cuerpos sin límite de salida antes de invocar', async () => {
  let llamadas = 0;
  await assert.rejects(() => solicitarAlibaba('/chat/completions', {
    entorno: gratuito, solicitar: async () => { llamadas++; return Response.json({}); },
  }, { ...solicitud, messages: [{ role: 'user', content: [{ type: 'video_url', video_url: { url: 'https://example.com/video.mp4' } }] }] }), ErrorAlibaba);
  assert.equal(llamadas, 0);
});

test('respuesta JSON válida se entrega al validador documental, sin aceptar respuesta truncada', async () => {
  const mensajes = [{ role: 'user' as const, content: 'Prueba' }];
  assert.deepEqual(await completarJSONAlibaba(mensajes, { entorno: gratuito, solicitar: async () => Response.json({ choices: [{ message: { content: '{"texto":"respuesta","referencia_ids":[]}' }, finish_reason: 'stop' }] }) }), { texto: 'respuesta', referencia_ids: [] });
  await assert.rejects(() => completarJSONAlibaba(mensajes, { entorno: gratuito, solicitar: async () => Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'length' }] }) }), { codigo: 'ALIBABA_RESPUESTA_INVALIDA' });
});

test('Omni usa JSON sin razonamiento, sin streaming y sin reenviar herramientas o búsquedas pagas', async () => {
  let cuerpo: any;
  await solicitarAlibaba('/chat/completions', { entorno: omni, solicitar: async (_url, opciones) => {
    cuerpo = JSON.parse(String(opciones?.body));
    assert.equal(opciones?.redirect, 'error');
    return Response.json({ choices: [{ message: { content: '{}' } }] });
  } }, { model: MODELO_OMNI_ALIBABA, messages: solicitud.messages, enable_search: true, tools: [{ type: 'web_search' }] });
  assert.equal(cuerpo.reasoning_effort, 'none');
  assert.equal(cuerpo.stream, false);
  assert.deepEqual(cuerpo.response_format, { type: 'json_object' });
  assert.deepEqual(cuerpo.modalities, ['text']);
  assert.equal('enable_search' in cuerpo || 'tools' in cuerpo || 'enable_thinking' in cuerpo, false);
});

test('Omni admite un único MP4 inline y realiza sólo una inferencia, sin convertir flash en gratuito', async () => {
  const url = videoInline();
  let llamadas = 0;
  await solicitarAlibaba('/chat/completions', { entorno: omni, solicitar: async (_url, opciones) => {
    llamadas++;
    assert.equal(JSON.parse(String(opciones?.body)).messages[0].content[1].video_url.url, url);
    return Response.json({ choices: [{ message: { content: '{}' } }] });
  } }, { model: MODELO_OMNI_ALIBABA, messages: [{ role: 'user', content: [{ type: 'text', text: 'Respondé JSON.' }, { type: 'video_url', video_url: { url } }] }] });
  assert.equal(llamadas, 1);
  assert.throws(() => exigirCuotaGratuitaAlibaba('qwen3.8-flash', omni), { codigo: 'ALIBABA_CUOTA_NO_VERIFICADA' });
});

test('rechaza URLs, Base64 corrupto y contenido que no es MP4 sin propagar datos privados', () => {
  for (const valor of ['https://almacenamiento.example/video.mp4?X-Amz-Signature=privado', 'http://127.0.0.1/video.mp4',
    'data:;base64,', 'data:;base64,AAAA=', 'data:;base64,AAA*', 'data:;base64,AA A',
    `data:;base64,${Buffer.from('contenido privado que no es MP4').toString('base64')}`]) {
    assert.throws(() => validarVideoInlineAlibaba(valor), (error: ErrorAlibaba) =>
      error.codigo === 'ALIBABA_VIDEO_INVALIDO' && !/X-Amz-|data:|contenido privado/.test(error.message));
  }
});

test('límite inline estricto se aplica antes de decodificar o enviar el video', () => {
  assert.throws(() => validarVideoInlineAlibaba('A'.repeat(LIMITE_VIDEO_INLINE_ALIBABA)), { codigo: 'VIDEO_TAMANO_OMNI', estado: 422 });
  assert.throws(() => crearVideoInlineAlibaba(Buffer.alloc(7_500_000)), { codigo: 'VIDEO_TAMANO_OMNI', estado: 422 });
});

test('contenido multimodal no evita la guardia y no admite varios videos ni roles de sistema', async () => {
  const parte = { type: 'video_url', video_url: { url: videoInline() } };
  let llamadas = 0;
  const solicitar: typeof fetch = async () => { llamadas++; return Response.json({}); };
  await assert.rejects(() => solicitarAlibaba('/chat/completions', { entorno: { ...omni, ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO: 'false' }, solicitar }, {
    model: MODELO_OMNI_ALIBABA, messages: [{ role: 'user', content: [parte] }],
  }), { codigo: 'ALIBABA_CUOTA_NO_VERIFICADA' });
  for (const mensaje of [{ role: 'user', content: [parte, parte] }, { role: 'system', content: [parte] }]) {
    await assert.rejects(() => solicitarAlibaba('/chat/completions', { entorno: omni, solicitar }, { model: MODELO_OMNI_ALIBABA, messages: [mensaje] }), ErrorAlibaba);
  }
  assert.equal(llamadas, 0);
});

test('la vigencia configurada se valida y una cuota vencida se detiene antes del transporte', async () => {
  exigirCuotaGratuitaAlibaba(MODELO_OMNI_ALIBABA, { ...omni, ALIBABA_CUOTA_VENCE_EN: '2099-12-16T00:00:00Z' });
  for (const fecha of ['', 'mañana', '2099-02-30T00:00:00Z']) {
    assert.throws(() => exigirCuotaGratuitaAlibaba(MODELO_OMNI_ALIBABA, { ...omni, ALIBABA_CUOTA_VENCE_EN: fecha }), { codigo: 'ALIBABA_CUOTA_VIGENCIA_INVALIDA' });
  }
  let llamadas = 0;
  await assert.rejects(() => solicitarAlibaba('/chat/completions', {
    entorno: { ...omni, ALIBABA_CUOTA_VENCE_EN: '2020-01-01T00:00:00Z' },
    solicitar: async () => { llamadas++; return Response.json({}); },
  }, { model: MODELO_OMNI_ALIBABA, messages: solicitud.messages }), { codigo: 'ALIBABA_CUOTA_VENCIDA' });
  assert.equal(llamadas, 0);
});
