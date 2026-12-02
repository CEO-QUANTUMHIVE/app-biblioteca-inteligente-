import { useCallback, useEffect, useState } from 'react';
import { apiClient } from './services/apiClient';
import { flushOfflineShares } from './services/offlineQueue';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import type { UserProfile } from './shared/types';
import { NavigationShell, type ActiveTab } from './components/NavigationShell';
import { InstallPage } from './pages/InstallPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { ReceivePage } from './pages/ReceivePage';
import { LibraryPage } from './pages/LibraryPage';
import { SearchPage } from './pages/SearchPage';
import { ResourceDetailPage } from './pages/ResourceDetailPage';
import { LegalPage, ProfilePage } from './pages/ProfileAndLegalPages';

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const isOnline = useOnlineStatus();
  const { isInstalled, isInstallable, install } = usePWAInstall();

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setPathname(url.pathname);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Boot session & optional ?autostart=1 deterministic demo entry
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const qs = new URLSearchParams(window.location.search);
      const autostart = qs.get('autostart') === '1';

      let me = await apiClient.getMe();
      if (!me && autostart) {
        try {
          me = await apiClient.loginDemo();
          if (!me.onboarding_completado) {
            await apiClient.completeOnboarding();
            me = { ...me, onboarding_completado: true };
          }
        } catch {
          // ignore
        }
      }

      if (!cancelled) {
        setUser(me);
        setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Automatically flush offline queued shares when connectivity returns
  useEffect(() => {
    if (isOnline && user) {
      flushOfflineShares().catch(() => {});
    }
  }, [isOnline, user]);

  const handleEnterDemo = async () => {
    const demoUser = await apiClient.loginDemo();
    if (!demoUser.onboarding_completado) {
      await apiClient.completeOnboarding();
      setUser({ ...demoUser, onboarding_completado: true });
    } else {
      setUser(demoUser);
    }
    navigate('/');
  };

  const handleFinishOnboarding = async () => {
    await apiClient.completeOnboarding();
    setUser((prev) => (prev ? { ...prev, onboarding_completado: true } : prev));
    navigate('/');
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F4] text-sm text-[#52565E]">
        Cargando Biblioteca Inteligente...
      </div>
    );
  }

  // Dedicated Public & Legal Routes
  if (pathname === '/privacidad' || pathname === '/terminos' || pathname === '/eliminar-cuenta') {
    return (
      <LegalPage
        kind={pathname.slice(1) as 'privacidad' | 'terminos' | 'eliminar-cuenta'}
        user={user}
        onNavigate={navigate}
        onDeleted={() => {
          setUser(null);
          navigate('/instalar');
        }}
      />
    );
  }

  if (pathname === '/instalar') {
    return (
      <InstallPage
        isAuthenticated={Boolean(user)}
        onNavigate={navigate}
        onEnterDemo={handleEnterDemo}
      />
    );
  }

  if (pathname === '/recibir') {
    return (
      <ReceivePage
        user={user}
        onAuthenticated={(u) => setUser(u)}
        onNavigate={navigate}
        isOnline={isOnline}
      />
    );
  }

  if (pathname === '/bienvenida') {
    return (
      <OnboardingPage
        user={user}
        onAuthenticated={(u) => setUser(u)}
        onFinishOnboarding={handleFinishOnboarding}
        onNavigate={navigate}
      />
    );
  }

  // Root entry logic:
  // 1. If unauthenticated & NOT standalone installed -> Install Experience first ("Cuando una persona visita el dominio desde su teléfono, la pantalla principal debe enfocarse en instalar la aplicación")
  // 2. If unauthenticated & standalone installed -> First-Run Onboarding
  // 3. If authenticated & !onboarding_completado -> First-Run 3-step explanation
  if (!user) {
    if (isInstalled) {
      return (
        <OnboardingPage
          user={null}
          onAuthenticated={(u) => setUser(u)}
          onFinishOnboarding={handleFinishOnboarding}
          onNavigate={navigate}
        />
      );
    }
    return (
      <InstallPage
        isAuthenticated={false}
        onNavigate={navigate}
        onEnterDemo={handleEnterDemo}
      />
    );
  }

  if (!user.onboarding_completado) {
    return (
      <OnboardingPage
        user={user}
        onAuthenticated={(u) => setUser(u)}
        onFinishOnboarding={handleFinishOnboarding}
        onNavigate={navigate}
      />
    );
  }

  // Authenticated Installed / App Shell Routes
  const activeTab: ActiveTab =
    pathname === '/buscar' ? 'buscar' : pathname === '/perfil' ? 'perfil' : 'biblioteca';

  const detailMatch = pathname.match(/^\/recursos\/([^/]+)$/);

  return (
    <NavigationShell
      activeTab={activeTab}
      onNavigate={navigate}
      isOnline={isOnline}
      showInstallCta={!isInstalled && isInstallable}
      onInstallClick={install}
    >
      {pathname === '/buscar' ? (
        <SearchPage onNavigate={navigate} />
      ) : pathname === '/perfil' ? (
        <ProfilePage
          user={user}
          onNavigate={navigate}
          onLoggedOut={() => {
            setUser(null);
            navigate('/instalar');
          }}
          onSwitchAccount={() => {
            apiClient.logout().finally(() => {
              setUser(null);
              navigate('/bienvenida');
            });
          }}
        />
      ) : detailMatch ? (
        <ResourceDetailPage recursoId={detailMatch[1]} onNavigate={navigate} />
      ) : (
        <LibraryPage user={user} onNavigate={navigate} />
      )}
    </NavigationShell>
  );
}
