import React, { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { Recurso, SearchResult } from '../shared/types';
import { ResourceCard } from '../components/ResourceCard';

interface SearchPageProps {
  onNavigate: (path: string) => void;
}

const EXAMPLE_QUERIES = [
  'El reel sobre un agente que respondía clientes',
  'Herramientas para generar videos',
  'La automatización de ventas que vi la semana pasada',
  'Reels sobre productividad',
  'Ideas para crear una aplicación',
];

export const SearchPage: React.FC<SearchPageProps> = ({ onNavigate }) => {
  const initialQ = new URLSearchParams(window.location.search).get('q') || '';
  const [query, setQuery] = useState(initialQ);
  const [submittedQuery, setSubmittedQuery] = useState(initialQ);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (text: string) => {
    const clean = text.trim();
    if (!clean) {
      setResults([]);
      setSubmittedQuery('');
      return;
    }
    setLoading(true);
    setError(null);
    setSubmittedQuery(clean);
    window.history.replaceState({}, '', `/buscar?q=${encodeURIComponent(clean)}`);
    try {
      const data = await apiClient.searchRecursos(clean);
      setResults(data.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos completar la búsqueda.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQ) {
      runSearch(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  const handleToggleFavorite = async (recurso: Recurso) => {
    try {
      const updated = await apiClient.updateRecurso(recurso.id, {
        es_favorito: !recurso.es_favorito,
      });
      setResults((prev) =>
        prev.map((item) =>
          item.recurso.id === updated.id ? { ...item, recurso: updated } : item
        )
      );
    } catch {
      // ignore
    }
  };

  return (
    <div>
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#1A1B1E] sm:text-4xl">
          Buscar por significado
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[#52565E]">
          Escribí lo que recordás del reel —la idea, una herramienta o el tema— aunque no sepas el título ni quién lo publicó.
        </p>

        <form onSubmit={handleSubmit} className="mt-5" role="search">
          <label htmlFor="conceptual-search-input" className="sr-only">
            ¿Qué estás buscando?
          </label>
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-4 h-4 w-4 text-[#52565E]"
              aria-hidden="true"
            />
            <input
              id="conceptual-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="¿Qué estás buscando?"
              className="min-h-[50px] w-full rounded-2xl border border-[#1A1B1E]/15 bg-white pl-11 pr-28 text-sm text-[#1A1B1E] placeholder:text-[#6B7280] focus:border-[#1D4ED8] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="absolute right-1.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {loading ? 'Buscando...' : 'Buscar'}
            </button>
          </div>
        </form>

        {/* Conceptual Examples */}
        <div className="mt-4">
          <p className="text-xs font-medium text-[#52565E]">Consultas de ejemplo:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {EXAMPLE_QUERIES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  runSearch(example);
                }}
                className="min-h-[38px] rounded-xl border border-[#1A1B1E]/12 bg-white px-3 py-1.5 text-left text-xs font-medium text-[#1A1B1E] transition-colors hover:border-[#1D4ED8]/40 hover:bg-[#EFF4FF]"
              >
                “{example}”
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-2xl bg-[#FEF2F2] p-4 text-sm text-[#991B1B]">
          {error}
        </p>
      )}

      {/* Results */}
      {submittedQuery && !loading && (
        <section className="mt-8" aria-live="polite">
          <div className="flex items-baseline justify-between border-b border-[#1A1B1E]/8 pb-3">
            <h2 className="font-display text-xl font-semibold text-[#1A1B1E]">
              Resultados para “{submittedQuery}”
            </h2>
            <span className="text-xs font-medium tabular-nums text-[#52565E]">
              {results.length} {results.length === 1 ? 'coincidencia' : 'coincidencias'}
            </span>
          </div>

          {results.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-[#1A1B1E]/10 bg-white p-6 text-center">
              <p className="text-sm font-medium text-[#1A1B1E]">
                No encontramos recursos que coincidan con esa descripción.
              </p>
              <p className="mt-1 text-xs text-[#52565E]">
                Probá con palabras más generales sobre el tema, una herramienta o el problema que resolvía el reel.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Explorar toda la biblioteca
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {results.map((item) => (
                <ResourceCard
                  key={item.recurso.id}
                  recurso={item.recurso}
                  matchReason={item.motivo_coincidencia}
                  onOpen={(id) => onNavigate(`/recursos/${id}`)}
                  onToggleFavorite={handleToggleFavorite}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
