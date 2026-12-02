import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, Share2 } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { Recurso, UserProfile } from '../shared/types';
import { ResourceCard } from '../components/ResourceCard';

interface LibraryPageProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

type FiltroTab = 'todos' | 'recientes' | 'temas' | 'favoritos';

export const LibraryPage: React.FC<LibraryPageProps> = ({ user, onNavigate }) => {
  const [filtro, setFiltro] = useState<FiltroTab>('todos');
  const [selectedTema, setSelectedTema] = useState<string>('');
  const [searchDraft, setSearchDraft] = useState('');
  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [temas, setTemas] = useState<Array<{ nombre: string; cantidad: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const data = await apiClient.listRecursos({
        filtro,
        tema: filtro === 'temas' && selectedTema ? selectedTema : undefined,
      });
      setRecursos(data.recursos);
      setTemas(data.temas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos cargar tu biblioteca.');
    } finally {
      setLoading(false);
    }
  }, [filtro, selectedTema]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-refresh while any card is in processing state
  useEffect(() => {
    const hasProcessing = recursos.some((r) => r.estado_analisis === 'procesando');
    if (!hasProcessing) return;
    const timer = window.setInterval(loadData, 2000);
    return () => window.clearInterval(timer);
  }, [recursos, loadData]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchDraft.trim();
    if (!q) {
      onNavigate('/buscar');
      return;
    }
    onNavigate(`/buscar?q=${encodeURIComponent(q)}`);
  };

  const handleToggleFavorite = async (recurso: Recurso) => {
    try {
      const updated = await apiClient.updateRecurso(recurso.id, {
        es_favorito: !recurso.es_favorito,
      });
      setRecursos((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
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

  return (
    <div>
      {/* Header & Search */}
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#1A1B1E] sm:text-4xl">
            Mi Biblioteca
          </h1>
          <p className="mt-1 text-sm text-[#52565E]">
            {user.es_demo
              ? 'Espacio de demostración con ejemplos reales listos para explorar.'
              : `${user.workspace_nombre} · Tus reels organizados automáticamente.`}
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="w-full md:max-w-md" role="search">
          <label htmlFor="library-search" className="sr-only">
            ¿Qué estás buscando?
          </label>
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#52565E]"
              aria-hidden="true"
            />
            <input
              id="library-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="¿Qué estás buscando?"
              className="min-h-[46px] w-full rounded-2xl border border-[#1A1B1E]/12 bg-white pl-10 pr-24 text-sm text-[#1A1B1E] placeholder:text-[#6B7280] focus:border-[#1D4ED8] focus:outline-none"
            />
            <button
              type="submit"
              className="absolute right-1.5 min-h-[36px] rounded-xl bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              Buscar
            </button>
          </div>
        </form>
      </div>

      {/* Quick Filter Tabs */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtros de biblioteca"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#EFECE5] p-1"
        >
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'recientes', label: 'Recientes' },
              { id: 'temas', label: 'Temas' },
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
                if (tab.id !== 'temas') setSelectedTema('');
              }}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filtro === tab.id
                  ? 'bg-white text-[#1A1B1E] shadow-sm'
                  : 'text-[#52565E] hover:text-[#1A1B1E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium tabular-nums text-[#52565E]">
          {recursos.length} {recursos.length === 1 ? 'recurso' : 'recursos'}
        </span>
      </div>

      {/* Sub-filter by canonical Topic when "Temas" is active */}
      {filtro === 'temas' && temas.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTema('')}
            className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
              !selectedTema
                ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8]'
                : 'border-[#1A1B1E]/12 bg-white text-[#52565E]'
            }`}
          >
            Todos los temas
          </button>
          {temas.map((t) => (
            <button
              key={t.nombre}
              type="button"
              onClick={() => setSelectedTema(t.nombre)}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium whitespace-nowrap tabular-nums ${
                selectedTema === t.nombre
                  ? 'border-[#1D4ED8] bg-[#EFF4FF] text-[#1D4ED8]'
                  : 'border-[#1A1B1E]/12 bg-white text-[#52565E]'
              }`}
            >
              {t.nombre} ({t.cantidad})
            </button>
          ))}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="mt-6 flex items-center justify-between rounded-2xl border border-[#991B1B]/20 bg-[#FEF2F2] p-4 text-sm text-[#991B1B]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-[#991B1B]"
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
              className="h-80 animate-pulse rounded-2xl border border-[#1A1B1E]/8 bg-white"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && recursos.length === 0 && (
        <div className="mt-10 rounded-3xl border border-[#1A1B1E]/10 bg-white p-8 text-center">
          <Share2 className="mx-auto h-8 w-8 text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="mt-4 font-display text-xl font-semibold text-[#1A1B1E]">
            {filtro === 'favoritos'
              ? 'Todavía no marcaste favoritos'
              : 'Tu biblioteca espera tu primer reel'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#52565E]">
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
    </div>
  );
};
