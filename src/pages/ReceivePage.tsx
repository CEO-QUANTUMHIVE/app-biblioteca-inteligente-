import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Link2,
  Loader2,
  RotateCw,
  WifiOff,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { enqueueOfflineShare } from '../services/offlineQueue';
import { savePendingShare } from '../services/pendingShare';
import { parseSharePayload } from '../shared/shareParser';
import type { Ingesta, IngestaEstado, UserProfile } from '../shared/types';
import { ResourceMedia } from '../components/ResourceMedia';

interface ReceivePageProps {
  user: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
  onNavigate: (path: string) => void;
  isOnline: boolean;
}

const SEQUENCE_STEPS: Array<{ key: IngestaEstado; label: string }> = [
  { key: 'recibido', label: 'Enlace recibido' },
  { key: 'pendiente', label: 'Análisis pendiente' },
  { key: 'descargando', label: 'Obteniendo contenido' },
  { key: 'analizando', label: 'Analizando audio y video' },
  { key: 'clasificando', label: 'Organizando' },
  { key: 'guardado', label: 'Análisis terminado' },
];

function stepIndexForEstado(estado: IngestaEstado): number {
  if (estado === 'recibido') return 0;
  if (estado === 'pendiente') return 1;
  if (estado === 'descargando') return 2;
  if (estado === 'analizando') return 3;
  if (estado === 'clasificando') return 4;
  if (estado === 'guardado' || estado === 'duplicado') return 5;
  return 1;
}

const DEMO_ENABLED = import.meta.env.VITE_DEMO_MODE !== 'false';

export const ReceivePage: React.FC<ReceivePageProps> = ({
  user,
  onAuthenticated,
  onNavigate,
  isOnline,
}) => {
  const params = new URLSearchParams(window.location.search);
  const initialIngestaId = params.get('ingestaId');
  const pendingUrl = params.get('pendingUrl') || params.get('url');
  const rawUrlParam = params.get('rawUrl') || params.get('raw');
  const textParam = params.get('text') || params.get('contexto');
  const titleParam = params.get('title');
  const initialError = params.get('error');
  const queuedOffline = params.get('queued') === '1';

  const [ingestaId, setIngestaId] = useState<string | null>(initialIngestaId);
  const [ingesta, setIngesta] = useState<Ingesta | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [retryContext, setRetryContext] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  // Persist pending share in sessionStorage whenever arriving unauthenticated so /bienvenida never loses it
  useEffect(() => {
    if (!user && (pendingUrl || rawUrlParam || textParam)) {
      savePendingShare({
        url: pendingUrl || undefined,
        rawUrl: rawUrlParam || undefined,
        title: titleParam || undefined,
        text: textParam || undefined,
      });
    }
  }, [user, pendingUrl, rawUrlParam, textParam, titleParam]);

  // Handle offline queued share strictly scoped to the active account (or 'unassigned')
  useEffect(() => {
    if (queuedOffline && !isOnline && !offlineSaved) {
      const parsed = parseSharePayload({
        title: titleParam,
        text: textParam,
        url: pendingUrl,
      });
      if (parsed.ok) {
        const result = enqueueOfflineShare({
          accountId: user?.id || 'unassigned',
          url: parsed.urlOriginal,
          title: titleParam || undefined,
          text: textParam || undefined,
        });
        if (result.ok) {
          setOfflineSaved(true);
        } else {
          setErrorMsg(result.message);
        }
      } else {
        setErrorMsg(parsed.message);
      }
    }
  }, [queuedOffline, isOnline, offlineSaved, titleParam, textParam, pendingUrl, user?.id]);

  // If authenticated and we arrived with a pending share URL, submit idempotently
  useEffect(() => {
    if (!user || ingestaId || errorMsg || !isOnline) return;
    if (!pendingUrl && !textParam) return;

    let cancelled = false;
    (async () => {
      try {
        const created = await apiClient.createIngesta({
          url: pendingUrl || textParam || '',
          title: titleParam || undefined,
          text: textParam || undefined,
          origen: 'share_target',
        });
        if (!cancelled) {
          setIngestaId(created.id);
          setIngesta(created);
          window.history.replaceState({}, '', `/recibir?ingestaId=${encodeURIComponent(created.id)}`);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'No pudimos registrar el enlace compartido.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, ingestaId, errorMsg, isOnline, pendingUrl, textParam, titleParam]);

  // Subscribe to SSE + polling fallback for active ingesta
  useEffect(() => {
    if (!user || !ingestaId) return;
    const unsubscribe = apiClient.subscribeIngestaEvents(
      ingestaId,
      (updated) => setIngesta(updated),
      () => {}
    );
    return unsubscribe;
  }, [user, ingestaId]);

  const handleRetry = async () => {
    if (!ingesta) return;
    setRetrying(true);
    try {
      const refreshed = await apiClient.retryIngesta(ingesta.id, retryContext || undefined);
      setIngesta(refreshed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos reintentar el análisis.');
    } finally {
      setRetrying(false);
    }
  };

  const handleGoToAuth = () => {
    savePendingShare({
      url: pendingUrl || undefined,
      rawUrl: rawUrlParam || undefined,
      title: titleParam || undefined,
      text: textParam || undefined,
    });
    onNavigate('/bienvenida');
  };

  const handleQuickDemo = async () => {
    setAuthBusy(true);
    try {
      const demoUser = await apiClient.loginDemo();
      onAuthenticated(demoUser);
    } finally {
      setAuthBusy(false);
    }
  };

  // Offline saved state
  if (offlineSaved) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] px-4 py-10 text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED]">
        <div className="mx-auto max-w-md rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E] dark:text-[#FBBF24]">
            <WifiOff className="h-5 w-5" aria-hidden="true" />
            Enlace guardado en cola sin conexión
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold">Enlace recibido</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
            Tu dispositivo está sin internet ahora mismo. Conservamos el enlace bajo tu cuenta actual y lo enviaremos al backend para su análisis apenas vuelva la conexión.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mt-6 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white"
          >
            Ir a Mi Biblioteca
          </button>
        </div>
      </div>
    );
  }

  // Error before ingesta creation
  if (errorMsg) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] px-4 py-10 text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED]">
        <div className="mx-auto max-w-md rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#991B1B] dark:text-[#F87171]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
            Fallo recuperable al recibir el enlace
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
            {errorMsg}
          </p>
          {rawUrlParam && (
            <p className="mt-3 break-all rounded-xl bg-[#FAF8F4] p-3 text-xs text-[#52565E] dark:bg-[#121316] dark:text-[#A1A7B3]">
              Enlace original: {rawUrlParam}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white"
            >
              Volver a Mi Biblioteca
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated pending share
  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] px-4 py-10 text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED]">
        <div className="mx-auto max-w-md rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
          <h1 className="font-display text-2xl font-bold">Enlace recibido</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
            Iniciá sesión o creá tu cuenta para enviar este reel a tu biblioteca privada. Conservamos el enlace automáticamente mientras completás el ingreso.
          </p>
          {(pendingUrl || rawUrlParam) && (
            <p className="mt-3 break-all rounded-xl bg-[#FAF8F4] p-3 text-xs text-[#52565E] dark:bg-[#121316] dark:text-[#A1A7B3]">
              {pendingUrl || rawUrlParam}
            </p>
          )}
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={handleGoToAuth}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
            >
              Iniciar sesión o crear cuenta
            </button>
            {DEMO_ENABLED && (
              <button
                type="button"
                onClick={handleQuickDemo}
                disabled={authBusy}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#1A1B1E]/15 bg-white px-5 text-sm font-medium text-[#1A1B1E] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
              >
                {authBusy ? 'Abriendo...' : 'Guardar en biblioteca de ejemplo'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const estado = ingesta?.estado || 'recibido';
  const currentStepIdx = stepIndexForEstado(estado);
  const recurso = ingesta?.recurso ?? null;
  const isOnlyMetadataSaved =
    estado === 'guardado' && recurso && recurso.estado_analisis !== 'guardado';

  return (
    <div className="min-h-screen bg-[#FAF8F4] px-4 py-8 text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED] sm:py-14">
      <div className="mx-auto max-w-lg">
        {/* Completed: Duplicate */}
        {estado === 'duplicado' && recurso && (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-7 dark:border-white/10 dark:bg-[#1A1C21]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              <Link2 className="h-5 w-5" aria-hidden="true" />
              Duplicado vinculado
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED]">
              Este reel ya estaba en tu biblioteca.
            </h1>
            <p className="mt-2 text-sm text-[#52565E] dark:text-[#A1A7B3]">
              Actualizamos su fecha de acceso reciente para que lo tengas a mano sin duplicar fichas.
            </p>

            <div className="mt-5 overflow-hidden rounded-2xl border border-[#1A1B1E]/10 dark:border-white/10">
              <ResourceMedia
                thumbnailUrl={recurso.thumbnail_url}
                titulo={recurso.titulo}
                plataforma={recurso.plataforma}
                tema={recurso.tema}
                eager
              />
              <div className="p-4">
                <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                  {recurso.titulo}
                </h2>
                <p className="mt-1 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                  {recurso.tema} / {recurso.subtema}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => onNavigate(`/recursos/${recurso.id}`)}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
              >
                Ver recurso
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-[#1A1B1E]/15 bg-white px-5 text-sm font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
              >
                Seguir explorando
              </button>
            </div>
          </div>
        )}

        {/* Completed: Saved (explicitly distinguish full analysis vs pending audiovisual analysis) */}
        {estado === 'guardado' && recurso && (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-7 dark:border-white/10 dark:bg-[#1A1C21]">
            {isOnlyMetadataSaved ? (
              <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E] dark:text-[#FBBF24]">
                <Clock className="h-5 w-5" aria-hidden="true" />
                Enlace recibido · Análisis pendiente
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm font-semibold text-[#166534] dark:text-[#4ADE80]">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                Análisis terminado
              </div>
            )}
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED]">
              {isOnlyMetadataSaved
                ? 'Enlace guardado; análisis audiovisual pendiente'
                : 'Guardado y organizado en tu biblioteca'}
            </h1>

            <div className="mt-5 overflow-hidden rounded-2xl border border-[#1A1B1E]/10 bg-[#FAF8F4] dark:border-white/10 dark:bg-[#121316]">
              <ResourceMedia
                thumbnailUrl={recurso.thumbnail_url}
                titulo={recurso.titulo}
                plataforma={recurso.plataforma}
                tema={recurso.tema}
                eager
              />
              <div className="p-5">
                <div className="text-xs font-medium text-[#52565E] dark:text-[#A1A7B3]">
                  <span className="font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                    {recurso.tema}
                  </span>
                  {' / '}
                  <span>{recurso.subtema}</span>
                </div>
                <h2 className="mt-1.5 font-display text-xl font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                  {recurso.titulo}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                  {recurso.resumen_breve}
                </p>
                {recurso.etiquetas.length > 0 && (
                  <p className="mt-3 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {recurso.etiquetas.slice(0, 3).map((t) => `#${t}`).join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => onNavigate(`/recursos/${recurso.id}`)}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
              >
                Ver recurso
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-[#1A1B1E]/15 bg-white px-5 text-sm font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
              >
                Ir a Mi Biblioteca
              </button>
            </div>
          </div>
        )}

        {/* Failed: Recoverable with preserved original URL */}
        {estado === 'fallido' && (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-7 dark:border-white/10 dark:bg-[#1A1C21]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#991B1B] dark:text-[#F87171]">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              Fallo recuperable en el análisis
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED]">
              Tu enlace original quedó guardado
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              {ingesta?.error_publico ||
                'La plataforma restringió la lectura automática desde el servidor. No perdimos el enlace original.'}
            </p>

            {ingesta?.url_original && (
              <div className="mt-4 rounded-xl bg-[#FAF8F4] p-3.5 text-xs text-[#52565E] dark:bg-[#121316] dark:text-[#A1A7B3]">
                <span className="font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                  Enlace original:{' '}
                </span>
                <span className="break-all">{ingesta.url_original}</span>
              </div>
            )}

            <div className="mt-4">
              <label
                htmlFor="retry-context"
                className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
              >
                Opcional: contanos brevemente de qué trataba el reel para reintentar
              </label>
              <textarea
                id="retry-context"
                rows={2}
                value={retryContext}
                onChange={(e) => setRetryContext(e.target.value)}
                placeholder="Ej. Receta de masa napolitana con hidratación al 65%..."
                className="mt-1.5 w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] p-3 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED]"
              />
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleRetry}
                disabled={retrying}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
              >
                <RotateCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
                Reintentar
              </button>
              {ingesta?.url_original && (
                <a
                  href={ingesta.url_original}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white px-5 text-sm font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Abrir fuente original
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="mt-3 flex min-h-[44px] w-full items-center justify-center text-sm font-medium text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]"
            >
              Ir a Mi Biblioteca
            </button>
          </div>
        )}

        {/* Active Processing Sequence */}
        {!['guardado', 'duplicado', 'fallido'].includes(estado) && (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-8 dark:border-white/10 dark:bg-[#1A1C21]">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              Enlace recibido · Análisis pendiente en segundo plano
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-3xl">
              Enlace recibido
            </h1>
            <p className="mt-1.5 text-sm text-[#52565E] dark:text-[#A1A7B3]">
              El backend está descargando y analizando el contenido audiovisual antes de marcarlo como terminado.
            </p>

            {/* Step sequence */}
            <ol className="mt-7 space-y-2.5" aria-label="Progreso del análisis">
              {SEQUENCE_STEPS.map((step, index) => {
                const done = index < currentStepIdx;
                const active = index === currentStepIdx;
                return (
                  <li
                    key={step.key}
                    className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm transition-colors ${
                      active
                        ? 'bg-[#EFF4FF] font-semibold text-[#1E3A8A] dark:bg-[#1E3A8A]/40 dark:text-[#BFDBFE]'
                        : done
                          ? 'bg-[#FAF8F4] font-medium text-[#166534] dark:bg-[#121316] dark:text-[#4ADE80]'
                          : 'bg-[#FAF8F4]/60 text-[#6B7280] dark:bg-[#121316]/60 dark:text-[#9CA3AF]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {done ? (
                        <Check className="h-4 w-4 text-[#166534] dark:text-[#4ADE80]" aria-hidden="true" />
                      ) : active ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-[#D1D5DB] dark:bg-[#4B5563]" aria-hidden="true" />
                      )}
                      {step.label}
                    </span>
                    <span className="text-xs tabular-nums">
                      {done ? 'Listo' : active ? 'Ahora' : 'Pendiente'}
                    </span>
                  </li>
                );
              })}
            </ol>

            <p className="mt-6 text-xs leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              Podés cerrar la aplicación sin perder el trabajo: el procesamiento continúa en el servidor.
            </p>

            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#1A1B1E]/15 bg-white px-4 text-sm font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
            >
              Volver a Mi Biblioteca mientras termina
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
