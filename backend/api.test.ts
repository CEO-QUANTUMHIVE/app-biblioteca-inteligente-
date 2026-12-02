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
