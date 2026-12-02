import test from 'node:test';
import assert from 'node:assert/strict';
import { apiClient, buildApiUrl, isDemoSessionActive, setDemoSessionActive } from './apiClient';

test('buildApiUrl defaults to same-origin relative /api/* paths when VITE_API_BASE_URL is empty', () => {
  assert.equal(buildApiUrl('/api/auth/me'), '/api/auth/me');
  assert.equal(buildApiUrl('api/recursos'), '/api/recursos');
});

test('apiClient handles unconnected domain (HTML SPA fallback) without falling back to demo data', async () => {
  const originalFetch = globalThis.fetch;
  setDemoSessionActive(false);

  globalThis.fetch = async () =>
    new Response('<!doctype html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });

  try {
    const me = await apiClient.getMe();
    assert.equal(me, null);
    assert.equal(isDemoSessionActive(), false);

    await assert.rejects(
      () => apiClient.login('user@example.com', 'secret123'),
      /todavía no está conectado|todavía no está conectada/i
    );
    assert.equal(isDemoSessionActive(), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('explicit Demo Mode works without VITE_API_BASE_URL and isolates session', async () => {
  setDemoSessionActive(false);
  const demoUser = await apiClient.loginDemo();
  assert.equal(demoUser.es_demo, true);
  assert.equal(isDemoSessionActive(), true);

  const list = await apiClient.listRecursos();
  assert.ok(list.recursos.length > 0);

  await apiClient.logout();
  assert.equal(isDemoSessionActive(), false);
});
