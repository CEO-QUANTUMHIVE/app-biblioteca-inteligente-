import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

interface PWAInstallContextValue {
  isInstallable: boolean;
  isInstalled: boolean;
  isInstallingPending: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  install: () => Promise<InstallOutcome>;
}

const PWAInstallContext = createContext<PWAInstallContextValue | null>(null);

export const PWAInstallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isInstallingPending, setIsInstallingPending] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let ultimaComprobacion = 0;
    let comprobando = false;
    let desmontado = false;
    const comprobarActualizacion = async () => {
      if (desmontado || comprobando || document.visibilityState !== 'visible' ||
          !navigator.onLine || Date.now() - ultimaComprobacion < 60_000) return;
      comprobando = true;
      ultimaComprobacion = Date.now();
      try {
        const registro = await navigator.serviceWorker.getRegistration();
        if (!desmontado && registro) await registro.update();
      } catch {
        // Sin conexión o despliegue transitorio: la versión instalada sigue disponible.
      } finally {
        comprobando = false;
      }
    };
    const comprobar = () => { void comprobarActualizacion(); };
    document.addEventListener('visibilitychange', comprobar);
    window.addEventListener('focus', comprobar);
    window.addEventListener('online', comprobar);
    const intervalo = window.setInterval(comprobar, 60 * 60_000);
    return () => {
      desmontado = true;
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', comprobar);
      window.removeEventListener('focus', comprobar);
      window.removeEventListener('online', comprobar);
    };
  }, []);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    setIsInstalled(checkStandalone());

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      apiClient.trackEvent('pwa_install_prompt_ready');
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setIsInstallingPending(false);
      setDeferredPrompt(null);
      apiClient.trackEvent('pwa_installed');
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setIsInstallingPending(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = useCallback(async (): Promise<InstallOutcome> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      // Do NOT mark as installed until the browser emits `appinstalled` or enters standalone mode.
      setIsInstallingPending(true);
      setDeferredPrompt(null);
      apiClient.trackEvent('pwa_install_accepted');
      return 'accepted';
    }
    return 'dismissed';
  }, [deferredPrompt]);

  return (
    <PWAInstallContext.Provider
      value={{
        isInstallable: Boolean(deferredPrompt),
        isInstalled,
        isInstallingPending,
        isIOS,
        isAndroid,
        install,
      }}
    >
      {children}
    </PWAInstallContext.Provider>
  );
};

export function usePWAInstall(): PWAInstallContextValue {
  const ctx = useContext(PWAInstallContext);
  if (!ctx) {
    throw new Error('usePWAInstall debe usarse dentro de PWAInstallProvider.');
  }
  return ctx;
}
