import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  Link2,
  RotateCw,
} from 'lucide-react';
import type { Recurso } from '../shared/types';
import { ResourceMedia } from './ResourceMedia';

interface ResourceCardProps {
  recurso: Recurso;
  onOpen: (id: string) => void;
  onRetry?: (recurso: Recurso) => void;
  onToggleFavorite?: (recurso: Recurso) => void;
  matchReason?: string;
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'short',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatCategoriasLine(recurso: Recurso): string {
  if (recurso.categorias && recurso.categorias.length > 0) {
    const map = new Map(recurso.categorias.map((c) => [c.id, c]));
    const leaves = recurso.categorias.filter(
      (c) => !recurso.categorias?.some((other) => other.categoria_padre_id === c.id)
    );
    const paths = leaves.map((c) => {
      if (c.categoria_padre_id && map.has(c.categoria_padre_id)) {
        return `${map.get(c.categoria_padre_id)!.nombre} / ${c.nombre}`;
      }
      return c.nombre;
    });
    return paths.join(' · ');
  }
  return recurso.subtema ? `${recurso.tema} / ${recurso.subtema}` : recurso.tema;
}

export const ResourceCard: React.FC<ResourceCardProps> = ({
  recurso,
  onOpen,
  onRetry,
  onToggleFavorite,
  matchReason,
}) => {
  const isReceivedOnly = recurso.estado_analisis === 'recibido';
  const isProcessing = recurso.estado_analisis === 'procesando';
  const isFailed = recurso.estado_analisis === 'fallido';
  const isDuplicateLinked = recurso.estado_analisis === 'duplicado_vinculado';
  const categoriesSummary = formatCategoriasLine(recurso);

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#1A1B1E]/10 bg-white transition-shadow duration-200 hover:shadow-md dark:border-white/10 dark:bg-[#1A1C21]">
      <button
        type="button"
        onClick={() => onOpen(recurso.id)}
        className="text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
        aria-label={`Abrir recurso: ${recurso.titulo}`}
      >
        <ResourceMedia
          thumbnailUrl={recurso.thumbnail_url}
          titulo={recurso.titulo}
          plataforma={recurso.plataforma}
          tema={recurso.tema}
        />
      </button>

      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          {/* Status indicator — distinguishes recibido, análisis pendiente, terminado, fallo */}
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            {isReceivedOnly && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#92400E] dark:text-[#FBBF24]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Enlace recibido · análisis pendiente
              </span>
            )}
            {isProcessing && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                <Clock className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Análisis pendiente
              </span>
            )}
            {recurso.estado_analisis === 'guardado' && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#166534] dark:text-[#4ADE80]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Análisis terminado
              </span>
            )}
            {isFailed && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#991B1B] dark:text-[#F87171]">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Fallo recuperable
              </span>
            )}
            {isDuplicateLinked && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#52565E] dark:text-[#A1A7B3]">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Duplicado vinculado
              </span>
            )}

            <span className="tabular-nums text-[#52565E] dark:text-[#A1A7B3]">
              {formatShortDate(recurso.created_at)}
            </span>
          </div>

          {/* Primary Title */}
          <h3 className="font-display text-lg font-semibold leading-snug text-[#1A1B1E] dark:text-[#F4F2ED]">
            <button
              type="button"
              onClick={() => onOpen(recurso.id)}
              className="text-left hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
            >
              {recurso.titulo}
            </button>
          </h3>

          {/* 1-line summary */}
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
            {recurso.resumen_breve || recurso.descripcion_original || (isFailed ? 'La fuente no proporcionó una descripción.' : '')}
          </p>
          {isFailed && recurso.error_publico && (
            <p role="status" className="mt-2 text-xs text-[#991B1B] dark:text-[#F87171]">
              {recurso.error_publico}
            </p>
          )}

          {/* Conceptual match reason when shown in search */}
          {matchReason && (
            <p className="mt-2.5 rounded-lg bg-[#EFF4FF] px-3 py-2 text-xs font-medium leading-relaxed text-[#1E3A8A] dark:bg-[#1E3A8A]/35 dark:text-[#BFDBFE]">
              {matchReason}
            </p>
          )}
        </div>

        {/* Unboxed clean metadata + actions (Zero-Pill rule) */}
        <div className="mt-4 border-t border-[#1A1B1E]/8 pt-3 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#52565E] dark:text-[#A1A7B3]">
            <span className="font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
              {categoriesSummary}
            </span>
            {recurso.creador && (
              <>
                <span aria-hidden="true">·</span>
                <span>{recurso.creador}</span>
              </>
            )}
          </div>

          {recurso.colecciones && recurso.colecciones.length > 0 && (
            <p className="mt-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
              Colección: {recurso.colecciones.map((c) => c.nombre).join(' · ')}
            </p>
          )}

          {recurso.etiquetas.length > 0 && (
            <div className="mt-1 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {recurso.etiquetas.slice(0, 3).map((tag, i) => (
                <React.Fragment key={tag}>
                  {i > 0 && <span aria-hidden="true"> · </span>}
                  <span>#{tag}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          {isFailed ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(recurso)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reintentar
                </button>
              )}
              <a
                href={recurso.url_original}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 px-3.5 py-2 text-xs font-medium text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Abrir enlace original
              </a>
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => onOpen(recurso.id)}
                className="min-h-[44px] py-2 text-xs font-semibold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
              >
                Ver ficha completa
              </button>
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(recurso)}
                  aria-label={
                    recurso.es_favorito
                      ? `Quitar ${recurso.titulo} de favoritos`
                      : `Marcar ${recurso.titulo} como favorito`
                  }
                  aria-pressed={recurso.es_favorito}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#52565E] transition-colors hover:bg-[#F2EFE9] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:bg-[#24272E] dark:hover:text-[#F4F2ED]"
                >
                  <Heart
                    className={`h-4 w-4 ${recurso.es_favorito ? 'fill-[#B91C1C] text-[#B91C1C] dark:fill-[#F87171] dark:text-[#F87171]' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
