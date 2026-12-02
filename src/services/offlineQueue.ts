import type { Ingesta } from '../shared/types';

export interface PendingOfflineShare {
  id: string;
  accountId: string; // user_id or 'unassigned' if shared while logged out & offline
  url: string;
  title?: string;
  text?: string;
  queuedAt: string;
}

export interface OfflineQueueWriteResult {
  ok: true;
  item: PendingOfflineShare;
}

export interface OfflineQueueWriteError {
  ok: false;
  error: 'STORAGE_FULL';
  message: string;
}

const STORAGE_KEY = 'bi_pending_offline_shares_v2';

function getStorage(custom?: Pick<Storage, 'getItem' | 'setItem'>): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (custom) return custom;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

export function listAllOfflineShares(
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>
): PendingOfflineShare[] {
  const storage = getStorage(customStorage);
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function listOfflineSharesForAccount(
  accountId: string,
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>
): PendingOfflineShare[] {
  return listAllOfflineShares(customStorage).filter((item) => item.accountId === accountId);
}

export function enqueueOfflineShare(
  item: Omit<PendingOfflineShare, 'id' | 'queuedAt'>,
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>
): OfflineQueueWriteResult | OfflineQueueWriteError {
  const storage = getStorage(customStorage);
  const entry: PendingOfflineShare = {
    ...item,
    accountId: item.accountId || 'unassigned',
    id: `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
  };

  const current = listAllOfflineShares(customStorage);
  const next = [entry, ...current];

  if (!storage) {
    return { ok: true, item: entry };
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
    return { ok: true, item: entry };
  } catch {
    return {
      ok: false,
      error: 'STORAGE_FULL',
      message:
        'El almacenamiento local del dispositivo está lleno. Liberá espacio o conectate a internet para enviar este enlace.',
    };
  }
}

export function removeOfflineShare(
  id: string,
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>
): void {
  const storage = getStorage(customStorage);
  if (!storage) return;
  const next = listAllOfflineShares(customStorage).filter((item) => item.id !== id);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Do not drop entries silently on write failure
  }
}

export function reassignOfflineShareAccount(
  id: string,
  targetAccountId: string,
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>
): void {
  const storage = getStorage(customStorage);
  if (!storage) return;
  const next = listAllOfflineShares(customStorage).map((item) =>
    item.id === id ? { ...item, accountId: targetAccountId } : item
  );
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export async function flushOfflineSharesForAccount(
  accountId: string,
  submitFn: (payload: {
    url: string;
    title?: string;
    text?: string;
    origen: string;
    idempotency_key: string;
  }) => Promise<Ingesta>,
  customStorage?: Pick<Storage, 'getItem' | 'setItem'>
): Promise<Ingesta[]> {
  if (!accountId || accountId === 'unassigned') return [];
  const pending = listOfflineSharesForAccount(accountId, customStorage);
  if (pending.length === 0) return [];

  const created: Ingesta[] = [];
  for (const item of pending) {
    try {
      const ingesta = await submitFn({
        url: item.url,
        title: item.title,
        text: item.text,
        origen: 'share_target_offline',
        idempotency_key: item.id,
      });
      removeOfflineShare(item.id, customStorage);
      created.push(ingesta);
    } catch {
      // Keep item in queue until backend accepts it
    }
  }
  return created;
}
