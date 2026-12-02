import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Check,
  Edit3,
  ExternalLink,
  Heart,
  RotateCw,
  X,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { Recurso } from '../shared/types';
import { ResourceMedia } from '../components/ResourceMedia';

interface ResourceDetailPageProps {
  recursoId: string;
  onNavigate: (path: string) => void;
}

function formatFullDate(iso: string | null): string {
  if (!iso) return 'No disponible';
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const ResourceDetailPage: React.FC<ResourceDetailPageProps> = ({
  recursoId,
  onNavigate,
}) => {
  const [recurso, setRecurso] = useState<Recurso | null>(null);
  const [relacionados, setRelacionados] = useState<Recurso[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit mode
  const [editing, setEditing] = useState(false);
  const [editTitulo, setEditTitulo] = useState('');
  const [editTema, setEditTema] = useState('');
  const [editSubtema, setEditSubtema] = useState('');
  const [editEtiquetas, setEditEtiquetas] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getRecurso(recursoId);
      setRecurso(data.recurso);
      setRelacionados(data.relacionados);
      setEditTitulo(data.recurso.titulo);
      setEditTema(data.recurso.tema);
      setEditSubtema(data.recurso.subtema);
      setEditEtiquetas(data.recurso.etiquetas.join(', '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos cargar este recurso.');
    } finally {
      setLoading(false);
    }
  }, [recursoId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleToggleFavorite = async () => {
    if (!recurso) return;
    const updated = await apiClient.updateRecurso(recurso.id, {
      es_favorito: !recurso.es_favorito,
    });
    setRecurso(updated);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recurso) return;
    setSaving(true);
    try {
      const tags = editEtiquetas
        .split(',')
        .map((t) => t.trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean);
      const updated = await apiClient.updateRecurso(recurso.id, {
        titulo: editTitulo,
        tema: editTema,
        subtema: editSubtema,
        etiquetas: tags,
      });
      setRecurso(updated);
      setEditing(false);
      setFeedback('Cambios guardados en tu ficha.');
      window.setTimeout(() => setFeedback(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!recurso) return;
    const updated = await apiClient.updateRecurso(recurso.id, {
      archivado: !recurso.archivado,
    });
    setRecurso(updated);
    if (updated.archivado) {
      onNavigate('/');
    }
  };

  const handleRetryAnalysis = async () => {
    if (!recurso) return;
    const { ingesta_id } = await apiClient.retryRecurso(recurso.id);
    onNavigate(`/recibir?ingestaId=${encodeURIComponent(ingesta_id)}`);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-36 animate-pulse rounded-lg bg-[#EFECE5]" />
        <div className="h-72 animate-pulse rounded-3xl bg-white" />
      </div>
    );
  }

  if (error || !recurso) {
    return (
      <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6">
        <p className="text-sm font-medium text-[#991B1B]">
          {error || 'Recurso no encontrado.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a Mi Biblioteca
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-2 text-sm font-medium text-[#52565E] hover:text-[#1A1B1E]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a Mi Biblioteca
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-pressed={recurso.es_favorito}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              recurso.es_favorito
                ? 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#B91C1C]'
                : 'border-[#1A1B1E]/15 bg-white text-[#1A1B1E] hover:bg-[#F2EFE9]'
            }`}
          >
            <Heart
              className={`h-4 w-4 ${recurso.es_favorito ? 'fill-[#B91C1C]' : ''}`}
              aria-hidden="true"
            />
            {recurso.es_favorito ? 'Favorito' : 'Marcar favorito'}
          </button>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-xs font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9]"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            Editar
          </button>

          <button
            type="button"
            onClick={handleRetryAnalysis}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-xs font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9]"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar análisis
          </button>

          <button
            type="button"
            onClick={handleArchiveToggle}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-xs font-semibold text-[#52565E] hover:bg-[#F2EFE9] hover:text-[#1A1B1E]"
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            {recurso.archivado ? 'Desarchivar' : 'Archivar'}
          </button>
        </div>
      </div>

      {feedback && (
        <div role="status" className="mb-4 rounded-xl bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#166534]">
          {feedback}
        </div>
      )}

      {/* Main Resource Sheet */}
      <article className="overflow-hidden rounded-3xl border border-[#1A1B1E]/10 bg-white">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Media column */}
          <div className="md:col-span-5 bg-[#EFECE5]">
            {recurso.video_url ? (
              <video
                src={recurso.video_url}
                poster={recurso.thumbnail_url || undefined}
                controls
                playsInline
                className="h-full max-h-[420px] w-full object-cover"
              />
            ) : (
              <ResourceMedia
                thumbnailUrl={recurso.thumbnail_url}
                titulo={recurso.titulo}
                plataforma={recurso.plataforma}
                tema={recurso.tema}
                aspectClass="aspect-[4/3] md:h-full md:aspect-auto"
                eager
              />
            )}
          </div>

          {/* Core Summary Column */}
          <div className="flex flex-col justify-between p-6 md:col-span-7 md:p-7">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#52565E]">
                <span className="font-semibold text-[#1D4ED8]">{recurso.tema}</span>
                {recurso.subtema && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span>{recurso.subtema}</span>
                  </>
                )}
                {recurso.creador && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{recurso.creador}</span>
                  </>
                )}
              </div>

              <h1 className="mt-2 font-display text-2xl font-bold leading-snug text-[#1A1B1E] sm:text-3xl">
                {recurso.titulo}
              </h1>

              <p className="mt-3 text-sm leading-relaxed text-[#52565E]">
                {recurso.resumen_completo || recurso.resumen_breve}
              </p>

              {recurso.etiquetas.length > 0 && (
                <p className="mt-4 text-xs font-medium text-[#52565E]">
                  {recurso.etiquetas.map((t) => `#${t}`).join(' · ')}
                </p>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#1A1B1E]/8 pt-4">
              <div className="text-xs text-[#52565E] space-y-0.5 tabular-nums">
                <p>Incorporado: {formatFullDate(recurso.created_at)}</p>
                {recurso.fecha_contenido && (
                  <p>Fecha del contenido: {formatFullDate(recurso.fecha_contenido)}</p>
                )}
              </div>

              <a
                href={recurso.url_original}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Abrir fuente original
              </a>
            </div>
          </div>
        </div>

        {/* Inline Edit Drawer */}
        {editing && (
          <form
            onSubmit={handleSaveEdit}
            className="border-t border-[#1A1B1E]/10 bg-[#FAF8F4] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#1A1B1E]">
                Editar ficha
              </h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Cerrar edición"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#52565E] hover:bg-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div>
              <label htmlFor="edit-titulo" className="block text-xs font-semibold text-[#1A1B1E]">
                Título
              </label>
              <input
                id="edit-titulo"
                type="text"
                required
                value={editTitulo}
                onChange={(e) => setEditTitulo(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-tema" className="block text-xs font-semibold text-[#1A1B1E]">
                  Tema
                </label>
                <input
                  id="edit-tema"
                  type="text"
                  required
                  value={editTema}
                  onChange={(e) => setEditTema(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-subtema" className="block text-xs font-semibold text-[#1A1B1E]">
                  Subtema
                </label>
                <input
                  id="edit-subtema"
                  type="text"
                  value={editSubtema}
                  onChange={(e) => setEditSubtema(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-etiquetas" className="block text-xs font-semibold text-[#1A1B1E]">
                Etiquetas (separadas por coma)
              </label>
              <input
                id="edit-etiquetas"
                type="text"
                value={editEtiquetas}
                onChange={(e) => setEditEtiquetas(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-sm"
              />
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[44px] rounded-xl border border-[#1A1B1E]/15 bg-white px-4 text-xs font-semibold text-[#1A1B1E]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        )}

        {/* Structured Knowledge Sections */}
        <div className="divide-y divide-[#1A1B1E]/8 border-t border-[#1A1B1E]/8">
          {recurso.idea_principal && (
            <section className="p-6 md:px-7">
              <h2 className="text-xs font-semibold text-[#1D4ED8]">Idea principal</h2>
              <p className="mt-2 font-display text-lg font-semibold leading-snug text-[#1A1B1E]">
                {recurso.idea_principal}
              </p>
            </section>
          )}

          {recurso.puntos_importantes.length > 0 && (
            <section className="p-6 md:px-7">
              <h2 className="text-xs font-semibold text-[#52565E]">Puntos importantes</h2>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#1A1B1E]">
                {recurso.puntos_importantes.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1D4ED8]" aria-hidden="true" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {recurso.aplicaciones_practicas.length > 0 && (
            <section className="p-6 md:px-7">
              <h2 className="text-xs font-semibold text-[#52565E]">Aplicaciones prácticas</h2>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#1A1B1E]">
                {recurso.aplicaciones_practicas.map((app, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#166534]" aria-hidden="true" />
                    <span>{app}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(recurso.herramientas_mencionadas.length > 0 || recurso.personas_mencionadas.length > 0) && (
            <section className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-2 md:px-7">
              {recurso.herramientas_mencionadas.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold text-[#52565E]">
                    Herramientas y productos mencionados
                  </h2>
                  <p className="mt-2 text-sm font-medium text-[#1A1B1E]">
                    {recurso.herramientas_mencionadas.join(' · ')}
                  </p>
                </div>
              )}

              {recurso.personas_mencionadas.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold text-[#52565E]">Personas mencionadas</h2>
                  <p className="mt-2 text-sm font-medium text-[#1A1B1E]">
                    {recurso.personas_mencionadas.join(' · ')}
                  </p>
                </div>
              )}
            </section>
          )}

          {recurso.transcripcion && (
            <section className="p-6 md:px-7">
              <h2 className="text-xs font-semibold text-[#52565E]">Transcripción</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#52565E]">
                {recurso.transcripcion}
              </p>
            </section>
          )}
        </div>
      </article>

      {/* Related Resources */}
      {relacionados.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-bold text-[#1A1B1E]">
            Recursos relacionados
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {relacionados.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onNavigate(`/recursos/${rel.id}`)}
                className="flex flex-col justify-between rounded-2xl border border-[#1A1B1E]/10 bg-white p-4 text-left transition-shadow hover:shadow-md"
              >
                <div>
                  <span className="text-xs font-semibold text-[#1D4ED8]">{rel.tema}</span>
                  <p className="mt-1 font-display text-base font-semibold text-[#1A1B1E]">
                    {rel.titulo}
                  </p>
                </div>
                <span className="mt-3 text-xs font-medium text-[#52565E]">
                  Ver recurso →
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
