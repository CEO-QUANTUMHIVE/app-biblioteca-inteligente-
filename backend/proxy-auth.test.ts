import test from 'node:test';
import assert from 'node:assert/strict';
import { reenviarAuth } from './proxy-auth';

const origen = 'https://biblioteca.quantumhive.com.ar';
const entorno = { NEON_AUTH_BASE_URL: 'https://auth.example/neondb/auth', URL_APLICACION: origen, ORIGENES_PERMITIDOS: origen };
const solicitud = (ruta: string, metodo = 'GET', encabezados: Record<string, string> = {}) => new Request(`${origen}/api/neon-auth/${ruta}`, {
  method: metodo, headers: { Origin: origen, ...encabezados }, ...(metodo === 'POST' ? { body: '{}' } : {}),
});

test('preserva cookies separadas, atributos seguros y prefijos con dominio propio y Path raíz', async () => {
  const cabeceras = new Headers({ 'Content-Type': 'application/json' });
  cabeceras.append('Set-Cookie', '__Secure-neon-auth.session_token=uno; Domain=auth.example; Path=/neondb/auth; HttpOnly; Secure; SameSite=None');
  cabeceras.append('Set-Cookie', '__Host-neon-auth.session_data=dos; Path=/; Secure; HttpOnly; SameSite=Lax; Expires=Wed, 09 Jun 2027 10:18:14 GMT');
  const respuesta = await reenviarAuth(solicitud('sign-in/email', 'POST'), { entorno, solicitar: async () => Response.json({ ok: true }, { headers: cabeceras }) });
  const cookies = respuesta.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(cookies.every((cookie) => !/Domain=/i.test(cookie) && /Path=\/(?:;|$)/.test(cookie) && /HttpOnly/.test(cookie) && /Secure/.test(cookie)));
  assert.match(cookies[0], /SameSite=None/);
  assert.match(cookies[1], /Expires=Wed, 09 Jun 2027/);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
});

test('sólo envía cookies Neon y cabeceras explícitas al destino fijo', async () => {
  let destino = ''; let cabeceras = new Headers();
  await reenviarAuth(solicitud('token?url=https://ajeno.example', 'GET', { Cookie: 'privada=valor; __Secure-neon-auth.session_token=sesion', 'X-Ajeno': 'privado' }), {
    entorno, solicitar: async (url, opciones) => { destino = String(url); cabeceras = new Headers(opciones?.headers); return Response.json({ token: 'simulado' }); },
  });
  assert.equal(destino, 'https://auth.example/neondb/auth/token');
  assert.equal(cabeceras.get('cookie'), '__Secure-neon-auth.session_token=sesion');
  assert.equal(cabeceras.get('origin'), origen);
  assert.equal(cabeceras.get('x-neon-auth-middleware'), 'true');
  assert.equal(cabeceras.has('x-ajeno'), false);
});

test('rechaza operaciones y métodos ajenos antes de tocar el upstream', async () => {
  let llamadas = 0; const solicitar: typeof fetch = async () => { llamadas++; return Response.json({}); };
  assert.equal((await reenviarAuth(solicitud('admin/users'), { entorno, solicitar })).status, 404);
  assert.equal((await reenviarAuth(solicitud('token', 'POST'), { entorno, solicitar })).status, 405);
  assert.equal(llamadas, 0);
});

test('una mutación sin Origin o desde un sitio ajeno no se reenvía', async () => {
  let llamadas = 0; const solicitar: typeof fetch = async () => { llamadas++; return Response.json({}); };
  assert.equal((await reenviarAuth(solicitud('sign-out', 'POST', { Origin: 'https://ajeno.example' }), { entorno, solicitar })).status, 403);
  assert.equal((await reenviarAuth(new Request(`${origen}/api/neon-auth/sign-out`, { method: 'POST', body: '{}' }), { entorno, solicitar })).status, 403);
  assert.equal(llamadas, 0);
});

test('GET sin Origin usa el origen público configurado cuando la URL interna es de Neon', async () => {
  let cabeceras = new Headers();
  const interna = new Request('https://funcion.example/api/neon-auth/get-session');
  const respuesta = await reenviarAuth(interna, { entorno, solicitar: async (_url, opciones) => { cabeceras = new Headers(opciones?.headers); return Response.json(null); } });
  assert.equal(respuesta.status, 200);
  assert.equal(cabeceras.get('origin'), origen);
});

test('fallos de transporte o cuerpos de error privados no revelan secretos', async () => {
  const sinRed = await reenviarAuth(solicitud('token'), { entorno, solicitar: async () => { throw new Error('Bearer secreto-interno'); } });
  assert.equal(sinRed.status, 502); assert.ok(!(await sinRed.text()).includes('secreto-interno'));
  const denegada = await reenviarAuth(solicitud('token'), { entorno, solicitar: async () => Response.json({ code: 'UNAUTHORIZED', message: 'Bearer secreto-interno' }, { status: 401 }) });
  assert.equal(denegada.status, 401); assert.ok(!(await denegada.text()).includes('secreto-interno'));
});

test('una solicitud mayor a 64KB se rechaza antes de enviar credenciales', async () => {
  let llamadas = 0;
  const grande = new Request(`${origen}/api/neon-auth/sign-in/email`, { method: 'POST', headers: { Origin: origen }, body: 'a'.repeat(65 * 1024) });
  const respuesta = await reenviarAuth(grande, { entorno, solicitar: async () => { llamadas++; return Response.json({}); } });
  assert.equal(respuesta.status, 413); assert.equal(llamadas, 0);
});

test('rechaza una redirección a otro sitio y traduce una redirección del auth original', async () => {
  const ajena = await reenviarAuth(solicitud('verify-email?token=prueba'), { entorno, solicitar: async () => new Response(null, { status: 302, headers: { Location: 'https://ajeno.example/obtener' } }) });
  assert.equal(ajena.status, 502);
  const propia = await reenviarAuth(solicitud('verify-email?token=prueba'), { entorno, solicitar: async () => new Response(null, { status: 302, headers: { Location: 'https://auth.example/neondb/auth/get-session' } }) });
  assert.equal(propia.headers.get('location'), `${origen}/api/neon-auth/get-session`);
});
