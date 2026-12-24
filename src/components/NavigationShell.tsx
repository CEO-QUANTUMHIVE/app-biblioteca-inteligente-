import React from 'react';
import { BookMarked, Download, MessageSquareText, Network, User, WifiOff } from 'lucide-react';
import { ThemeToggleButton } from './ThemeToggleButton';

export type ActiveTab = 'biblioteca' | 'mapas' | 'asistente' | 'perfil';

interface NavigationShellProps {
  activeTab: ActiveTab;
  onNavigate: (path: string) => void;
  isOnline: boolean;
  showInstallCta: boolean;
  onInstallClick?: () => void;
  children: React.ReactNode;
}

export const NavigationShell: React.FC<NavigationShellProps> = ({
  activeTab,
  onNavigate,
  isOnline,
  showInstallCta,
  onInstallClick,
  children,
}) => {
  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1A1B1E] dark:bg-[#121316] dark:text-[#F4F2ED]">
      {/* Desktop 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 hidden border-b border-[#1A1B1E]/8 bg-[#FAF8F4]/95 backdrop-blur-md dark:border-white/10 dark:bg-[#121316]/95 md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED] whitespace-nowrap shrink-0"
          >
            Biblioteca Inteligente
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav aria-label="Navegación principal" className="flex items-center gap-6 text-sm font-medium">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
              aria-current={activeTab === 'biblioteca' ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'biblioteca'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] underline underline-offset-8 decoration-2'
                  : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
              }`}
            >
              Biblioteca
            </a>
            <a
              href="/mapas"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/mapas');
              }}
              aria-current={activeTab === 'mapas' ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'mapas'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] underline underline-offset-8 decoration-2'
                  : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
              }`}
            >
              Mapas visuales
            </a>
            <a
              href="/asistente"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/asistente');
              }}
              aria-current={activeTab === 'asistente' ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'asistente'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] underline underline-offset-8 decoration-2'
                  : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
              }`}
            >
              Asistente
            </a>
            <a
              href="/perfil"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/perfil');
              }}
              aria-current={activeTab === 'perfil' ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'perfil'
                  ? 'text-[#1D4ED8] dark:text-[#60A5FA] underline underline-offset-8 decoration-2'
                  : 'text-[#52565E] hover:text-[#1A1B1E] dark:text-[#A1A7B3] dark:hover:text-[#F4F2ED]'
              }`}
            >
              Perfil
            </a>
          </nav>

          {/* Zone 3: Theme Toggle + Install Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton compact />
            {showInstallCta ? (
              <button
                type="button"
                onClick={onInstallClick}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Instalar app
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/instalar')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white px-4 py-2 text-xs font-semibold text-[#1A1B1E] whitespace-nowrap shrink-0 transition-colors hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
              >
                Cómo compartir
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Compact Header (50px to preserve mobile sticky cap) */}
      <header className="sticky top-0 z-30 flex h-[50px] items-center justify-between border-b border-[#1A1B1E]/8 bg-[#FAF8F4]/95 px-4 backdrop-blur-md dark:border-white/10 dark:bg-[#121316]/95 md:hidden">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="font-display text-base font-bold tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED] whitespace-nowrap shrink-0"
        >
          Biblioteca Inteligente
        </a>
        <div className="flex items-center gap-2">
          <ThemeToggleButton compact className="min-h-[36px] min-w-[36px] px-2" />
          {showInstallCta && (
            <button
              type="button"
              onClick={onInstallClick}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Instalar
            </button>
          )}
        </div>
      </header>

      {/* Non-intrusive offline state notice */}
      {!isOnline && (
        <div
          role="status"
          className="mx-auto flex max-w-6xl items-center gap-2 bg-[#FEF3C7] px-4 py-2 text-xs font-medium text-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A] sm:px-6"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Sin conexión — Podés seguir leyendo tus fichas abiertas y los nuevos enlaces se guardarán al volver la red.
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-14 md:pt-8">
        {children}
      </main>

      {/* Mobile Bottom Tab Bar — 4 items, <= 64px height */}
      <nav
        aria-label="Menú inferior"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#1A1B1E]/10 bg-white/95 backdrop-blur-md pb-safe dark:border-white/10 dark:bg-[#1A1C21]/95 md:hidden"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-current={activeTab === 'biblioteca' ? 'page' : undefined}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'biblioteca'
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-[#52565E] dark:text-[#A1A7B3]'
            }`}
          >
            <BookMarked className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold">Biblioteca</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/mapas')}
            aria-current={activeTab === 'mapas' ? 'page' : undefined}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'mapas'
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-[#52565E] dark:text-[#A1A7B3]'
            }`}
          >
            <Network className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold">Mapas</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/asistente')}
            aria-current={activeTab === 'asistente' ? 'page' : undefined}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'asistente'
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-[#52565E] dark:text-[#A1A7B3]'
            }`}
          >
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold">Asistente</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/perfil')}
            aria-current={activeTab === 'perfil' ? 'page' : undefined}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'perfil'
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-[#52565E] dark:text-[#A1A7B3]'
            }`}
          >
            <User className="h-5 w-5" aria-hidden="true" />
            <span className="text-[11px] font-semibold">Perfil</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
