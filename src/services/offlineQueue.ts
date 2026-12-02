import { apiClient } from './apiClient';
import type { Ingesta } from '../shared/types';

export interface PendingOfflineShare {
  id: string;
  url: string;
  title?: string;
  text?: string;
  queuedAt: string;
}

const STORAGE_KEY = 'bi_pending_offline_shares_v1';

export function listPendingOfflineShares(): PendingOfflineShare[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineShare(item: Omit<PendingOfflineShare, 'id' | 'queuedAt'>): PendingOfflineShare {
  const entry: PendingOfflineShare = {
    ...item,
    id: `offline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: new Date().toISOString(),
  };
  const current = listPendingOfflineShares();
  const next = [entry, ...current].slice(0, 20);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
  return entry;
}

export function removeOfflineShare(id: string): void {
  const next = listPendingOfflineShares().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export async function flushOfflineShares(): Promise<Ingesta[]> {
  const pending = listPendingOfflineShares();
  if (pending.length === 0) return [];
  const created: Ingesta[] = [];

  for (const item of pending) {
    try {
      const ingesta = await apiClient.createIngesta({
        url: item.url,
        title: item.title,
        text: item.text,
        origen: 'share_target_offline',
        idempotency_key: item.id,
      });
      removeOfflineShare(item.id);
      created.push(ingesta);
    } catch {
      // keep in queue if network still failing
    }
  }
  return created;
}
