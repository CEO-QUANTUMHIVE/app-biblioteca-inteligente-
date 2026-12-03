import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Share2, Sparkles, Video } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { getPendingShare } from '../services/pendingShare';
import type { UserProfile } from '../shared/types';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ActualizarAppButton } from '../components/ActualizarAppButton';

interface OnboardingPageProps {
  user: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
  onFinishOnboarding: () => Promise<void>;
  onNavigate: (path: string) => void;
}

const DEMO_ENABLED = import.meta.env.VITE_DEMO_MODE !== 'false';

export const OnboardingPage: React.FC<OnboardingPageProps> = ({
  user,
  onAuthenticated,
  onFinishOnboarding,
  onNavigate,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const pendingShare = getPendingShare();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const authed =
        mode === 'register'
          ? await apiClient.register(email, password, nombre)
          : await apiClient.login(email, password);
      onAuthenticated(authed);
    } catch (err) {
      if (err instanceof Error && 'code' in err &&
          (err.code === 'CUENTA_CREADA_SIN_SESION' || String(err.code).includes('USER_ALREADY_EXISTS'))) setMode('login');
      setError(err instanceof Error ? err.message : 'No pudimos completar el acceso.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setLoading(true);
    try {
      const demoUser = await apiClient.loginDemo();
      onAuthenticated(demoUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos iniciar el modo ejemplo.');
    } finally {
      setLoading(false);
    }
  };

  const handleContinue = async () => {
    setError(null);
    setLoading(true);
    try {
      await onFinishOnboarding();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos terminar de preparar tu biblioteca. Probá nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] px-4 py-8 text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED] sm:px-6 md:py-14">
      <div className="mx-auto max-w-xl">
        <div className="mb-8 flex items-center justify-between gap-4">
          <span className="font-display text-lg font-bold text-[#1A1B1E] dark:text-[#F4F2ED]">
            Biblioteca Inteligente
          </span>
          <div className="flex items-center gap-2">
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={() => onNavigate('/instalar')}
              className="min-h-[44px] px-2 text-xs font-medium text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]"
            >
              Volver a instalar
            </button>
          </div>
        </div>

        <ActualizarAppButton className="mb-5" />

        {pendingShare && (
          <div
            role="status"
            className="mb-5 rounded-2xl border border-[#1D4ED8]/25 bg-[#EFF4FF] p-4 text-xs text-[#1E3A8A] dark:border-[#60A5FA]/30 dark:bg-[#1E3A8A]/35 dark:text-[#BFDBFE]"
          >
            <p className="font-semibold">Tenés un reel compartido esperando</p>
            <p className="mt-0.5 break-all">
              Apenas completes el ingreso, enviaremos este enlace automáticamente a tu biblioteca:{' '}
              {pendingShare.url || pendingShare.rawUrl || pendingShare.text}
            </p>
          </div>
        )}

        {!user ? (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-8 dark:border-white/10 dark:bg-[#1A1C21]">
            <h1 className="font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-3xl">
              Creá tu biblioteca personal
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              Cada cuenta tiene un espacio privado. Al entrar, preparamos tu biblioteca automáticamente.
            </p>

            {/* Mode switcher */}
            <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-[#F2EFE9] p-1 dark:bg-[#121316]">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-[#1A1B1E] shadow-sm dark:bg-[#24272E] dark:text-[#F4F2ED]'
                    : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
                }`}
              >
                Crear cuenta
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-[#1A1B1E] shadow-sm dark:bg-[#24272E] dark:text-[#F4F2ED]'
                    : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
                }`}
              >
                Iniciar sesión
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="onb-nombre"
                    className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
                  >
                    Tu nombre
                  </label>
                  <input
                    id="onb-nombre"
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. Lucía"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED] dark:focus:border-[#60A5FA]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="onb-email"
                  className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
                >
                  Correo electrónico
                </label>
                <input
                  id="onb-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED] dark:focus:border-[#60A5FA]"
                />
              </div>

              <div>
                <label
                  htmlFor="onb-password"
                  className="block text-xs font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]"
                >
                  Contraseña
                </label>
                <input
                  id="onb-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none dark:border-white/15 dark:bg-[#121316] dark:text-[#F4F2ED] dark:focus:border-[#60A5FA]"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {loading
                  ? 'Preparando biblioteca...'
                  : mode === 'register'
                    ? 'Crear mi biblioteca'
                    : 'Entrar a mi biblioteca'}
              </button>
            </form>

            {DEMO_ENABLED && (
              <div className="mt-6 border-t border-[#1A1B1E]/8 pt-5 dark:border-white/10">
                <button
                  type="button"
                  onClick={handleDemo}
                  disabled={loading}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-4 py-2.5 text-sm font-medium text-[#1A1B1E] hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED] dark:hover:bg-[#2F333C]"
                >
                  Probar primero con biblioteca de ejemplo
                </button>
                <p className="mt-2 text-center text-xs text-[#52565E] dark:text-[#A1A7B3]">
                  El modo ejemplo está aislado de tu cuenta personal.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-8 dark:border-white/10 dark:bg-[#1A1C21]">
            <p className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              Biblioteca lista · {user.workspace_nombre}
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-3xl">
              Cómo guardar tu primer reel
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
              Sin formularios ni carpetas previas. Todo ocurre en un solo gesto:
            </p>

            <ol className="mt-6 space-y-4">
              <li className="flex items-start gap-3.5 rounded-2xl bg-[#FAF8F4] p-4 dark:bg-[#121316]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF4FF] text-[#1D4ED8] dark:bg-[#1E3A8A]/40 dark:text-[#60A5FA]">
                  <Video className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                    Paso 1: Encontrá un reel.
                  </p>
                  <p className="mt-0.5 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                    Abrí Instagram, TikTok o YouTube Shorts mientras navegás como siempre.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5 rounded-2xl bg-[#FAF8F4] p-4 dark:bg-[#121316]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF4FF] text-[#1D4ED8] dark:bg-[#1E3A8A]/40 dark:text-[#60A5FA]">
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                    Paso 2: Tocá Compartir y elegí Biblioteca Inteligente.
                  </p>
                  <p className="mt-0.5 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                    Disponible en Android (MVP). No hace falta confirmar ni elegir categorías antes de guardar.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5 rounded-2xl bg-[#FAF8F4] p-4 dark:bg-[#121316]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF4FF] text-[#1D4ED8] dark:bg-[#1E3A8A]/40 dark:text-[#60A5FA]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                    Paso 3: Nosotros lo analizamos y lo guardamos.
                  </p>
                  <p className="mt-0.5 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                    Generamos título, resumen, categorías personales y etiquetas para que lo encuentres por idea.
                  </p>
                </div>
              </li>
            </ol>

            {error && (
              <p
                role="alert"
                className="mt-6 rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]"
              >
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleContinue}
              disabled={loading}
              className="mt-7 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {pendingShare ? 'Continuar y guardar mi reel' : 'Entendido, abrir mi biblioteca'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
