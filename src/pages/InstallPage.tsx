import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  MoreVertical,
  Share2,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallPageProps {
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
  onEnterDemo: () => Promise<void>;
}

export const InstallPage: React.FC<InstallPageProps> = ({
  isAuthenticated,
  onNavigate,
  onEnterDemo,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showManualGuide, setShowManualGuide] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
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
        setInstallSuccess(true);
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
    <div className="min-h-screen bg-[#FAF8F4] text-[#1A1B1E]">
      {/* Top Bar */}
      <header className="border-b border-[#1A1B1E]/8 bg-[#FAF8F4]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-4 sm:px-6">
          <a
            href="/instalar"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/instalar');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#1A1B1E] whitespace-nowrap shrink-0"
          >
            Biblioteca Inteligente
          </a>

          <nav aria-label="Navegación inicial" className="hidden md:flex items-center gap-6 text-sm font-medium text-[#52565E]">
            <a
              href="#como-funciona"
              className="hover:text-[#1A1B1E] transition-colors whitespace-nowrap shrink-0"
            >
              Cómo funciona
            </a>
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacidad');
              }}
              className="hover:text-[#1A1B1E] transition-colors whitespace-nowrap shrink-0"
            >
              Privacidad
            </a>
          </nav>

          <button
            type="button"
            onClick={handleOpenApp}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-[#1A1B1E]/15 bg-white px-4 py-2 text-xs font-semibold text-[#1A1B1E] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9]"
          >
            {isAuthenticated ? 'Abrir biblioteca' : 'Iniciar sesión'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-16">
        {/* Hero Split */}
        <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <h1 className="font-display text-4xl font-bold leading-[1.12] tracking-tight text-[#1A1B1E] sm:text-5xl">
              Tus reels valiosos, ordenados para siempre.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#52565E] sm:text-lg">
              Compartí cualquier reel con Biblioteca Inteligente. La IA lo analiza, lo resume y lo guarda para que puedas encontrarlo cuando lo necesites.
            </p>

            {isInstalled || installSuccess ? (
              <div className="mt-8 rounded-2xl border border-[#166534]/20 bg-white p-5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-[#166534]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Biblioteca Inteligente ya está lista en tu dispositivo.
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

                  <button
                    type="button"
                    onClick={handleDemo}
                    disabled={enteringDemo}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white px-5 py-3 text-sm font-semibold text-[#1A1B1E] transition-colors hover:bg-[#F2EFE9] sm:w-auto disabled:opacity-60"
                  >
                    {enteringDemo ? 'Abriendo ejemplos...' : 'Explorar con ejemplos'}
                  </button>
                </div>

                <p className="mt-3.5 text-sm text-[#52565E]">
                  Después de instalarla, Biblioteca Inteligente aparecerá en el menú Compartir de tu teléfono.
                </p>
              </div>
            )}

            {/* Visual Manual Install Instructions when native prompt is unavailable */}
            {showManualGuide && !isInstalled && (
              <div
                role="region"
                aria-label="Instrucciones de instalación"
                className="mt-6 rounded-2xl border border-[#1D4ED8]/20 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <h2 className="font-display text-lg font-semibold text-[#1A1B1E]">
                    {isIOS ? 'Cómo instalarla en iPhone o iPad' : 'Cómo instalarla desde tu navegador Android'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowManualGuide(false)}
                    className="min-h-[36px] px-2 text-xs font-medium text-[#52565E] hover:text-[#1A1B1E]"
                  >
                    Cerrar
                  </button>
                </div>

                {isIOS ? (
                  <ol className="mt-3 space-y-2.5 text-sm text-[#52565E]">
                    <li className="flex items-start gap-2.5">
                      <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <span>1. Tocá el botón Compartir en la barra inferior de Safari.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <span>2. Elegí <strong>Agregar a pantalla de inicio</strong> y confirmá con <strong>Agregar</strong>.</span>
                    </li>
                  </ol>
                ) : (
                  <ol className="mt-3 space-y-2.5 text-sm text-[#52565E]">
                    <li className="flex items-start gap-2.5">
                      <MoreVertical className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <span>1. En Chrome para Android, tocá el menú de tres puntos arriba a la derecha.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <span>2. Seleccioná <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla principal</strong>.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" aria-hidden="true" />
                      <span>3. En segundos aparecerá como destino en el menú Compartir de Instagram y TikTok.</span>
                    </li>
                  </ol>
                )}

                <div className="mt-4 pt-3 border-t border-[#1A1B1E]/8">
                  <button
                    type="button"
                    onClick={handleOpenApp}
                    className="min-h-[44px] text-sm font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Continuar en el navegador mientras tanto →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Visual Showcase Card */}
          <div className="lg:col-span-5">
            <div className="flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-[#1A1B1E]/10 bg-white">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECE8DF]">
                <img
                  src="/src/assets/images/reel_productivity_system_1796187625269.jpg"
                  alt="Mesa ordenada con tarjetas de conocimiento y cuaderno"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6">
                <p className="text-xs font-semibold text-[#1D4ED8]">
                  De enlace olvidado a ficha buscable
                </p>
                <p className="mt-2 font-display text-xl font-semibold text-[#1A1B1E]">
                  “¿Cuál era el reel sobre automatización de ventas?”
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#52565E]">
                  Encontralo por lo que recordás de la idea o herramienta, aunque no recuerdes quién lo publicó.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step Flow Overview */}
        <section id="como-funciona" className="mt-14 border-t border-[#1A1B1E]/8 pt-10">
          <h2 className="font-display text-2xl font-bold text-[#1A1B1E]">
            Un gesto único, sin pasos intermedios
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8]">
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                <span>01. Compartís desde el reel</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#52565E]">
                En Instagram, TikTok o YouTube tocás Compartir y elegís Biblioteca Inteligente. Sin copiar ni pegar enlaces.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>02. Guardado al instante</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#52565E]">
                Compartir equivale a aprobar. Podés cerrar la app enseguida mientras el servidor resume y clasifica todo.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>03. Buscás por significado</span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#52565E]">
                Cada reel queda con título claro, idea principal, herramientas mencionadas y temas consistentes.
              </p>
            </div>
          </div>
        </section>

        {/* Quiet Legal Footer */}
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[#1A1B1E]/8 pt-6 text-xs text-[#52565E]">
          <span>Biblioteca Inteligente · Tu archivo personal de conocimiento</span>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacidad');
              }}
              className="hover:text-[#1A1B1E] hover:underline"
            >
              Política de privacidad
            </a>
            <a
              href="/terminos"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/terminos');
              }}
              className="hover:text-[#1A1B1E] hover:underline"
            >
              Términos de uso
            </a>
            <a
              href="/eliminar-cuenta"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/eliminar-cuenta');
              }}
              className="hover:text-[#1A1B1E] hover:underline"
            >
              Eliminación de cuenta y datos
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
};
