import { useCallback, useEffect, useState } from 'react';
import { apiClient } from './services/apiClient';
import { flushOfflineSharesForAccount } from './services/offlineQueue';
import {
  buildPendingReceivePath,
  clearPendingShare,
  getPendingShare,
} from './services/pendingShare';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { ThemeProvider } from './context/ThemeContext';
import { PWAInstallProvider, usePWAInstall } from './context/PWAInstallContext';
import type { UserProfile } from './shared/types';
import { NavigationShell, type ActiveTab } from './components/NavigationShell';
import { InstallPage } from './pages/InstallPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { ReceivePage } from './pages/ReceivePage';
import { LibraryPage } from './pages/LibraryPage';
import { AssistantPage } from './pages/AssistantPage';
import { MapasPage } from './pages/MapasPage';
import { SearchPage } from './pages/SearchPage';
import { ResourceDetailPage } from './pages/ResourceDetailPage';
import { LegalPage, ProfilePage } from './pages/ProfileAndLegalPages';

const DEMO_ENABLED = import.meta.env.VITE_DEMO_MODE !== 'false';

function AppShell() {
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

  // Boot session & optional explicit ?autostart=1 demo entry (only when VITE_DEMO_MODE allows it)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const qs = new URLSearchParams(window.location.search);
      const autostart = DEMO_ENABLED && qs.get('autostart') === '1';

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

  // Automatically flush offline queued shares strictly scoped to the active user account
  useEffect(() => {
    if (isOnline && user && !user.es_demo) {
      flushOfflineSharesForAccount(user.id, (payload) => apiClient.createIngesta(payload)).catch(
        () => {}
      );
    }
  }, [isOnline, user]);

  const resumePendingShareOrGo = useCallback(
    (fallbackPath: string) => {
      const pending = getPendingShare();
      if (pending) {
        clearPendingShare();
        navigate(buildPendingReceivePath(pending));
        return;
      }
      navigate(fallbackPath);
    },
    [navigate]
  );

  const handleAuthenticated = useCallback(
    (authedUser: UserProfile) => {
      setUser(authedUser);
      if (new URLSearchParams(window.location.search).get('volver') === 'eliminar-cuenta') {
        navigate('/eliminar-cuenta');
        return;
      }
      if (authedUser.onboarding_completado) {
        resumePendingShareOrGo(pathname === '/bienvenida' ? '/' : pathname);
      }
    },
    [pathname, resumePendingShareOrGo, navigate]
  );

  const handleEnterDemo = async () => {
    if (!DEMO_ENABLED) return;
    const demoUser = await apiClient.loginDemo();
    if (!demoUser.onboarding_completado) {
      await apiClient.completeOnboarding();
      setUser({ ...demoUser, onboarding_completado: true });
    } else {
      setUser(demoUser);
    }
    resumePendingShareOrGo('/');
  };

  const handleFinishOnboarding = async () => {
    await apiClient.completeOnboarding();
    setUser((prev) => (prev ? { ...prev, onboarding_completado: true } : prev));
    resumePendingShareOrGo('/');
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F4] text-sm text-[#52565E] dark:bg-[#121316] dark:text-[#A1A7B3]">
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
        onAuthenticated={handleAuthenticated}
        onNavigate={navigate}
        isOnline={isOnline}
      />
    );
  }

  if (pathname === '/bienvenida') {
    return (
      <OnboardingPage
        user={user}
        onAuthenticated={handleAuthenticated}
        onFinishOnboarding={handleFinishOnboarding}
        onNavigate={navigate}
      />
    );
  }

  // Root entry logic:
  if (!user) {
    if (isInstalled) {
      return (
        <OnboardingPage
          user={null}
          onAuthenticated={handleAuthenticated}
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
        onAuthenticated={handleAuthenticated}
        onFinishOnboarding={handleFinishOnboarding}
        onNavigate={navigate}
      />
    );
  }

  // Authenticated Installed / App Shell Routes (4 tabs: Biblioteca | Mapas visuales | Asistente | Perfil)
  const activeTab: ActiveTab =
    pathname === '/asistente' ? 'asistente' : pathname === '/mapas' ? 'mapas' : pathname === '/perfil' ? 'perfil' : 'biblioteca';

  const detailMatch = pathname.match(/^\/recursos\/([^/]+)$/);

  return (
    <NavigationShell
      activeTab={activeTab}
      onNavigate={navigate}
      isOnline={isOnline}
      showInstallCta={!isInstalled && isInstallable}
      onInstallClick={install}
    >
      {pathname === '/asistente' ? (
        <AssistantPage user={user} onNavigate={navigate} />
      ) : pathname === '/mapas' ? (
        <MapasPage onNavigate={navigate} />
      ) : pathname === '/buscar' ? (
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

export default function App() {
  return (
    <ThemeProvider>
      <PWAInstallProvider>
        <AppShell />
      </PWAInstallProvider>
    </ThemeProvider>
  );
}
