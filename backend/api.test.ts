import test from 'node:test';
import assert from 'node:assert/strict';
import aplicacion from './api';

test('el navegador local recibe CORS con credenciales incluso cuando la API rechaza sesión ausente', async () => {
  const origen = 'http://127.0.0.1:3000';
  const respuesta = await aplicacion.request('/api/recursos', { headers: { Origin: origen } });
  assert.equal(respuesta.status, 401);
  assert.equal(respuesta.headers.get('access-control-allow-origin'), origen);
  assert.equal(respuesta.headers.get('access-control-allow-credentials'), 'true');
});

test('un sitio ajeno no recibe permiso CORS para leer la API privada', async () => {
  const respuesta = await aplicacion.request('/api/recursos', { headers: { Origin: 'https://otro.example' } });
  assert.equal(respuesta.status, 401);
  assert.equal(respuesta.headers.get('access-control-allow-origin'), null);
});

test('un POST público no puede ejecutar el procesador sin entrega de Neon', async () => {
  const respuesta = await aplicacion.request('/interno/procesar', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:1})});
  assert.equal(respuesta.status,401);
});

test('la versión gratuita rechaza pagos sin sesión, base ni proveedor de cobros', async () => {
  const originales = { base: process.env.DATABASE_URL, stripe: process.env.STRIPE_SECRET_KEY };
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    for (const ruta of ['/api/stripe/webhook', '/api/suscripcion/checkout', '/api/suscripcion/portal', '/api/suscripcion/sincronizar', '/api/suscripcion/limites']) {
      const respuesta = await aplicacion.request(ruta, { method: ruta.endsWith('/limites') ? 'GET' : 'POST' });
      assert.equal(respuesta.status, 503, ruta);
      assert.equal((await respuesta.json()).code, 'PAGOS_NO_HABILITADOS', ruta);
    }
  } finally {
    if (originales.base === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = originales.base;
    if (originales.stripe === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = originales.stripe;
  }
});
