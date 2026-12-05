import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  LogOut,
  MessageSquareText,
  RotateCcw,
  Share2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Recurso, UserProfile } from '../shared/types';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ActualizarAppButton } from '../components/ActualizarAppButton';
import { listOfflineSharesForAccount, removeOfflineShare } from '../services/offlineQueue';
import { clearPendingShare } from '../services/pendingShare';

interface ProfilePageProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
  onLoggedOut: () => void;
  onSwitchAccount: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  onNavigate,
  onLoggedOut,
  onSwitchAccount,
}) => {
  const { isInstalled, isInstallable, isInstallingPending, isIOS, install } = usePWAInstall();
  const [archived, setArchived] = useState<Recurso[]>([]);
  const [shareText, setShareText] = useState('');
  const [shareTitle, setShareTitle] = useState('');
  const [sendingShare, setSendingShare] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    apiClient
      .listRecursos({ archivados: true })
      .then((data) => setArchived(data.recursos.filter((r) => r.archivado)))
      .catch(() => {});
  }, []);

  const handleSimulateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareError(null);
    setSendingShare(true);
    try {
      const ingesta = await apiClient.createIngesta({
        url: shareText,
        title: shareTitle || undefined,
        text: shareText,
        origen: 'share_target',
      });
      onNavigate(`/recibir?ingestaId=${encodeURIComponent(ingesta.id)}`);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'No pudimos recibir ese enlace.');
    } finally {
      setSendingShare(false);
    }
  };

  const handleUnarchive = async (id: string) => {
    await apiClient.updateRecurso(id, { archivado: false });
    setArchived((prev) => prev.filter((r) => r.id !== id));
  };

  const handleResetDemo = async () => {
    setResetBusy(true);
    try {
      await apiClient.resetDemo();
      setResetDone(true);
      window.setTimeout(() => setResetDone(false), 3000);
    } finally {
      setResetBusy(false);
    }
  };

  const handleLogout = async () => {
    await apiClient.logout();
    onLoggedOut();
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-4xl">
            Perfil
          </h1>
          <p className="mt-1 text-sm text-[#52565E] dark:text-[#A1A7B3]">
            Tu espacio privado, apariencia, instalación PWA y prueba del menú Compartir.
          </p>
        </div>
        <ThemeToggleButton />
      </div>

      <ActualizarAppButton />

      {/* Account & Isolation Card */}
      <section className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {user.es_demo ? 'Modo demostración aislado' : 'Biblioteca personal privada'}
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED]">
              {user.nombre}
            </h2>
            <p className="text-sm text-[#52565E] dark:text-[#A1A7B3]">
              {user.email} · {user.workspace_nombre}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {user.es_demo && (
              <button
                type="button"
                onClick={onSwitchAccount}
                className="min-h-[44px] rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                Crear mi cuenta real
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-4 text-xs font-semibold text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>

        {user.es_demo && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FAF8F4] p-4 dark:bg-[#121316]">
            <p className="text-xs leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              Estás explorando datos de ejemplo separados de producción. Podés restablecerlos cuando quieras.
            </p>
            <button
              type="button"
              onClick={handleResetDemo}
              disabled={resetBusy}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1A1B1E]/15 bg-white px-3.5 text-xs font-semibold text-[#1A1B1E] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {resetDone ? 'Ejemplos restaurados' : resetBusy ? 'Restaurando...' : 'Restaurar ejemplos'}
            </button>
          </div>
        )}
      </section>

      {/* Assistant Shortcut */}
      <section className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
              Asistente Personal de Biblioteca
            </h2>
            <p className="mt-1 text-xs text-[#52565E] dark:text-[#A1A7B3]">
              Revisá tu historial de conversaciones o editá las preferencias recordadas por el asistente.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/asistente')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <MessageSquareText className="h-4 w-4" aria-hidden="true" />
            Abrir Asistente
          </button>
        </div>
      </section>

      {/* PWA Install Status */}
      <section className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
        <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
          Instalación y menú Compartir
        </h2>
        {isInstalled ? (
          <div className="mt-3 flex items-center gap-2 text-sm font-medium text-[#166534] dark:text-[#4ADE80]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {isIOS
              ? 'Aplicación abierta desde tu pantalla de inicio. Nota: el destino directo en Compartir del sistema aplica al MVP en Android.'
              : 'Aplicación instalada en modo independiente. Lista para recibir reels desde el menú Compartir en Android.'}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-[#52565E] dark:text-[#A1A7B3]">
              {isInstallingPending
                ? 'Instalación iniciada: aguardando confirmación del sistema.'
                : 'Instalá Biblioteca Inteligente en Android (MVP) para recibir reels directo desde Instagram, TikTok o YouTube.'}
            </p>
            {isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-xs font-semibold text-white"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Instalar ahora
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/instalar')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white px-4 text-xs font-semibold text-[#1A1B1E] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
              >
                Ver guía de instalación
              </button>
            )}
          </div>
        )}
      </section>

      {/* Share Target Verification Tool */}
      <section
        id="probar-compartir"
        className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
          <Share2 className="h-4 w-4" aria-hidden="true" />
          Prueba de recepción (Web Share Target)
        </div>
        <h2 className="mt-1 font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
          Simular envío desde Compartir
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
          Podés pegar exactamente el texto que envía Instagram (incluyendo parámetros de seguimiento) para comprobar la normalización, el envío al backend y la detección de duplicados.
        </p>

        <form onSubmit={handleSimulateShare} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="share-sim-title"
              className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
            >
              Título opcional (campo title)
            </label>
            <input
              id="share-sim-title"
              type="text"
              value={shareTitle}
              onChange={(e) => setShareTitle(e.target.value)}
              placeholder="Ej. Masa de pizza napolitana"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED]"
            />
          </div>
          <div>
            <label
              htmlFor="share-sim-text"
              className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
            >
              Texto o enlace compartido (campo text/url)
            </label>
            <textarea
              id="share-sim-text"
              rows={2}
              required
              value={shareText}
              onChange={(e) => setShareText(e.target.value)}
              placeholder="Ej. Mirá esta receta de pizza https://www.instagram.com/reel/DemoPizza24h/?igsh=abc"
              className="mt-1 w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] p-3 text-sm text-[#1A1B1E] dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED]"
            />
          </div>

          {shareError && (
            <p
              role="alert"
              className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
            >
              {shareError}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={sendingShare}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {sendingShare ? 'Enviando...' : 'Enviar a recepción'}
            </button>
            <button
              type="button"
              onClick={() =>
                setShareText(
                  'Mirá este reel de decoración https://www.instagram.com/reel/DemoPruebaHogar99/?igsh=xyz123'
                )
              }
              className="min-h-[44px] rounded-xl border border-[#1A1B1E]/15 px-3.5 text-xs font-medium text-[#52565E] hover:text-[#1A1B1E] dark:border-white/15 dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]"
            >
              Usar ejemplo con texto + Instagram
            </button>
          </div>
        </form>
      </section>

      {/* Archived items recovery */}
      {archived.length > 0 && (
        <section className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
            <Archive className="h-4 w-4 text-[#52565E] dark:text-[#A1A7B3]" aria-hidden="true" />
            Archivados ({archived.length})
          </div>
          <ul className="mt-3 divide-y divide-[#1A1B1E]/8 dark:divide-white/10">
            {archived.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#1A1B1E] dark:text-[#F4F2ED]">
                    {item.titulo}
                  </p>
                  <p className="text-xs text-[#52565E] dark:text-[#A1A7B3]">{item.tema}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleUnarchive(item.id)}
                  className="min-h-[40px] shrink-0 rounded-xl border border-[#1A1B1E]/15 px-3 text-xs font-semibold text-[#1D4ED8] dark:border-white/15 dark:text-[#60A5FA]"
                >
                  Restaurar
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Privacy, Terms & Account Deletion Links */}
      <section className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
        <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
          Privacidad y datos
        </h2>
        <div className="mt-3 flex flex-col divide-y divide-[#1A1B1E]/8 text-sm dark:divide-white/10">
          <button
            type="button"
            onClick={() => onNavigate('/privacidad')}
            className="flex min-h-[46px] items-center justify-between text-left font-medium text-[#1A1B1E] hover:text-[#1D4ED8] dark:text-[#F4F2ED] dark:hover:text-[#60A5FA]"
          >
            Política de privacidad
            <span className="text-xs text-[#52565E] dark:text-[#A1A7B3]">→</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/terminos')}
            className="flex min-h-[46px] items-center justify-between text-left font-medium text-[#1A1B1E] hover:text-[#1D4ED8] dark:text-[#F4F2ED] dark:hover:text-[#60A5FA]"
          >
            Términos de uso
            <span className="text-xs text-[#52565E] dark:text-[#A1A7B3]">→</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/eliminar-cuenta')}
            className="flex min-h-[46px] items-center justify-between text-left font-medium text-[#991B1B] dark:text-[#F87171]"
          >
            <span className="inline-flex items-center gap-2">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Eliminar cuenta y todos mis datos
            </span>
            <span className="text-xs">→</span>
          </button>
        </div>
      </section>
    </div>
  );
};

export const LegalPage: React.FC<{
  kind: 'privacidad' | 'terminos' | 'eliminar-cuenta';
  user: UserProfile | null;
  onNavigate: (path: string) => void;
  onDeleted: () => void;
}> = ({ kind, user, onNavigate, onDeleted }) => {
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletionRequested, setDeletionRequested] = useState(false);
  const [deletionMessage, setDeletionMessage] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      setErr('Escribí exactamente tu correo electrónico para confirmar.');
      return;
    }
    setDeleting(true);
    try {
      const respuesta = await apiClient.deleteAccount(confirmEmail.trim(), deletePassword);
      setDeletionMessage(respuesta.mensaje || 'Solicitud recibida. Tu acceso quedó bloqueado mientras se gestiona la eliminación.');
      for (const pendiente of listOfflineSharesForAccount(user.id)) removeOfflineShare(pendiente.id);
      clearPendingShare();
      setDeletePassword('');
      setDeletionRequested(true);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'No pudimos eliminar la cuenta.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] px-4 py-10 text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED]">
      <div className="mx-auto max-w-2xl rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-8 dark:border-white/10 dark:bg-[#1A1C21]">
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate(user ? '/perfil' : '/instalar')}
            className="min-h-[44px] text-xs font-semibold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
          >
            ← Volver
          </button>
          <ThemeToggleButton compact />
        </div>

        {kind === 'privacidad' && (
          <>
            <h1 className="font-display text-3xl font-bold">Política de privacidad</h1>
            <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              <p>
                QuantumHive presta Biblioteca Inteligente. Guardamos el correo y nombre de tu cuenta, enlaces compartidos, videos MP4 cuando se pueden descargar, sus metadatos, transcripciones, fichas y conversaciones del asistente. Tu biblioteca es privada y requiere autenticación.
              </p>
              <p>
                Neon procesa la identidad, base de datos y archivos en EE. UU.; Cloudflare sirve la aplicación y comunica con el backend. Alibaba Model Studio procesa los videos y el contexto enviado al asistente en Singapur para generar sus respuestas. No vendemos tus datos ni incorporamos publicidad.
              </p>
              <p>
                Las respuestas privadas de la API nunca se almacenan en la caché pública del Service Worker.
              </p>
              <p>Los servicios pueden registrar información técnica de solicitudes, errores y seguridad. Conservamos la biblioteca y los archivos mientras mantengas la cuenta; por ahora no prometemos un borrado automático por antigüedad. La información enviada a los proveedores queda sujeta también a sus condiciones de tratamiento y retención.</p>
              <p>Podés solicitar la eliminación de tu cuenta y datos desde <a className="underline" href="/eliminar-cuenta">Eliminar cuenta</a>. Las solicitudes pueden requerir gestión administrativa de la identidad. Los contadores técnicos de IA se retienen un máximo de 24 horas para evitar abuso del cupo. Se conserva un comprobante técnico mínimo de eliminación para impedir la recreación de datos con sesiones antiguas.</p>
            </div>
          </>
        )}

        {kind === 'terminos' && (
          <>
            <h1 className="font-display text-3xl font-bold">Términos de uso</h1>
            <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              <p>
                Biblioteca Inteligente es una herramienta de organización personal. Cada usuario es responsable de los enlaces que guarda y debe respetar los derechos de autor de los creadores originales; cada ficha conserva el enlace directo a la fuente original.
              </p>
              <p>
                Las plataformas externas pueden restringir el acceso automatizado a contenido privado; en esos casos conservamos tu enlace original sin pérdida de información.
              </p>
              <p>La versión actual es gratuita y no tiene compras habilitadas. Análisis y chat comparten un cupo global de 45 solicitudes de IA por ventana móvil de 24 horas; puede haber esperas. Se admiten hasta 50 enlaces nuevos por usuario/día. El análisis admite videos de hasta 3 minutos y el transporte actual requiere una versión de aproximadamente 7 MB; archivos mayores pueden conservarse sin analizar.</p>
              <p>Los resúmenes y transcripciones generados por IA pueden contener errores. No están destinados a decisiones médicas, legales, financieras ni de seguridad. El servicio depende del acceso que permitan las plataformas y de la cuota gratuita disponible del proveedor.</p>
            </div>
          </>
        )}

        {kind === 'eliminar-cuenta' && (
          <>
            <h1 className="font-display text-3xl font-bold text-[#991B1B] dark:text-[#F87171]">
              Eliminación de cuenta y datos
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              Podés iniciar desde esta página la eliminación de tu cuenta, fichas, conversaciones y videos privados. Tu acceso se bloquea al aceptar la solicitud. Tras eliminar la identidad, la limpieza de archivos respeta una espera mínima de 15 minutos y repite verificaciones durante 24 horas para cubrir operaciones en curso. Se conserva un comprobante técnico mínimo para impedir la recreación de datos con sesiones antiguas.
            </p>
            {deletionRequested ? (
              <div role="status" className="mt-5 space-y-4 text-sm">
                <p>{deletionMessage}</p>
                <button className="min-h-[44px] underline" onClick={onDeleted}>Salir de la cuenta</button>
              </div>
            ) : !user ? (
              <div className="mt-5 rounded-2xl bg-[#FAF8F4] p-4 text-sm text-[#52565E] dark:bg-[#121316] dark:text-[#A1A7B3]">
                Iniciá sesión para verificar que sos dueño de la cuenta, luego volvé a esta página. Podés solicitar la eliminación desde un navegador, sin tener la app instalada.
                <button className="mt-3 block min-h-[44px] underline" onClick={() => onNavigate('/bienvenida?volver=eliminar-cuenta')}>Iniciar sesión</button>
              </div>
            ) : (
              <form onSubmit={handleDelete} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="delete-confirm"
                    className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
                  >
                    Confirmá escribiendo tu correo ({user.email})
                  </label>
                  <input
                    id="delete-confirm"
                    type="email"
                    required
                    value={confirmEmail}
                    onChange={(e) => setConfirmEmail(e.target.value)}
                    placeholder={user.email}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED]"
                  />
                </div>
                <div>
                  <label htmlFor="delete-password" className="block text-xs font-semibold">Contraseña actual</label>
                  <input id="delete-password" type="password" autoComplete="current-password" required={!user.es_demo} value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} className="mt-1.5 min-h-[44px] w-full rounded-xl border px-3.5 text-sm dark:bg-[#121316]" />
                </div>
                {err && (
                  <p className="text-xs font-medium text-[#991B1B] dark:text-[#F87171]">{err}</p>
                )}
                <button
                  type="submit"
                  disabled={deleting}
                  className="min-h-[48px] rounded-xl bg-[#991B1B] px-5 text-sm font-semibold text-white hover:bg-[#7F1D1D] disabled:opacity-60"
                >
                  {deleting ? 'Enviando solicitud...' : 'Solicitar eliminación permanente'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
};
