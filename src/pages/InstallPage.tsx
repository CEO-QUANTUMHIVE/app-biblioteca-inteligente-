import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  MoreVertical,
  Share2,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ActualizarAppButton } from '../components/ActualizarAppButton';

interface InstallPageProps {
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
  onEnterDemo: () => Promise<void>;
}

const DEMO_ENABLED = import.meta.env.VITE_DEMO_MODE !== 'false';

export const InstallPage: React.FC<InstallPageProps> = ({
  isAuthenticated,
  onNavigate,
  onEnterDemo,
}) => {
  const { isInstallable, isInstalled, isInstallingPending, isIOS, install } = usePWAInstall();
  const [showManualGuide, setShowManualGuide] = useState(false);
  const [enteringDemo, setEnteringDemo] = useState(false);

  const handlePrimaryInstall = async () => {
    apiClient.trackEvent('install_cta_clicked', { isInstallable, isIOS });
    if (isInstalled) {
      onNavigate(isAuthenticated ? '/' : '/bienvenida');
      return;
    }
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        return;
      }
    }
    setShowManualGuide(true);
  };

  const handleOpenApp = () => {
    onNavigate(isAuthenticated ? '/' : '/bienvenida');
  };

  const handleDemo = async () => {
    setEnteringDemo(true);
    try {
      await onEnterDemo();
    } finally {
      setEnteringDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED]">
      {/* Top Bar */}
      <header className="border-b border-[#1A1B1E]/8 bg-[#FAF8F4] dark:border-white/10 dark:bg-[#121316]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <a
            href="/instalar"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/instalar');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED] whitespace-nowrap shrink-0"
          >
            Biblioteca Inteligente
          </a>

          <nav
            aria-label="Navegación inicial"
            className="hidden items-center gap-6 text-sm font-medium text-[#52565E] dark:text-[#A1A7B3] md:flex"
          >
            <a
              href="#como-funciona"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1A1B1E] dark:hover:text-[#F4F2ED]"
            >
              Cómo funciona
            </a>
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacidad');
              }}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1A1B1E] dark:hover:text-[#F4F2ED]"
            >
              Privacidad
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={handleOpenApp}
              className="inline-flex min-h-[40px] items-center rounded-xl border border-[#1A1B1E]/15 bg-white px-4 py-2 text-xs font-semibold text-[#1A1B1E] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
            >
              {isAuthenticated ? 'Abrir biblioteca' : 'Iniciar sesión'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-16">
        {/* Hero Split */}
        <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <h1 className="font-display text-4xl font-bold leading-[1.12] tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-5xl">
              Tus reels valiosos, ordenados para siempre.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#52565E] dark:text-[#A1A7B3] sm:text-lg">
              Compartí cualquier reel con Biblioteca Inteligente. La IA lo analiza, lo resume y lo guarda para que puedas encontrarlo cuando lo necesites.
            </p>

            <ActualizarAppButton className="mt-5" />

            {isInstalled ? (
              <div className="mt-8 rounded-2xl border border-[#166534]/20 bg-white p-5 dark:border-[#4ADE80]/25 dark:bg-[#1A1C21]">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#166534] dark:text-[#4ADE80]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Biblioteca Inteligente ya está instalada en tu dispositivo.
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleOpenApp}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                  >
                    Abrir Biblioteca Inteligente
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : isInstallingPending ? (
              <div className="mt-8 rounded-2xl border border-[#1D4ED8]/20 bg-white p-5 dark:border-[#60A5FA]/25 dark:bg-[#1A1C21]">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                  <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Instalación iniciada en el sistema...
                </div>
                <p className="mt-2 text-xs text-[#52565E] dark:text-[#A1A7B3]">
                  Esperando la confirmación del navegador. Si todavía no aparece el ícono en tu pantalla de inicio, aguardá unos segundos o continuá desde aquí.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleOpenApp}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-[#FAF8F4] px-4 text-xs font-semibold text-[#1A1B1E] dark:border-white/15 dark:bg-[#24272E] dark:text-[#F4F2ED]"
                  >
                    Continuar al acceso
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-8">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handlePrimaryInstall}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#1D4ED8] px-6 py-3.5 text-base font-semibold text-white transition-colors hover:bg-[#1E40AF] sm:w-auto"
                  >
                    <Download className="h-5 w-5" aria-hidden="true" />
                    Instalar Biblioteca
                  </button>

                  {DEMO_ENABLED && (
                    <button
                      type="button"
                      onClick={handleDemo}
                      disabled={enteringDemo}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white px-5 py-3 text-sm font-semibold text-[#1A1B1E] transition-colors hover:bg-[#F2EFE9] sm:w-auto disabled:opacity-60 dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
                    >
                      {enteringDemo ? 'Abriendo ejemplos...' : 'Explorar con ejemplos'}
                    </button>
                  )}
                </div>

                <p className="mt-3.5 text-sm text-[#52565E] dark:text-[#A1A7B3]">
                  Después de instalarla en Android (MVP), Biblioteca Inteligente aparecerá en el menú Compartir de tu teléfono.
                </p>
              </div>
            )}

            {/* Visual Manual Install Instructions when native prompt is unavailable */}
            {showManualGuide && !isInstalled && (
              <div
                role="region"
                aria-label="Instrucciones de instalación"
                className="mt-6 rounded-2xl border border-[#1D4ED8]/20 bg-white p-5 dark:border-[#60A5FA]/25 dark:bg-[#1A1C21]"
              >
                <div className="flex items-start justify-between gap-4">
                  <h2 className="font-display text-lg font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                    {isIOS
                      ? 'Cómo instalarla en iPhone o iPad'
                      : 'Cómo instalarla desde tu navegador Android'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowManualGuide(false)}
                    className="min-h-[36px] px-2 text-xs font-medium text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]"
                  >
                    Cerrar
                  </button>
                </div>

                {isIOS ? (
                  <ol className="mt-3 space-y-2.5 text-sm text-[#52565E] dark:text-[#A1A7B3]">
                    <li className="flex items-start gap-2.5">
                      <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                      <span>1. Tocá el botón Compartir en la barra inferior de Safari.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                      <span>
                        2. Elegí <strong>Agregar a pantalla de inicio</strong> para abrir tu biblioteca rápido. Nota: la recepción directa desde el menú Compartir del sistema está disponible inicialmente para el MVP en Android; en iPhone podés consultar y conversar con tu biblioteca ya guardada.
                      </span>
                    </li>
                  </ol>
                ) : (
                  <ol className="mt-3 space-y-2.5 text-sm text-[#52565E] dark:text-[#A1A7B3]">
                    <li className="flex items-start gap-2.5">
                      <MoreVertical className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                      <span>1. En Chrome para Android, tocá el menú de tres puntos arriba a la derecha.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                      <span>
                        2. Seleccioná <strong>Instalar aplicación</strong> o{' '}
                        <strong>Agregar a pantalla principal</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534] dark:text-[#4ADE80]" aria-hidden="true" />
                      <span>
                        3. En segundos aparecerá como destino en el menú Compartir de Instagram y TikTok en Android.
                      </span>
                    </li>
                  </ol>
                )}

                <div className="mt-4 border-t border-[#1A1B1E]/8 pt-3 dark:border-white/10">
                  <button
                    type="button"
                    onClick={handleOpenApp}
                    className="min-h-[44px] text-sm font-semibold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
                  >
                    Continuar en el navegador mientras tanto →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Visual Showcase Card */}
          <div className="lg:col-span-5">
            <div className="flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-[#1A1B1E]/10 bg-white dark:border-white/10 dark:bg-[#1A1C21]">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECE8DF] dark:bg-[#24272E]">
                <img
                  src="/src/assets/images/reel_productivity_system_1796187625269.jpg"
                  alt="Mesa ordenada con tarjetas de conocimiento y cuaderno"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6">
                <p className="text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                  De enlace olvidado a ficha buscable
                </p>
                <p className="mt-2 font-display text-xl font-semibold text-[#1A1B1E] dark:text-[#F4F2ED]">
                  “¿Cuál era la receta de masa con fermentación en frío?”
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                  Encontrala por lo que recordás de la idea —recetas, humor, diseño del hogar, ventas o estudio— aunque no recuerdes quién lo publicó.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step Flow Overview */}
        <section
          id="como-funciona"
          className="mt-14 border-t border-[#1A1B1E]/8 pt-10 dark:border-white/10"
        >
          <h2 className="font-display text-2xl font-bold text-[#1A1B1E] dark:text-[#F4F2ED]">
            Un gesto único, sin pasos intermedios
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-5 dark:border-white/10 dark:bg-[#1A1C21]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                <span>01. Compartís desde el reel</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                En Android (MVP), tocás Compartir desde Instagram, TikTok o YouTube y elegís Biblioteca Inteligente. Sin copiar ni pegar enlaces.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-5 dark:border-white/10 dark:bg-[#1A1C21]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>02. Guardado al instante</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                Compartir equivale a aprobar. Podés cerrar la app enseguida mientras el servidor analiza el video y organiza todo.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-5 dark:border-white/10 dark:bg-[#1A1C21]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>03. Buscás y conversás</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
                Cada reel queda con categorías personales, colecciones y un Asistente para conectar ideas de tu biblioteca.
              </p>
            </div>
          </div>
        </section>

        {/* Quiet Legal Footer */}
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[#1A1B1E]/8 pt-6 text-xs text-[#52565E] dark:border-white/10 dark:text-[#A1A7B3]">
          <span>Biblioteca Inteligente · Tu archivo personal de conocimiento</span>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacidad');
              }}
              className="hover:text-[#1A1B1E] hover:underline dark:hover:text-[#F4F2ED]"
            >
              Política de privacidad
            </a>
            <a
              href="/terminos"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/terminos');
              }}
              className="hover:text-[#1A1B1E] hover:underline dark:hover:text-[#F4F2ED]"
            >
              Términos de uso
            </a>
            <a
              href="/eliminar-cuenta"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/eliminar-cuenta');
              }}
              className="hover:text-[#1A1B1E] hover:underline dark:hover:text-[#F4F2ED]"
            >
              Eliminación de cuenta y datos
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
};
