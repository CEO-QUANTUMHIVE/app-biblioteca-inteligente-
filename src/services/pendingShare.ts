export interface PendingSharePayload {
  url?: string;
  rawUrl?: string;
  title?: string;
  text?: string;
  savedAt: string;
}

const PENDING_SHARE_KEY = 'bi_pending_share_v1';

export function savePendingShare(
  payload: Omit<PendingSharePayload, 'savedAt'>,
  storage: Pick<Storage, 'setItem'> | undefined = typeof window !== 'undefined' ? window.sessionStorage : undefined
): void {
  if (!storage) return;
  if (!payload.url && !payload.rawUrl && !payload.text) return;
  try {
    storage.setItem(
      PENDING_SHARE_KEY,
      JSON.stringify({
        ...payload,
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage unavailability
  }
}

export function getPendingShare(
  storage: Pick<Storage, 'getItem'> | undefined = typeof window !== 'undefined' ? window.sessionStorage : undefined
): PendingSharePayload | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_SHARE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSharePayload>;
    if (!parsed || (!parsed.url && !parsed.rawUrl && !parsed.text)) return null;
    return {
      url: parsed.url,
      rawUrl: parsed.rawUrl,
      title: parsed.title,
      text: parsed.text,
      savedAt: parsed.savedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearPendingShare(
  storage: Pick<Storage, 'removeItem'> | undefined = typeof window !== 'undefined' ? window.sessionStorage : undefined
): void {
  if (!storage) return;
  try {
    storage.removeItem(PENDING_SHARE_KEY);
  } catch {
    // Ignore
  }
}

export function buildPendingReceivePath(payload: PendingSharePayload): string {
  const qs = new URLSearchParams();
  if (payload.url) qs.set('pendingUrl', payload.url);
  if (payload.rawUrl) qs.set('rawUrl', payload.rawUrl);
  if (payload.title) qs.set('title', payload.title);
  if (payload.text) qs.set('text', payload.text);
  return `/recibir?${qs.toString()}`;
}
