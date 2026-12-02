import test from 'node:test';
import assert from 'node:assert/strict';
import { ErrorAlibaba, obtenerConfiguracionAlibaba, exigirCuotaGratuitaAlibaba, solicitarAlibaba, completarJSONAlibaba } from './alibaba';

const entorno = {
  ALIBABA_API_KEY: 'credencial-simulada',
  ALIBABA_BASE_URL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  IA_MODELO_CHAT: 'qwen3.8-flash',
};
const gratuito = { ...entorno, ALIBABA_SOLO_CUOTA_GRATUITA_CONFIRMADO: 'true', ALIBABA_MODELOS_CUOTA_GRATUITA: 'qwen3.8-flash' };
const solicitud = { model: entorno.IA_MODELO_CHAT, messages: [{ role: 'user', content: 'Prueba' }] };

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
