import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  ExternalLink,
  History,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type {
  AccionPropuesta,
  ConversacionAsistente,
  MensajeAsistente,
  PreferenciaAsistente,
  Recurso,
  UserProfile,
} from '../shared/types';
import { ResourceMedia } from '../components/ResourceMedia';

interface AssistantPageProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

const DRAFTS_KEY_PREFIX = 'bi_assistant_drafts_v1_';

const GENERAL_SUGGESTIONS = [
  'Ayudame a encontrar un reel',
  'Relacioná ideas de mi biblioteca',
  '¿Qué me recomendás mirar?',
];

const REEL_SUGGESTIONS = [
  '¿Cómo funciona?',
  '¿Cómo lo aplico?',
  '¿Con qué otros reels se relaciona?',
];

function formatSeconds(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const AssistantPage: React.FC<AssistantPageProps> = ({ user, onNavigate }) => {
  const [initialRecursoId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('recursoId')
  );
  const [initialPrefillQuery] = useState<string>(
    () => new URLSearchParams(window.location.search).get('q') || ''
  );

  const [conversaciones, setConversaciones] = useState<ConversacionAsistente[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<MensajeAsistente[]>([]);
  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [contextRecursoId, setContextRecursoId] = useState<string | null>(initialRecursoId);

  const [draft, setDraft] = useState<string>(initialPrefillQuery);
  const [streamingText, setStreamingText] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);

  // Mobile history drawer & reel picker & preferences panel
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [showReelPicker, setShowReelPicker] = useState(false);
  const [showPrefsModal, setShowPrefsModal] = useState(false);

  // Preferences state
  const [preferencias, setPreferencias] = useState<PreferenciaAsistente[]>([]);
  const [editingPrefId, setEditingPrefId] = useState<string | null>(null);
  const [editingPrefValue, setEditingPrefValue] = useState('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const draftStorageKey = `${DRAFTS_KEY_PREFIX}${user.id}`;

  const saveDraftForConv = useCallback(
    (convKey: string, value: string) => {
      try {
        const raw = window.sessionStorage.getItem(draftStorageKey);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        map[convKey] = value;
        window.sessionStorage.setItem(draftStorageKey, JSON.stringify(map));
      } catch {
        // ignore storage error
      }
    },
    [draftStorageKey]
  );

  const loadDraftForConv = useCallback(
    (convKey: string): string => {
      try {
        const raw = window.sessionStorage.getItem(draftStorageKey);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        return map[convKey] || '';
      } catch {
        return '';
      }
    },
    [draftStorageKey]
  );

  // Initial load: conversaciones + recursos + optional ?recursoId initialization (runs once per mount)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [convs, recResp] = await Promise.all([
          apiClient.listConversaciones().catch(() => [] as ConversacionAsistente[]),
          apiClient.listRecursos().catch(() => ({ recursos: [] as Recurso[] })),
        ]);

        if (cancelled) return;
        setRecursos(recResp.recursos);

        if (initialRecursoId) {
          const existingConv = convs.find((c) => c.recurso_contexto_id === initialRecursoId);
          if (existingConv) {
            setConversaciones(convs);
            setActiveConvId(existingConv.id);
            setContextRecursoId(initialRecursoId);
            const msgs = await apiClient.listMensajes(existingConv.id).catch(() => []);
            if (!cancelled) setMensajes(msgs);
            if (!initialPrefillQuery) {
              setDraft(loadDraftForConv(existingConv.id));
            }
          } else {
            const created = await apiClient
              .createConversacion(initialRecursoId)
              .catch(() => null);
            if (!cancelled && created) {
              setConversaciones([created, ...convs]);
              setActiveConvId(created.id);
              setContextRecursoId(initialRecursoId);
              setMensajes([]);
            } else {
              setConversaciones(convs);
            }
          }
        } else if (convs.length > 0 && !initialPrefillQuery) {
          setConversaciones(convs);
          setActiveConvId(convs[0].id);
          setContextRecursoId(convs[0].recurso_contexto_id);
          const msgs = await apiClient.listMensajes(convs[0].id).catch(() => []);
          if (!cancelled) setMensajes(msgs);
          setDraft(loadDraftForConv(convs[0].id));
        } else {
          setConversaciones(convs);
          if (!initialPrefillQuery) {
            setDraft(loadDraftForConv('new'));
          }
        }
      } finally {
        if (!cancelled) setLoadingInit(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialRecursoId, initialPrefillQuery, loadDraftForConv]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    saveDraftForConv(activeConvId || 'new', val);
  };

  const selectConversation = async (conv: ConversacionAsistente) => {
    setActiveConvId(conv.id);
    setContextRecursoId(conv.recurso_contexto_id);
    setShowHistoryMobile(false);
    setErrorMsg(null);
    setDraft(loadDraftForConv(conv.id));
    try {
      const msgs = await apiClient.listMensajes(conv.id);
      setMensajes(msgs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos cargar esta conversación.');
    }
  };

  const handleNewConversation = () => {
    setActiveConvId(null);
    setContextRecursoId(null);
    setMensajes([]);
    setErrorMsg(null);
    setLastFailedText(null);
    setShowHistoryMobile(false);
    setDraft(loadDraftForConv('new'));
    window.history.replaceState({}, '', '/asistente');
  };

  const handleSendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? draft).trim();
    if (!clean || sending) return;

    setSending(true);
    setErrorMsg(null);
    setLastFailedText(null);
    setStreamingText('');

    let convId = activeConvId;
    const tempUserMsg: MensajeAsistente = {
      id: `temp-u-${Date.now()}`,
      conversacion_id: convId || 'pending',
      rol: 'user',
      texto: clean,
      recurso_contexto_id: contextRecursoId,
      referencias: [],
      acciones_propuestas: [],
      created_at: new Date().toISOString(),
    };

    setMensajes((prev) => [...prev, tempUserMsg]);
    if (!textOverride) {
      setDraft('');
      saveDraftForConv(convId || 'new', '');
    }

    try {
      if (!convId) {
        const createdConv = await apiClient.createConversacion(contextRecursoId);
        convId = createdConv.id;
        setActiveConvId(convId);
        setConversaciones((prev) => [createdConv, ...prev]);
      }

      const assistantReply = await apiClient.sendMensaje(
        convId,
        {
          texto: clean,
          recurso_contexto_id: contextRecursoId,
          idempotency_key: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        },
        (partial) => setStreamingText(partial)
      );

      setStreamingText('');
      setMensajes((prev) => [...prev, assistantReply]);
      const refreshedConvs = await apiClient.listConversaciones().catch(() => null);
      if (refreshedConvs) setConversaciones(refreshedConvs);
    } catch (err) {
      setStreamingText('');
      setMensajes((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
      setLastFailedText(clean);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos conectar con el asistente. Podés reintentar sin perder tu mensaje.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleApplyAction = async (accion: AccionPropuesta) => {
    if (!activeConvId) return;
    setBusyActionId(accion.id);
    try {
      const updated = await apiClient.applyAccionPropuesta(activeConvId, accion.id);
      setMensajes((prev) =>
        prev.map((m) => ({
          ...m,
          acciones_propuestas: m.acciones_propuestas.map((a) =>
            a.id === updated.id ? updated : a
          ),
        }))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos aplicar el cambio.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleUndoAction = async (accion: AccionPropuesta) => {
    if (!activeConvId) return;
    setBusyActionId(accion.id);
    try {
      const updated = await apiClient.undoAccionPropuesta(activeConvId, accion.id);
      setMensajes((prev) =>
        prev.map((m) => ({
          ...m,
          acciones_propuestas: m.acciones_propuestas.map((a) =>
            a.id === updated.id ? updated : a
          ),
        }))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos deshacer el cambio.');
    } finally {
      setBusyActionId(null);
    }
  };

  const openPreferences = async () => {
    setShowPrefsModal(true);
    try {
      const list = await apiClient.listPreferencias();
      setPreferencias(list);
    } catch {
      setPreferencias([]);
    }
  };

  const handleSavePreference = async (id: string) => {
    if (!editingPrefValue.trim()) return;
    const updated = await apiClient.updatePreferencia(id, editingPrefValue);
    setPreferencias((prev) => prev.map((p) => (p.id === id ? updated : p)));
    setEditingPrefId(null);
  };

  const handleDeletePreference = async (id: string) => {
    await apiClient.deletePreferencia(id);
    setPreferencias((prev) => prev.filter((p) => p.id !== id));
  };

  const contextRecurso = contextRecursoId
    ? recursos.find((r) => r.id === contextRecursoId) || null
    : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Desktop Conversation History Sidebar */}
      <aside className="hidden lg:col-span-4 lg:block">
        <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-4 dark:border-white/10 dark:bg-[#1A1C21]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
              Conversaciones
            </h2>
            <button
              type="button"
              onClick={handleNewConversation}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Nueva conversación
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            {conversaciones.length === 0 ? (
              <p className="py-4 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                Todavía no iniciaste conversaciones con tu biblioteca.
              </p>
            ) : (
              conversaciones.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => selectConversation(conv)}
                  className={`flex w-full flex-col rounded-xl px-3 py-2.5 text-left transition-colors ${
                    activeConvId === conv.id
                      ? 'bg-[#EFF4FF] text-[#1D4ED8] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]'
                      : 'text-[#1A1B1E] hover:bg-[#FAF8F4] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]'
                  }`}
                >
                  <span className="truncate text-xs font-semibold">{conv.titulo}</span>
                  <span className="mt-0.5 text-[11px] text-[#52565E] dark:text-[#A1A7B3]">
                    {conv.recurso_contexto_id ? 'Sobre un reel específico' : 'Biblioteca completa'}
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="mt-4 border-t border-[#1A1B1E]/8 pt-3 dark:border-white/10">
            <button
              type="button"
              onClick={openPreferences}
              className="inline-flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold text-[#52565E] hover:bg-[#FAF8F4] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:bg-[#24272E] dark:hover:text-[#F4F2ED]"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Preferencias recordadas
              </span>
              <span>→</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Assistant Conversation Column */}
      <section className="lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED]">
              Asistente Personal
            </h1>
            <p className="mt-0.5 text-xs text-[#52565E] dark:text-[#A1A7B3]">
              Consultá, relacioná y organizá únicamente lo que guardaste en tu biblioteca.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setShowHistoryMobile((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3 text-xs font-semibold text-[#1A1B1E] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED]"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Historial
            </button>
            <button
              type="button"
              onClick={openPreferences}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3 text-xs font-semibold text-[#1A1B1E] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Preferencias
            </button>
            <button
              type="button"
              onClick={handleNewConversation}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Nueva
            </button>
          </div>
        </div>

        {/* Mobile History Drawer */}
        {showHistoryMobile && (
          <div className="mt-4 rounded-2xl border border-[#1A1B1E]/10 bg-white p-3 dark:border-white/10 dark:bg-[#1A1C21] lg:hidden">
            <div className="space-y-1">
              {conversaciones.length === 0 ? (
                <p className="text-xs text-[#52565E] dark:text-[#A1A7B3]">
                  Sin conversaciones previas.
                </p>
              ) : (
                conversaciones.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => selectConversation(conv)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1A1B1E] hover:bg-[#FAF8F4] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
                  >
                    <span className="truncate">{conv.titulo}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Active Reel Context Card (when conversing about a specific reel) */}
        {contextRecurso && (
          <div className="mt-5 overflow-hidden rounded-2xl border border-[#1D4ED8]/25 bg-white dark:border-[#60A5FA]/30 dark:bg-[#1A1C21]">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
              <div className="w-full shrink-0 overflow-hidden rounded-xl sm:w-28">
                <ResourceMedia
                  thumbnailUrl={contextRecurso.thumbnail_url}
                  titulo={contextRecurso.titulo}
                  plataforma={contextRecurso.plataforma}
                  tema={contextRecurso.tema}
                  aspectClass="aspect-[4/3]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                  Conversando sobre este reel
                </p>
                <p className="mt-0.5 truncate font-display text-base font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                  {contextRecurso.titulo}
                </p>
                {contextRecurso.estado_analisis !== 'guardado' && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#92400E] dark:text-[#FBBF24]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Análisis audiovisual pendiente: respuestas limitadas a metadatos recibidos.
                  </p>
                )}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {REEL_SUGGESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSendMessage(prompt)}
                      className="min-h-[34px] rounded-lg border border-[#1A1B1E]/12 bg-[#FAF8F4] px-2.5 text-xs font-medium text-[#1A1B1E] hover:border-[#1D4ED8] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-row gap-2 sm:flex-col">
                <button
                  type="button"
                  onClick={() => setShowReelPicker(true)}
                  className="min-h-[36px] rounded-lg border border-[#1A1B1E]/15 px-3 text-xs font-semibold text-[#1A1B1E] dark:border-white/15 dark:text-[#F4F2ED]"
                >
                  Cambiar
                </button>
                <button
                  type="button"
                  onClick={() => setContextRecursoId(null)}
                  className="min-h-[36px] rounded-lg border border-[#1A1B1E]/15 px-3 text-xs font-medium text-[#52565E] dark:border-white/15 dark:text-[#A1A7B3]"
                >
                  Quitar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Chat Thread */}
        <div className="mt-5 rounded-3xl border border-[#1A1B1E]/10 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-[#1A1C21]">
          {loadingInit ? (
            <div className="py-12 text-center text-sm text-[#52565E] dark:text-[#A1A7B3]">
              Cargando conversación...
            </div>
          ) : mensajes.length === 0 && !streamingText ? (
            <div className="py-6 text-center sm:py-10">
              <Sparkles className="mx-auto h-7 w-7 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-xl font-semibold text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-2xl">
                ¿Qué querés encontrar o resolver con lo que guardaste?
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                Podés pedirme buscar un reel olvidado, conectar ideas entre distintas temáticas o proponer colecciones.
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {GENERAL_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleSendMessage(s)}
                    className="min-h-[40px] rounded-xl border border-[#1A1B1E]/12 bg-[#FAF8F4] px-3.5 text-xs font-medium text-[#1A1B1E] transition-colors hover:border-[#1D4ED8] hover:bg-[#EFF4FF] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED] dark:hover:bg-[#1E3A8A]/40"
                  >
                    {s}
                  </button>
                ))}
                {!contextRecurso && recursos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowReelPicker(true)}
                    className="min-h-[40px] rounded-xl border border-dashed border-[#1D4ED8]/40 px-3.5 text-xs font-semibold text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:text-[#60A5FA]"
                  >
                    Elegir un reel como contexto
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6" aria-live="polite">
              {mensajes.map((msg) => (
                <div
                  key={msg.id}
                  className={msg.rol === 'user' ? 'flex justify-end' : 'space-y-3'}
                >
                  {msg.rol === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#1D4ED8] px-4 py-3 text-sm text-white">
                      {msg.texto}
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-[#1A1B1E]/8 bg-[#FAF8F4] p-4 dark:border-white/10 dark:bg-[#121316]">
                      <p className="text-sm leading-relaxed text-[#1A1B1E] dark:text-[#F4F2ED]">
                        {msg.texto}
                      </p>

                      {/* Unanalyzed reel explicit warning */}
                      {msg.secciones?.advertencia_no_analizado && (
                        <div className="flex items-start gap-2 rounded-xl border border-[#D97706]/30 bg-[#FEF3C7] p-3 text-xs text-[#92400E] dark:border-[#FBBF24]/30 dark:bg-[#451A03] dark:text-[#FDE68A]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{msg.secciones.advertencia_no_analizado}</span>
                        </div>
                      )}

                      {/* Explicit separation: Contenido del reel / Relación / Sugerencia práctica */}
                      {msg.secciones?.contenido_reel && (
                        <div className="rounded-xl bg-white p-3 text-xs dark:bg-[#1A1C21]">
                          <p className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                            Contenido del reel
                          </p>
                          <p className="mt-1 leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                            {msg.secciones.contenido_reel}
                          </p>
                        </div>
                      )}

                      {msg.secciones?.relacion && (
                        <div className="rounded-xl bg-white p-3 text-xs dark:bg-[#1A1C21]">
                          <p className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                            Relación en tu biblioteca
                          </p>
                          <p className="mt-1 leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                            {msg.secciones.relacion}
                          </p>
                        </div>
                      )}

                      {msg.secciones?.sugerencia_practica && (
                        <div className="rounded-xl bg-white p-3 text-xs dark:bg-[#1A1C21]">
                          <p className="font-semibold text-[#166534] dark:text-[#4ADE80]">
                            Sugerencia práctica
                          </p>
                          <p className="mt-1 leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                            {msg.secciones.sugerencia_practica}
                          </p>
                        </div>
                      )}

                      {/* Cited Library References */}
                      {msg.referencias && msg.referencias.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#52565E] dark:text-[#A1A7B3]">
                            Referencias de tu biblioteca
                          </p>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {msg.referencias.map((ref) => (
                              <div
                                key={`${ref.recurso_id}-${ref.marca_tiempo_segundos ?? 'na'}`}
                                className="flex flex-col justify-between rounded-xl border border-[#1A1B1E]/10 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#1A1C21]"
                              >
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(`/recursos/${ref.recurso_id}`)}
                                    className="text-left font-display text-sm font-semibold text-[#1A1B1E] hover:text-[#1D4ED8] dark:text-[#F4F2ED] dark:hover:text-[#60A5FA]"
                                  >
                                    {ref.titulo}
                                  </button>
                                  <p className="mt-1 line-clamp-2 text-[#52565E] dark:text-[#A1A7B3]">
                                    {ref.fragmento}
                                  </p>
                                </div>
                                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#1A1B1E]/8 pt-2 dark:border-white/10">
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(`/recursos/${ref.recurso_id}`)}
                                    className="font-semibold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
                                  >
                                    Abrir ficha →
                                  </button>
                                  <div className="flex items-center gap-2 text-[11px] text-[#52565E] dark:text-[#A1A7B3]">
                                    {ref.marca_tiempo_segundos !== null &&
                                      ref.marca_tiempo_segundos !== undefined && (
                                        <span className="font-mono font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                                          {formatSeconds(ref.marca_tiempo_segundos)}
                                        </span>
                                      )}
                                    {ref.url_original && (
                                      <a
                                        href={ref.url_original}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 hover:underline"
                                      >
                                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                        Fuente
                                      </a>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Proposed Reversible Actions */}
                      {msg.acciones_propuestas && msg.acciones_propuestas.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {msg.acciones_propuestas.map((accion) => (
                            <div
                              key={accion.id}
                              className="rounded-xl border border-[#1D4ED8]/25 bg-white p-3.5 text-xs dark:border-[#60A5FA]/30 dark:bg-[#1A1C21]"
                            >
                              <p className="font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                                Cambio propuesto en tu biblioteca
                              </p>
                              <p className="mt-1 text-[#52565E] dark:text-[#A1A7B3]">
                                {accion.resumen}
                              </p>
                              {accion.recursos_afectados.length > 0 && (
                                <p className="mt-1.5 text-[11px] text-[#52565E] dark:text-[#A1A7B3]">
                                  Afecta:{' '}
                                  {accion.recursos_afectados.map((r) => r.titulo).join(' · ')}
                                </p>
                              )}
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                {accion.estado === 'propuesta' && (
                                  <button
                                    type="button"
                                    disabled={busyActionId === accion.id}
                                    onClick={() => handleApplyAction(accion)}
                                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    {busyActionId === accion.id ? 'Aplicando...' : 'Aplicar'}
                                  </button>
                                )}
                                {accion.estado === 'aplicada' && (
                                  <>
                                    <span className="inline-flex items-center gap-1 font-semibold text-[#166534] dark:text-[#4ADE80]">
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                      Hecho
                                    </span>
                                    {accion.reversible && (
                                      <button
                                        type="button"
                                        disabled={busyActionId === accion.id}
                                        onClick={() => handleUndoAction(accion)}
                                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#1A1B1E]/15 px-3 font-medium text-[#52565E] hover:text-[#1A1B1E] dark:border-white/15 dark:text-[#A1A7B3]"
                                      >
                                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                        Deshacer
                                      </button>
                                    )}
                                  </>
                                )}
                                {accion.estado === 'deshecha' && (
                                  <span className="text-[11px] font-medium text-[#52565E] dark:text-[#A1A7B3]">
                                    Cambio revertido
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Progressive streaming bubble */}
              {sending && (
                <div className="rounded-2xl border border-[#1A1B1E]/8 bg-[#FAF8F4] p-4 dark:border-white/10 dark:bg-[#121316]">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Consultando tu biblioteca...
                  </div>
                  {streamingText && (
                    <p className="mt-2 text-sm leading-relaxed text-[#1A1B1E] dark:text-[#F4F2ED]">
                      {streamingText}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
            >
              <span>{errorMsg}</span>
              {lastFailedText && (
                <button
                  type="button"
                  onClick={() => handleSendMessage(lastFailedText)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white px-3 font-semibold text-[#991B1B] dark:bg-[#1A1C21] dark:text-[#FECACA]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reintentar
                </button>
              )}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="mt-5 border-t border-[#1A1B1E]/8 pt-4 dark:border-white/10"
          >
            <label htmlFor="assistant-input" className="sr-only">
              Escribí tu pregunta para el asistente
            </label>
            <div className="flex items-end gap-2">
              <textarea
                id="assistant-input"
                rows={2}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={
                  contextRecurso
                    ? `Preguntá sobre «${contextRecurso.titulo.slice(0, 42)}»...`
                    : 'Preguntá por un reel, tema o idea de tu biblioteca...'
                }
                className="min-h-[48px] flex-1 resize-none rounded-2xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-4 py-3 text-sm text-[#1A1B1E] placeholder:text-[#6B7280] focus:border-[#1D4ED8] focus:outline-none dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED] dark:placeholder:text-[#9CA3AF] dark:focus:border-[#60A5FA]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Enviar mensaje"
                className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-2xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Reel Picker Modal */}
      {showReelPicker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Elegir reel de contexto"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                Elegir un reel para conversar
              </h2>
              <button
                type="button"
                onClick={() => setShowReelPicker(false)}
                aria-label="Cerrar selector"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#52565E] dark:text-[#A1A7B3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 space-y-2">
              {recursos.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setContextRecursoId(r.id);
                    setShowReelPicker(false);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#1A1B1E]/10 bg-[#FAF8F4] p-3 text-left text-xs hover:border-[#1D4ED8] dark:border-white/10 dark:bg-[#121316]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                      {r.titulo}
                    </p>
                    <p className="mt-0.5 text-[#52565E] dark:text-[#A1A7B3]">
                      {r.tema} · {r.estado_analisis === 'guardado' ? 'Analizado' : 'Pendiente'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Remembered Preferences Drawer/Modal (separate from chat history) */}
      {showPrefsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Preferencias recordadas por el asistente"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                Preferencias recordadas
              </h2>
              <button
                type="button"
                onClick={() => setShowPrefsModal(false)}
                aria-label="Cerrar preferencias"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#52565E] dark:text-[#A1A7B3]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#52565E] dark:text-[#A1A7B3]">
              Podés revisar, corregir o borrar lo que el asistente recuerda sobre tus proyectos y estilo.
            </p>

            <div className="mt-4 space-y-3">
              {preferencias.length === 0 ? (
                <p className="rounded-xl bg-[#FAF8F4] p-4 text-xs text-[#52565E] dark:bg-[#121316] dark:text-[#A1A7B3]">
                  Todavía no hay preferencias guardadas para tu cuenta.
                </p>
              ) : (
                preferencias.map((pref) => (
                  <div
                    key={pref.id}
                    className="rounded-xl border border-[#1A1B1E]/10 bg-[#FAF8F4] p-3.5 text-xs dark:border-white/10 dark:bg-[#121316]"
                  >
                    <p className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">{pref.clave}</p>
                    {editingPrefId === pref.id ? (
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          value={editingPrefValue}
                          onChange={(e) => setEditingPrefValue(e.target.value)}
                          className="min-h-[38px] flex-1 rounded-lg border border-[#1A1B1E]/15 bg-white px-2.5 text-xs text-[#1A1B1E] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSavePreference(pref.id)}
                          className="min-h-[38px] rounded-lg bg-[#1D4ED8] px-3 font-semibold text-white"
                        >
                          Guardar
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1 text-[#1A1B1E] dark:text-[#F4F2ED]">{pref.valor}</p>
                    )}

                    <div className="mt-2.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPrefId(pref.id);
                          setEditingPrefValue(pref.valor);
                        }}
                        className="font-semibold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreference(pref.id)}
                        className="inline-flex items-center gap-1 font-medium text-[#991B1B] hover:underline dark:text-[#F87171]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Borrar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
