import type {
  Ingesta,
  Recurso,
  RecursoDetailResponse,
  SearchResult,
  UserProfile,
} from '../shared/types';

// Session token held strictly in memory (cookie handles OS POST /share-target navigations)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  headers.set('X-Requested-With', 'BibliotecaInteligente');

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : `Error de red (${res.status})`;
    const error = new Error(message) as Error & { status?: number; code?: string };
    error.status = res.status;
    error.code = (data as { code?: string }).code;
    throw error;
  }

  return data as T;
}

export const apiClient = {
  async register(email: string, password: string, nombre: string): Promise<UserProfile> {
    const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, nombre }),
    });
    setAuthToken(data.token);
    return data.user;
  },

  async login(email: string, password: string): Promise<UserProfile> {
    const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(data.token);
    return data.user;
  },

  async loginDemo(): Promise<UserProfile> {
    const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/demo', {
      method: 'POST',
    });
    setAuthToken(data.token);
    return data.user;
  },

  async logout(): Promise<void> {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setAuthToken(null);
  },

  async getMe(): Promise<UserProfile | null> {
    try {
      const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
      return data.user ?? null;
    } catch {
      return null;
    }
  },

  async completeOnboarding(): Promise<void> {
    await apiFetch('/api/auth/onboarding', { method: 'POST' });
  },

  async resetDemo(): Promise<void> {
    await apiFetch('/api/auth/demo-reset', { method: 'POST' });
  },

  async deleteAccount(): Promise<void> {
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    setAuthToken(null);
  },

  async createIngesta(payload: {
    url: string;
    title?: string;
    text?: string;
    origen?: string;
    idempotency_key?: string;
  }): Promise<Ingesta> {
    return apiFetch<Ingesta>('/api/ingestas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getIngesta(id: string): Promise<Ingesta> {
    return apiFetch<Ingesta>(`/api/ingestas/${encodeURIComponent(id)}`);
  },

  async retryIngesta(id: string, contexto?: string): Promise<Ingesta> {
    return apiFetch<Ingesta>(`/api/ingestas/${encodeURIComponent(id)}/reintentar`, {
      method: 'POST',
      body: JSON.stringify({ contexto }),
    });
  },

  subscribeIngestaEvents(
    id: string,
    onUpdate: (ingesta: Ingesta) => void,
    onError?: () => void
  ): () => void {
    let closed = false;
    let eventSource: EventSource | null = null;
    let pollTimer: number | null = null;

    const startPolling = () => {
      if (closed || pollTimer !== null) return;
      pollTimer = window.setInterval(async () => {
        try {
          const data = await apiClient.getIngesta(id);
          if (closed) return;
          onUpdate(data);
          if (['guardado', 'fallido', 'duplicado'].includes(data.estado)) {
            cleanup();
          }
        } catch {
          onError?.();
        }
      }, 1000);
    };

    try {
      const url = `/api/ingestas/${encodeURIComponent(id)}/events`;
      eventSource = new EventSource(url, { withCredentials: true });
      eventSource.onmessage = (ev) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(ev.data) as Ingesta;
          onUpdate(parsed);
          if (['guardado', 'fallido', 'duplicado'].includes(parsed.estado)) {
            cleanup();
          }
        } catch {
          // ignore malformed heartbeat
        }
      };
      eventSource.onerror = () => {
        eventSource?.close();
        eventSource = null;
        startPolling();
      };
    } catch {
      startPolling();
    }

    const cleanup = () => {
      closed = true;
      eventSource?.close();
      eventSource = null;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    return cleanup;
  },

  async listRecursos(params?: {
    filtro?: 'todos' | 'recientes' | 'temas' | 'favoritos';
    tema?: string;
    archivados?: boolean;
  }): Promise<{
    recursos: Recurso[];
    temas: Array<{ nombre: string; cantidad: number }>;
    total: number;
  }> {
    const qs = new URLSearchParams();
    if (params?.filtro) qs.set('filtro', params.filtro);
    if (params?.tema) qs.set('tema', params.tema);
    if (params?.archivados) qs.set('archivados', '1');
    const query = qs.toString();
    return apiFetch(`/api/recursos${query ? `?${query}` : ''}`);
  },

  async getRecurso(id: string): Promise<RecursoDetailResponse> {
    return apiFetch<RecursoDetailResponse>(`/api/recursos/${encodeURIComponent(id)}`);
  },

  async updateRecurso(
    id: string,
    patch: {
      titulo?: string;
      tema?: string;
      subtema?: string;
      etiquetas?: string[];
      es_favorito?: boolean;
      archivado?: boolean;
    }
  ): Promise<Recurso> {
    const data = await apiFetch<{ recurso: Recurso }>(`/api/recursos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return data.recurso;
  },

  async retryRecurso(id: string, contexto?: string): Promise<{ ingesta_id: string }> {
    return apiFetch<{ ingesta_id: string }>(`/api/recursos/${encodeURIComponent(id)}/reintentar`, {
      method: 'POST',
      body: JSON.stringify({ contexto }),
    });
  },

  async searchRecursos(q: string): Promise<{ query: string; results: SearchResult[] }> {
    return apiFetch(`/api/buscar?q=${encodeURIComponent(q)}`);
  },

  async trackEvent(eventName: string, metadata: Record<string, unknown> = {}): Promise<void> {
    await apiFetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({ event_name: eventName, metadata }),
    }).catch(() => {});
  },
};
