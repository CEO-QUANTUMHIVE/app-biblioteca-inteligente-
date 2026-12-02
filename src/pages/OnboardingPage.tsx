import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Share2, Sparkles, Video } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { UserProfile } from '../shared/types';

interface OnboardingPageProps {
  user: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
  onFinishOnboarding: () => Promise<void>;
  onNavigate: (path: string) => void;
}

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
    setLoading(true);
    try {
      await onFinishOnboarding();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] px-4 py-8 text-[#1A1B1E] sm:px-6 md:py-14">
      <div className="mx-auto max-w-xl">
        <div className="mb-8 flex items-center justify-between">
          <span className="font-display text-lg font-bold text-[#1A1B1E]">
            Biblioteca Inteligente
          </span>
          <button
            type="button"
            onClick={() => onNavigate('/instalar')}
            className="min-h-[44px] px-2 text-xs font-medium text-[#52565E] hover:text-[#1A1B1E]"
          >
            Volver a instalar
          </button>
        </div>

        {!user ? (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#1A1B1E] sm:text-3xl">
              Creá tu biblioteca personal
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52565E]">
              Cada cuenta tiene un espacio privado. Al entrar, preparamos tu biblioteca automáticamente.
            </p>

            {/* Mode switcher */}
            <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-[#F2EFE9] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-[#1A1B1E] shadow-sm'
                    : 'text-[#52565E] hover:text-[#1A1B1E]'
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
                    ? 'bg-white text-[#1A1B1E] shadow-sm'
                    : 'text-[#52565E] hover:text-[#1A1B1E]'
                }`}
              >
                Iniciar sesión
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="onb-nombre" className="block text-xs font-semibold text-[#1A1B1E]">
                    Tu nombre
                  </label>
                  <input
                    id="onb-nombre"
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. Lucía"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="onb-email" className="block text-xs font-semibold text-[#1A1B1E]">
                  Correo electrónico
                </label>
                <input
                  id="onb-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="onb-password" className="block text-xs font-semibold text-[#1A1B1E]">
                  Contraseña
                </label>
                <input
                  id="onb-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-3.5 text-sm text-[#1A1B1E] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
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

            <div className="mt-6 border-t border-[#1A1B1E]/8 pt-5">
              <button
                type="button"
                onClick={handleDemo}
                disabled={loading}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-4 py-2.5 text-sm font-medium text-[#1A1B1E] hover:bg-[#F2EFE9]"
              >
                Probar primero con biblioteca de ejemplo
              </button>
              <p className="mt-2 text-center text-xs text-[#52565E]">
                El modo ejemplo está aislado de tu cuenta personal.
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-[#1A1B1E]/10 bg-white p-6 sm:p-8">
            <p className="text-xs font-semibold text-[#1D4ED8]">
              Biblioteca lista · {user.workspace_nombre}
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1A1B1E] sm:text-3xl">
              Cómo guardar tu primer reel
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#52565E]">
              Sin formularios ni carpetas previas. Todo ocurre en un solo gesto:
            </p>

            <ol className="mt-6 space-y-4">
              <li className="flex items-start gap-3.5 rounded-2xl bg-[#FAF8F4] p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF4FF] text-[#1D4ED8]">
                  <Video className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1A1B1E]">
                    Paso 1: Encontrá un reel.
                  </p>
                  <p className="mt-0.5 text-xs text-[#52565E]">
                    Abrí Instagram, TikTok o YouTube Shorts mientras navegás como siempre.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5 rounded-2xl bg-[#FAF8F4] p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF4FF] text-[#1D4ED8]">
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1A1B1E]">
                    Paso 2: Tocá Compartir y elegí Biblioteca Inteligente.
                  </p>
                  <p className="mt-0.5 text-xs text-[#52565E]">
                    No hace falta confirmar ni elegir categorías antes de guardar.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5 rounded-2xl bg-[#FAF8F4] p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF4FF] text-[#1D4ED8]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#1A1B1E]">
                    Paso 3: Nosotros lo analizamos y lo guardamos.
                  </p>
                  <p className="mt-0.5 text-xs text-[#52565E]">
                    Generamos título, resumen, temas y etiquetas para que lo encuentres por idea.
                  </p>
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={handleContinue}
              disabled={loading}
              className="mt-7 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Entendido, abrir mi biblioteca
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
