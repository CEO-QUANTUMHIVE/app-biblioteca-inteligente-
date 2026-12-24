import type {
  AccionPropuesta,
  Categoria,
  Coleccion,
  ConversacionAsistente,
  Ingesta,
  MensajeAsistente,
  PreferenciaAsistente,
  Recurso,
  RecursoDetailResponse,
  SearchResult,
  UserProfile,
} from '../shared/types';
import type { MapaBiblioteca } from '../shared/mapa';
import { demoStore } from './demoStore';
import { autenticacionNeonConfigurada, crearErrorAutenticacion, obtenerAutenticacionNeon, obtenerTokenNeon } from './neonAuth';
import { cerrarTiempoReal, suscribirIngestas, type ConsultaIngestas } from './tiempoReal';

const rawApiBase =
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL) ||
  '';
const API_BASE_URL = rawApiBase.replace(/\/+$/, '');

// Session token held strictly in memory (cookie handles OS POST /share-target navigations)
let inMemoryToken: string | null = null;
let activeDemoMode = false;

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function buildApiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function setAuthToken(token: string | null): void {
  if (!token) cerrarTiempoReal();
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setDemoSessionActive(enabled: boolean): void {
  activeDemoMode = enabled;
}

export function isDemoSessionActive(): boolean {
  return activeDemoMode;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (autenticacionNeonConfigurada) inMemoryToken = await obtenerTokenNeon();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  headers.set('X-Requested-With', 'BibliotecaInteligente');

  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`Error de comunicación con el servidor (${res.status}).`);
    }
    throw new Error(
      'La API en /api todavía no está conectada en este dominio. Podés explorar la aplicación usando el modo demostración.'
    );
  }

  const data = await res.json().catch(() => {
    throw new Error('La respuesta del servidor no tiene formato JSON válido.');
  });

  if (!res.ok) {
    const message =
      typeof (data as { error?: string }).error === 'string'
        ? (data as { error: string }).error
        : `Error de comunicación con el servidor (${res.status})`;
    const error = new Error(message) as Error & { status?: number; code?: string };
    error.status = res.status;
    error.code = (data as { code?: string }).code;
    throw error;
  }

  return data as T;
}

export const apiClient = {
  async register(email: string, password: string, nombre: string): Promise<UserProfile> {
    activeDemoMode = false;
    if (autenticacionNeonConfigurada) {
      const resultado = await obtenerAutenticacionNeon().signUp.email({ email, password, name: nombre });
      if (resultado.error) throw crearErrorAutenticacion(resultado.error);
      try {
        const sesion = await apiFetch<{ user: UserProfile }>('/api/auth/me');
        return sesion.user;
      } catch (error) {
        if (error instanceof Error && 'status' in error && error.status === 401) {
          throw Object.assign(new Error('Tu cuenta se creó. Iniciá sesión con el mismo correo y contraseña para continuar.'), { code: 'CUENTA_CREADA_SIN_SESION' });
        }
        throw error;
      }
    }
    const data = await apiFetch<{ user: UserProfile; token?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, nombre }),
    });
    if (data.token) setAuthToken(data.token);
    return data.user;
  },

  async login(email: string, password: string): Promise<UserProfile> {
    activeDemoMode = false;
    if (autenticacionNeonConfigurada) {
      const resultado = await obtenerAutenticacionNeon().signIn.email({ email, password });
      if (resultado.error) throw crearErrorAutenticacion(resultado.error);
      const sesion = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      return sesion.user;
    }
    const data = await apiFetch<{ user: UserProfile; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.token) setAuthToken(data.token);
    return data.user;
  },

  async loginDemo(): Promise<UserProfile> {
    activeDemoMode = true;
    setAuthToken(null);
    return demoStore.getDemoUser();
  },

  async logout(): Promise<void> {
    if (activeDemoMode) {
      activeDemoMode = false;
      setAuthToken(null);
      return;
    }
    if (autenticacionNeonConfigurada) {
      const resultado = await obtenerAutenticacionNeon().signOut();
      if (resultado.error) throw new Error('No se pudo cerrar la sesión. Volvé a intentarlo.');
    } else {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
    setAuthToken(null);
  },

  async getMe(): Promise<UserProfile | null> {
    if (activeDemoMode) {
      return demoStore.getDemoUser();
    }
    try {
      const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
      return data.user ?? null;
    } catch {
      return null;
    }
  },

  async completeOnboarding(): Promise<void> {
    if (activeDemoMode) return;
    await apiFetch('/api/auth/onboarding', { method: 'POST' });
  },

  async resetDemo(): Promise<void> {
    if (!activeDemoMode) {
      throw new Error('El reinicio solo está disponible en modo demostración.');
    }
    demoStore.reset();
  },

  async deleteAccount(confirmacionEmail: string, password: string): Promise<{mensaje?: string}> {
    if (activeDemoMode) {
      activeDemoMode = false;
      demoStore.reset();
      return {mensaje:'Datos de demostración eliminados.'};
    }
    const resultado = await apiFetch<{mensaje?: string}>('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ confirmacionEmail, password }) });
    setAuthToken(null);
    return resultado;
  },

  async createIngesta(payload: {
    url: string;
    title?: string;
    text?: string;
    origen?: string;
    idempotency_key?: string;
  }): Promise<Ingesta> {
    if (activeDemoMode) {
      return demoStore.createIngesta(payload);
    }
    return apiFetch<Ingesta>('/api/ingestas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getIngesta(id: string): Promise<Ingesta> {
    if (activeDemoMode) {
      return demoStore.getIngesta(id);
    }
    return apiFetch<Ingesta>(`/api/ingestas/${encodeURIComponent(id)}`);
  },

  async retryIngesta(id: string, contexto?: string): Promise<Ingesta> {
    if (activeDemoMode) {
      return demoStore.getIngesta(id);
    }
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
    if (activeDemoMode) {
      const ing = demoStore.getIngesta(id);
      onUpdate(ing);
      return () => {};
    }

    if (autenticacionNeonConfigurada) {
      let cerrado = false;
      let consultando = false;
      let intervalo: ReturnType<typeof setInterval> | undefined;
      let detenerTiempoReal: (() => void) | undefined;
      let revision = '';
      const limpiar = () => {
        cerrado = true;
        clearInterval(intervalo);
        detenerTiempoReal?.();
      };
      const consultar = async () => {
        if (cerrado || consultando) return;
        consultando = true;
        try {
          const ingesta = await apiClient.getIngesta(id);
          if (cerrado) return;
          onUpdate(ingesta);
          if (['guardado', 'fallido', 'duplicado'].includes(ingesta.estado)) limpiar();
        } catch { if (!cerrado) onError?.(); }
        finally { consultando = false; }
      };
      detenerTiempoReal = suscribirIngestas(
        () => apiFetch<ConsultaIngestas>('/api/tiempo-real/ingestas', { method: 'POST' }),
        (filas) => {
          const fila = filas.find((entrada) => entrada.id === id);
          const siguiente = fila ? `${fila.estado}:${fila.progreso}:${fila.updated_at}` : '';
          if (siguiente && siguiente !== revision) { revision = siguiente; void consultar(); }
        },
        () => { if (!cerrado && !intervalo) intervalo = setInterval(() => void consultar(), 3000); },
      );
      void consultar();
      return limpiar;
    }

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
      }, 1200);
    };

    try {
      const url = buildApiUrl(`/api/ingestas/${encodeURIComponent(id)}/events`);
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
    filtro?: 'todos' | 'recientes' | 'temas' | 'favoritos' | 'colecciones';
    tema?: string;
    categoriaId?: string;
    coleccionId?: string;
    archivados?: boolean;
  }): Promise<{
    recursos: Recurso[];
    temas: Array<{ nombre: string; cantidad: number }>;
    categorias?: Categoria[];
    colecciones?: Coleccion[];
    total: number;
  }> {
    if (activeDemoMode) {
      return demoStore.listRecursos(params);
    }
    const qs = new URLSearchParams();
    if (params?.filtro) qs.set('filtro', params.filtro);
    if (params?.tema) qs.set('tema', params.tema);
    if (params?.categoriaId) qs.set('categoria_id', params.categoriaId);
    if (params?.coleccionId) qs.set('coleccion_id', params.coleccionId);
    if (params?.archivados) qs.set('archivados', '1');
    const query = qs.toString();
    return apiFetch(`/api/recursos${query ? `?${query}` : ''}`);
  },

  async getMapa(): Promise<MapaBiblioteca> {
    if (activeDemoMode) {
      return demoStore.getMapa();
    }
    return (await apiFetch<{ mapa: MapaBiblioteca }>('/api/mapa')).mapa;
  },

  async getRecurso(id: string): Promise<RecursoDetailResponse> {
    if (activeDemoMode) {
      return demoStore.getRecurso(id);
    }
    return apiFetch<RecursoDetailResponse>(`/api/recursos/${encodeURIComponent(id)}`);
  },

  async updateRecurso(
    id: string,
    patch: {
      titulo?: string;
      tema?: string;
      subtema?: string;
      etiquetas?: string[];
      categorias?: Categoria[];
      colecciones?: Coleccion[];
      categoria_ids?: string[];
      coleccion_ids?: string[];
      es_favorito?: boolean;
      archivado?: boolean;
    }
  ): Promise<Recurso> {
    if (activeDemoMode) {
      return demoStore.updateRecurso(id, patch);
    }
    const data = await apiFetch<{ recurso: Recurso }>(`/api/recursos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return data.recurso;
  },

  async retryRecurso(id: string, contexto?: string): Promise<{ ingesta_id: string }> {
    if (activeDemoMode) {
      const rec = demoStore.getRecurso(id).recurso;
      const ing = demoStore.createIngesta({ url: rec.url_original, text: contexto });
      return { ingesta_id: ing.id };
    }
    return apiFetch<{ ingesta_id: string }>(`/api/recursos/${encodeURIComponent(id)}/reintentar`, {
      method: 'POST',
      body: JSON.stringify({ contexto }),
    });
  },

  async searchRecursos(q: string): Promise<{ query: string; results: SearchResult[] }> {
    if (activeDemoMode) {
      return demoStore.searchRecursos(q);
    }
    return apiFetch(`/api/buscar?q=${encodeURIComponent(q)}`);
  },

  // ---------- ADAPTIVE CATEGORIES & COLLECTIONS (PROPOSED CONTRACTS) ----------

  async listCategorias(): Promise<Categoria[]> {
    if (activeDemoMode) {
      return demoStore.listCategorias();
    }
    const data = await apiFetch<{ categorias?: Categoria[] } | Categoria[]>('/api/categorias');
    return Array.isArray(data) ? data : data.categorias || [];
  },

  async listColecciones(): Promise<Coleccion[]> {
    if (activeDemoMode) {
      return demoStore.listColecciones();
    }
    const data = await apiFetch<{ colecciones?: Coleccion[] } | Coleccion[]>('/api/colecciones');
    return Array.isArray(data) ? data : data.colecciones || [];
  },

  async createColeccion(nombre: string, descripcion?: string): Promise<Coleccion> {
    if (activeDemoMode) {
      return demoStore.createColeccion(nombre, descripcion);
    }
    const data = await apiFetch<{ coleccion?: Coleccion } | Coleccion>('/api/colecciones', {
      method: 'POST',
      body: JSON.stringify({ nombre, descripcion }),
    });
    return 'coleccion' in data && data.coleccion ? data.coleccion : (data as Coleccion);
  },

  async updateColeccion(
    id: string,
    patch: { nombre?: string; descripcion?: string }
  ): Promise<Coleccion> {
    if (activeDemoMode) {
      return demoStore.updateColeccion(id, patch);
    }
    const data = await apiFetch<{ coleccion?: Coleccion } | Coleccion>(
      `/api/colecciones/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    return 'coleccion' in data && data.coleccion ? data.coleccion : (data as Coleccion);
  },

  // ---------- PERSONAL ASSISTANT (PROPOSED CONTRACTS) ----------

  async listConversaciones(): Promise<ConversacionAsistente[]> {
    if (activeDemoMode) {
      return demoStore.listConversaciones();
    }
    const data = await apiFetch<{ conversaciones?: ConversacionAsistente[] } | ConversacionAsistente[]>(
      '/api/conversaciones'
    );
    return Array.isArray(data) ? data : data.conversaciones || [];
  },

  async createConversacion(recursoContextoId?: string | null): Promise<ConversacionAsistente> {
    if (activeDemoMode) {
      return demoStore.createConversacion(recursoContextoId);
    }
    const data = await apiFetch<{ conversacion?: ConversacionAsistente } | ConversacionAsistente>(
      '/api/conversaciones',
      {
        method: 'POST',
        body: JSON.stringify({ recurso_contexto_id: recursoContextoId ?? null }),
      }
    );
    return 'conversacion' in data && data.conversacion
      ? data.conversacion
      : (data as ConversacionAsistente);
  },

  async listMensajes(conversacionId: string): Promise<MensajeAsistente[]> {
    if (activeDemoMode) {
      return demoStore.listMensajes(conversacionId);
    }
    const data = await apiFetch<{ mensajes?: MensajeAsistente[] } | MensajeAsistente[]>(
      `/api/conversaciones/${encodeURIComponent(conversacionId)}/mensajes`
    );
    return Array.isArray(data) ? data : data.mensajes || [];
  },

  async sendMensaje(
    conversacionId: string,
    payload: {
      texto: string;
      recurso_contexto_id: string | null;
      idempotency_key: string;
    },
    onProgressText?: (partialText: string) => void
  ): Promise<MensajeAsistente> {
    if (activeDemoMode) {
      const { assistantMessage } = demoStore.sendMensaje(
        conversacionId,
        payload.texto,
        payload.recurso_contexto_id
      );
      if (onProgressText) {
        const words = assistantMessage.texto.split(' ');
        let acc = '';
        for (let i = 0; i < words.length; i += 4) {
          acc = words.slice(0, i + 4).join(' ');
          onProgressText(acc);
          await new Promise((r) => setTimeout(r, 35));
        }
      }
      return assistantMessage;
    }

    const headers = new Headers({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      'X-Requested-With': 'BibliotecaInteligente',
    });
    if (autenticacionNeonConfigurada) inMemoryToken = await obtenerTokenNeon();
    if (inMemoryToken) {
      headers.set('Authorization', `Bearer ${inMemoryToken}`);
    }

    const res = await fetch(
      buildApiUrl(`/api/conversaciones/${encodeURIComponent(conversacionId)}/mensajes`),
      {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(payload),
      }
    );

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        typeof (errData as { error?: string }).error === 'string'
          ? (errData as { error: string }).error
          : `El asistente no pudo responder (${res.status}).`
      );
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream') && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assembledText = '';
      let finalMessage: MensajeAsistente | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const ev of events) {
          const line = ev
            .split('\n')
            .find((l) => l.startsWith('data:'))
            ?.slice(5)
            .trim();
          if (!line || line === '[DONE]') continue;
          try {
            const chunk = JSON.parse(line) as {
              delta?: string;
              mensaje?: MensajeAsistente;
              mensaje_id?: string;
              texto?: string;
              referencias?: MensajeAsistente['referencias'];
              acciones_propuestas?: MensajeAsistente['acciones_propuestas'];
              secciones?: MensajeAsistente['secciones'];
            };
            if (chunk.delta) {
              assembledText += chunk.delta;
              onProgressText?.(assembledText);
            }
            if (chunk.mensaje) {
              finalMessage = chunk.mensaje;
            } else if (chunk.mensaje_id) {
              finalMessage = {
                id: chunk.mensaje_id,
                conversacion_id: conversacionId,
                rol: 'assistant',
                texto: chunk.texto || assembledText,
                secciones: chunk.secciones,
                recurso_contexto_id: payload.recurso_contexto_id,
                referencias: chunk.referencias || [],
                acciones_propuestas: chunk.acciones_propuestas || [],
                created_at: new Date().toISOString(),
              };
            }
          } catch {
            // ignore non-JSON chunk
          }
        }
      }

      if (finalMessage) return finalMessage;
      return {
        id: `msg-${Date.now()}`,
        conversacion_id: conversacionId,
        rol: 'assistant',
        texto: assembledText,
        recurso_contexto_id: payload.recurso_contexto_id,
        referencias: [],
        acciones_propuestas: [],
        created_at: new Date().toISOString(),
      };
    }

    if (!contentType.includes('application/json')) {
      throw new Error(
        'La API del asistente en /api todavía no está conectada en este dominio.'
      );
    }

    const data = (await res.json()) as {
      mensaje_id: string;
      texto: string;
      secciones?: MensajeAsistente['secciones'];
      referencias?: MensajeAsistente['referencias'];
      acciones_propuestas?: MensajeAsistente['acciones_propuestas'];
    };

    return {
      id: data.mensaje_id,
      conversacion_id: conversacionId,
      rol: 'assistant',
      texto: data.texto,
      secciones: data.secciones,
      recurso_contexto_id: payload.recurso_contexto_id,
      referencias: data.referencias || [],
      acciones_propuestas: data.acciones_propuestas || [],
      created_at: new Date().toISOString(),
    };
  },

  async applyAccionPropuesta(conversacionId: string, accionId: string): Promise<AccionPropuesta> {
    if (activeDemoMode) {
      return demoStore.applyAccion(conversacionId, accionId);
    }
    return apiFetch<AccionPropuesta>(
      `/api/conversaciones/${encodeURIComponent(conversacionId)}/acciones/${encodeURIComponent(accionId)}/aplicar`,
      { method: 'POST' }
    );
  },

  async undoAccionPropuesta(conversacionId: string, accionId: string): Promise<AccionPropuesta> {
    if (activeDemoMode) {
      return demoStore.undoAccion(conversacionId, accionId);
    }
    return apiFetch<AccionPropuesta>(
      `/api/conversaciones/${encodeURIComponent(conversacionId)}/acciones/${encodeURIComponent(accionId)}/deshacer`,
      { method: 'POST' }
    );
  },

  async listPreferencias(): Promise<PreferenciaAsistente[]> {
    if (activeDemoMode) {
      return demoStore.listPreferencias();
    }
    const data = await apiFetch<{ preferencias?: PreferenciaAsistente[] } | PreferenciaAsistente[]>(
      '/api/asistente/preferencias'
    );
    return Array.isArray(data) ? data : data.preferencias || [];
  },

  async updatePreferencia(id: string, valor: string): Promise<PreferenciaAsistente> {
    if (activeDemoMode) {
      return demoStore.updatePreferencia(id, valor);
    }
    return apiFetch<PreferenciaAsistente>(
      `/api/asistente/preferencias/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ valor }) }
    );
  },

  async deletePreferencia(id: string): Promise<void> {
    if (activeDemoMode) {
      demoStore.deletePreferencia(id);
      return;
    }
    await apiFetch(`/api/asistente/preferencias/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async trackEvent(eventName: string, metadata: Record<string, unknown> = {}): Promise<void> {
    if (activeDemoMode) return;
    await apiFetch('/api/analytics', {
      method: 'POST',
      body: JSON.stringify({ event_name: eventName, metadata }),
    }).catch(() => {});
  },
};
