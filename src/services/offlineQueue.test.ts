import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueueOfflineShare,
  flushOfflineSharesForAccount,
  listOfflineSharesForAccount,
  reassignOfflineShareAccount,
} from './offlineQueue';
import type { Ingesta } from '../shared/types';

function createMemoryStorage(maxEntries?: number): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (maxEntries !== undefined) {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed) && parsed.length > maxEntries) {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
      }
      map.set(key, value);
    },
  };
}

test('offlineQueue strictly isolates queued shares per accountId', async () => {
  const storage = createMemoryStorage();

  const aRes = enqueueOfflineShare(
    { accountId: 'user-A', url: 'https://www.instagram.com/reel/CuentaA1/' },
    storage
  );
  const anonRes = enqueueOfflineShare(
    { accountId: 'unassigned', url: 'https://www.instagram.com/reel/SinCuenta1/' },
    storage
  );

  assert.equal(aRes.ok, true);
  assert.equal(anonRes.ok, true);

  const submittedUrls: string[] = [];
  const mockSubmit = async (payload: { url: string }): Promise<Ingesta> => {
    submittedUrls.push(payload.url);
    return {
      id: 'ing-1',
      user_id: 'user-B',
      workspace_id: 'ws-B',
      idempotency_key: 'k',
      url_original: payload.url,
      url_normalizada: payload.url,
      plataforma: 'instagram',
      external_id: null,
      origen: 'share_target_offline',
      estado: 'recibido',
      progreso: 10,
      recurso_id: null,
      error_publico: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  };

  // Account B logs in: must NOT receive Account A or unassigned shares automatically
  const flushedForB = await flushOfflineSharesForAccount('user-B', mockSubmit, storage);
  assert.equal(flushedForB.length, 0);
  assert.equal(submittedUrls.length, 0);
  assert.equal(listOfflineSharesForAccount('user-A', storage).length, 1);
  assert.equal(listOfflineSharesForAccount('unassigned', storage).length, 1);

  // Explicit adoption by Account B works cleanly
  if (anonRes.ok) {
    reassignOfflineShareAccount(anonRes.item.id, 'user-B', storage);
  }
  const flushedAfterAdopt = await flushOfflineSharesForAccount('user-B', mockSubmit, storage);
  assert.equal(flushedAfterAdopt.length, 1);
  assert.equal(submittedUrls[0], 'https://www.instagram.com/reel/SinCuenta1/');
  assert.equal(listOfflineSharesForAccount('user-A', storage).length, 1);
});

test('offlineQueue returns STORAGE_FULL instead of silently dropping older items', () => {
  const storage = createMemoryStorage(1);
  const first = enqueueOfflineShare(
    { accountId: 'user-A', url: 'https://www.instagram.com/reel/Primero1/' },
    storage
  );
  const second = enqueueOfflineShare(
    { accountId: 'user-A', url: 'https://www.instagram.com/reel/Segundo2/' },
    storage
  );

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  if (!second.ok) {
    assert.equal(second.error, 'STORAGE_FULL');
  }
  assert.equal(listOfflineSharesForAccount('user-A', storage).length, 1);
});
