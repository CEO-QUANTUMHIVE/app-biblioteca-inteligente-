import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPendingReceivePath,
  clearPendingShare,
  getPendingShare,
  savePendingShare,
} from './pendingShare';

function createMemoryStorage(): Storage {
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
      map.set(key, value);
    },
  };
}

test('pendingShare preserves shared link across login and onboarding until cleared', () => {
  const session = createMemoryStorage();
  savePendingShare(
    {
      url: 'https://www.instagram.com/reel/DemoPizza24h/',
      title: 'Masa napolitana',
      text: 'Mirá esta receta https://www.instagram.com/reel/DemoPizza24h/?igsh=abc',
    },
    session
  );

  const restored = getPendingShare(session);
  assert.ok(restored);
  assert.equal(restored.url, 'https://www.instagram.com/reel/DemoPizza24h/');
  assert.equal(restored.title, 'Masa napolitana');

  const path = buildPendingReceivePath(restored);
  assert.match(path, /^\/recibir\?/);
  assert.match(path, /pendingUrl=https%3A%2F%2Fwww\.instagram\.com%2Freel%2FDemoPizza24h%2F/);

  clearPendingShare(session);
  assert.equal(getPendingShare(session), null);
});
