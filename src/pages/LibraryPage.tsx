import React, { useCallback, useEffect, useState } from 'react';
import { FolderPlus, MessageSquareText, RefreshCw, Search, Share2, X } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import {
  listOfflineSharesForAccount,
  reassignOfflineShareAccount,
  removeOfflineShare,
  type PendingOfflineShare,
} from '../services/offlineQueue';
import type { Categoria, Coleccion, Recurso, SearchResult, UserProfile } from '../shared/types';
import { ResourceCard } from '../components/ResourceCard';

interface LibraryPageProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

type FiltroTab = 'todos' | 'recientes' | 'categorias' | 'colecciones' | 'favoritos';

export const LibraryPage: React.FC<LibraryPageProps> = ({ user, onNavigate }) => {
  const [filtro, setFiltro] = useState<FiltroTab>('todos');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [selectedTema, setSelectedTema] = useState<string>('');
  const [selectedColeccionId, setSelectedColeccionId] = useState<string>('');

  // Integrated search inside Biblioteca
  const [searchDraft, setSearchDraft] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [temas, setTemas] = useState<Array<{ nombre: string; cantidad: number }>>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [colecciones, setColecciones] = useState<Coleccion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Explicit adoption of offline shares created before login
  const [unassignedOffline, setUnassignedOffline] = useState<PendingOfflineShare[]>(() =>
    listOfflineSharesForAccount('unassigned')
  );

  // Quick collection creation inside Biblioteca -> Colecciones
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newColName, setNewColName] = useState('');

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const apiFiltro =
        filtro === 'categorias'
          ? 'temas'
          : filtro === 'colecciones'
            ? 'colecciones'
            : filtro;

      const data = await apiClient.listRecursos({
        filtro: apiFiltro,
        tema: filtro === 'categorias' && selectedTema ? selectedTema : undefined,
        categoriaId: filtro === 'categorias' && selectedCategoriaId ? selectedCategoriaId : undefined,
        coleccionId: filtro === 'colecciones' && selectedColeccionId ? selectedColeccionId : undefined,
      });

      setRecursos(data.recursos);
      setTemas(data.temas || []);
      if (data.categorias) {
        setCategorias(data.categorias);
      } else {
        apiClient.listCategorias().then(setCategorias).catch(() => {});
      }
      if (data.colecciones) {
        setColecciones(data.colecciones);
      } else {
        apiClient.listColecciones().then(setColecciones).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos cargar tu biblioteca.');
    } finally {
      setLoading(false);
    }
  }, [filtro, selectedCategoriaId, selectedTema, selectedColeccionId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const hasProcessing = recursos.some((r) => r.estado_analisis === 'procesando');
    if (!hasProcessing) return;
    const timer = window.setInterval(loadData, 2500);
    return () => window.clearInterval(timer);
  }, [recursos, loadData]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchDraft.trim();
    if (!q) {
      setActiveSearchQuery('');
      setSearchResults([]);
      return;
    }
    setSearching(true);
    setError(null);
    setActiveSearchQuery(q);
    try {
      const data = await apiClient.searchRecursos(q);
      setSearchResults(data.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos completar la búsqueda.');
    } finally {
      setSearching(false);
    }
  };

  const clearSearch = () => {
    setSearchDraft('');
    setActiveSearchQuery('');
    setSearchResults([]);
  };

  const handleToggleFavorite = async (recurso: Recurso) => {
    try {
      const updated = await apiClient.updateRecurso(recurso.id, {
        es_favorito: !recurso.es_favorito,
      });
      setRecursos((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSearchResults((prev) =>
        prev.map((sr) => (sr.recurso.id === updated.id ? { ...sr, recurso: updated } : sr))
      );
    } catch {
      // ignore transient error
    }
  };

  const handleRetry = async (recurso: Recurso) => {
    try {
      const { ingesta_id } = await apiClient.retryRecurso(recurso.id);
      onNavigate(`/recibir?ingestaId=${encodeURIComponent(ingesta_id)}`);
    } catch {
      // ignore
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newColName.trim();
    if (!clean) return;
    try {
      const created = await apiClient.createColeccion(clean);
      setColecciones((prev) => [...prev, created]);
      setNewColName('');
      setCreatingCollection(false);
      setFiltro('colecciones');
      setSelectedColeccionId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos crear la colección.');
    }
  };

  const handleAdoptUnassignedShare = async (item: PendingOfflineShare) => {
    reassignOfflineShareAccount(item.id, user.id);
    setUnassignedOffline(listOfflineSharesForAccount('unassigned'));
    try {
      const ingesta = await apiClient.createIngesta({
        url: item.url,
        title: item.title,
        text: item.text,
        origen: 'share_target_offline',
        idempotency_key: item.id,
      });
      removeOfflineShare(item.id);
      onNavigate(`/recibir?ingestaId=${encodeURIComponent(ingesta.id)}`);
    } catch {
      // Keeps reassigned under user's account for automatic flush when online
    }
  };

  const handleDiscardUnassignedShare = (id: string) => {
    removeOfflineShare(id);
    setUnassignedOffline(listOfflineSharesForAccount('unassigned'));
  };

  const rootCategorias = categorias.filter((c) => !c.categoria_padre_id);

  return (
    <div>
      {/* Header & Integrated Search */}
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-4xl">
            Mi Biblioteca
          </h1>
          <p className="mt-1 text-sm text-[#52565E] dark:text-[#A1A7B3]">
            {user.es_demo
              ? 'Espacio de demostración aislado con ejemplos variados listos para explorar.'
              : `${user.workspace_nombre} · Tus reels organizados automáticamente.`}
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="w-full md:max-w-md" role="search">
          <label htmlFor="library-search" className="sr-only">
            ¿Qué estás buscando?
          </label>
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#52565E] dark:text-[#A1A7B3]"
              aria-hidden="true"
            />
            <input
              id="library-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="¿Qué estás buscando?"
              className="min-h-[46px] w-full rounded-2xl border border-[#1A1B1E]/12 bg-white pl-10 pr-24 text-sm text-[#1A1B1E] placeholder:text-[#6B7280] focus:border-[#1D4ED8] focus:outline-none dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:placeholder:text-[#9CA3AF] dark:focus:border-[#60A5FA]"
            />
            <button
              type="submit"
              disabled={searching}
              className="absolute right-1.5 min-h-[36px] rounded-xl bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {searching ? 'Buscando...' : 'Buscar'}
            </button>
          </div>
        </form>
      </div>

      {/* Explicit prompt for unassigned offline items shared before signing in */}
      {unassignedOffline.length > 0 && (
        <div
          role="region"
          aria-label="Enlaces compartidos sin cuenta activa"
          className="mt-5 rounded-2xl border border-[#1D4ED8]/25 bg-[#EFF4FF] p-4 dark:border-[#60A5FA]/30 dark:bg-[#1E3A8A]/30"
        >
          <p className="text-xs font-semibold text-[#1E3A8A] dark:text-[#BFDBFE]">
            Tenés {unassignedOffline.length}{' '}
            {unassignedOffline.length === 1
              ? 'enlace compartido sin conexión antes de iniciar sesión'
              : 'enlaces compartidos sin conexión antes de iniciar sesión'}
          </p>
          <div className="mt-2.5 space-y-2">
            {unassignedOffline.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 text-xs dark:bg-[#1A1C21]"
              >
                <span className="truncate font-medium text-[#1A1B1E] dark:text-[#F4F2ED]">
                  {item.url}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAdoptUnassignedShare(item)}
                    className="min-h-[36px] rounded-lg bg-[#1D4ED8] px-3 font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    Guardar en esta cuenta
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDiscardUnassignedShare(item.id)}
                    className="min-h-[36px] rounded-lg border border-[#1A1B1E]/15 px-3 font-medium text-[#52565E] hover:text-[#1A1B1E] dark:border-white/15 dark:text-[#A1A7B3]"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search Results View inside Biblioteca */}
      {activeSearchQuery ? (
        <section className="mt-6" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A1B1E]/8 pb-3 dark:border-white/10">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                Resultados para “{activeSearchQuery}”
              </h2>
              <p className="text-xs text-[#52565E] dark:text-[#A1A7B3]">
                {searchResults.length}{' '}
                {searchResults.length === 1 ? 'coincidencia' : 'coincidencias'} en tu biblioteca
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onNavigate(`/asistente?q=${encodeURIComponent(activeSearchQuery)}`)
                }
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF4FF] px-3.5 text-xs font-semibold text-[#1D4ED8] dark:border-[#60A5FA]/35 dark:bg-[#1E3A8A]/35 dark:text-[#93C5FD]"
              >
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                Preguntar al Asistente
              </button>
              <button
                type="button"
                onClick={clearSearch}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-xs font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Limpiar búsqueda
              </button>
            </div>
          </div>

          {!searching && searchResults.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-[#1A1B1E]/10 bg-white p-6 text-center dark:border-white/10 dark:bg-[#1A1C21]">
              <p className="text-sm font-medium text-[#1A1B1E] dark:text-[#F4F2ED]">
                No encontramos fichas exactas para esa búsqueda.
              </p>
              <p className="mt-1 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                Podés conversar con el Asistente para relacionar ideas de tu biblioteca o probar con términos más amplios.
              </p>
              <button
                type="button"
                onClick={() =>
                  onNavigate(`/asistente?q=${encodeURIComponent(activeSearchQuery)}`)
                }
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                Consultar al Asistente
              </button>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {searchResults.map((item) => (
                <ResourceCard
                  key={item.recurso.id}
                  recurso={item.recurso}
                  matchReason={item.motivo_coincidencia}
                  onOpen={(id) => onNavigate(`/recursos/${id}`)}
                  onRetry={handleRetry}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Quick Filter Tabs */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filtros de biblioteca"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#EFECE5] p-1 dark:bg-[#1A1C21]"
            >
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'recientes', label: 'Recientes' },
                  { id: 'categorias', label: 'Categorías' },
                  { id: 'colecciones', label: 'Colecciones' },
                  { id: 'favoritos', label: 'Favoritos' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={filtro === tab.id}
                  onClick={() => {
                    setFiltro(tab.id);
                    if (tab.id !== 'categorias') {
                      setSelectedCategoriaId('');
                      setSelectedTema('');
                    }
                    if (tab.id !== 'colecciones') {
                      setSelectedColeccionId('');
                    }
                  }}
                  className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    filtro === tab.id
                      ? 'bg-white text-[#1A1B1E] shadow-sm dark:bg-[#24272E] dark:text-[#F4F2ED]'
                      : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="text-xs font-medium tabular-nums text-[#52565E] dark:text-[#A1A7B3]">
              {recursos.length} {recursos.length === 1 ? 'recurso' : 'recursos'}
            </span>
          </div>

          {/* Sub-filter by adaptive Categories present in the user's library */}
          {filtro === 'categorias' && (rootCategorias.length > 0 || temas.length > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoriaId('');
                  setSelectedTema('');
                }}
                className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                  !selectedCategoriaId && !selectedTema
                    ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                    : 'border-[#1A1B1E]/12 bg-white text-[#52565E] dark:border-white/12 dark:bg-[#1A1C21] dark:text-[#A1A7B3]'
                }`}
              >
                Todas las categorías
              </button>
              {rootCategorias.length > 0
                ? rootCategorias.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoriaId(cat.id);
                        setSelectedTema('');
                      }}
                      className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                        selectedCategoriaId === cat.id
                          ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                          : 'border-[#1A1B1E]/12 bg-white text-[#52565E] dark:border-white/12 dark:bg-[#1A1C21] dark:text-[#A1A7B3]'
                      }`}
                    >
                      {cat.nombre}
                    </button>
                  ))
                : temas.map((t) => (
                    <button
                      key={t.nombre}
                      type="button"
                      onClick={() => setSelectedTema(t.nombre)}
                      className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap tabular-nums ${
                        selectedTema === t.nombre
                          ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                          : 'border-[#1A1B1E]/12 bg-white text-[#52565E] dark:border-white/12 dark:bg-[#1A1C21] dark:text-[#A1A7B3]'
                      }`}
                    >
                      {t.nombre} ({t.cantidad})
                    </button>
                  ))}
            </div>
          )}

          {/* Sub-filter by user Collections / Projects */}
          {filtro === 'colecciones' && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedColeccionId('')}
                  className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                    !selectedColeccionId
                      ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                      : 'border-[#1A1B1E]/12 bg-white text-[#52565E] dark:border-white/12 dark:bg-[#1A1C21] dark:text-[#A1A7B3]'
                  }`}
                >
                  Todas las colecciones
                </button>
                {colecciones.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setSelectedColeccionId(col.id)}
                    className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                      selectedColeccionId === col.id
                        ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                        : 'border-[#1A1B1E]/12 bg-white text-[#52565E] dark:border-white/12 dark:bg-[#1A1C21] dark:text-[#A1A7B3]'
                    }`}
                  >
                    {col.nombre}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCreatingCollection((v) => !v)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-dashed border-[#1D4ED8]/40 px-3 text-xs font-semibold text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:text-[#60A5FA]"
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Nueva colección
                </button>
              </div>

              {creatingCollection && (
                <form onSubmit={handleCreateCollection} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    required
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    placeholder="Ej. Reforma de casa o Mi emprendimiento"
                    className="min-h-[42px] flex-1 rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-sm text-[#1A1B1E] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED]"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    Crear colección
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Error State */}
          {error && (
            <div
              role="alert"
              className="mt-6 flex items-center justify-between rounded-2xl border border-[#991B1B]/20 bg-[#FEF2F2] p-4 text-sm text-[#991B1B] dark:border-[#F87171]/25 dark:bg-[#450A0A] dark:text-[#FECACA]"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-[#991B1B] dark:bg-[#1A1C21] dark:text-[#FECACA]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reintentar
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && (
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-80 animate-pulse rounded-2xl border border-[#1A1B1E]/8 bg-white dark:border-white/10 dark:bg-[#1A1C21]"
                />
              ))}
            </div>
          )}

          {/* Empty State */}
          {!loading && !error && recursos.length === 0 && (
            <div className="mt-10 rounded-3xl border border-[#1A1B1E]/10 bg-white p-8 text-center dark:border-white/10 dark:bg-[#1A1C21]">
              <Share2 className="mx-auto h-8 w-8 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h2 className="mt-4 font-display text-xl font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                {filtro === 'favoritos'
                  ? 'Todavía no marcaste favoritos'
                  : filtro === 'colecciones'
                    ? 'Todavía no asignaste reels a esta colección'
                    : 'Tu biblioteca espera tu primer reel'}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                {filtro === 'favoritos'
                  ? 'Tocá el corazón en cualquier recurso para tenerlo siempre a mano.'
                  : 'Abrí Instagram, TikTok o YouTube Shorts, tocá Compartir y elegí Biblioteca Inteligente. Se guardará aquí automáticamente.'}
              </p>
              {filtro === 'todos' && (
                <button
                  type="button"
                  onClick={() => onNavigate('/perfil#probar-compartir')}
                  className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                >
                  Probar envío de reel ahora
                </button>
              )}
            </div>
          )}

          {/* Cards Grid */}
          {!loading && recursos.length > 0 && (
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {recursos.map((recurso) => (
                <ResourceCard
                  key={recurso.id}
                  recurso={recurso}
                  onOpen={(id) => onNavigate(`/recursos/${id}`)}
                  onRetry={handleRetry}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
