import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { obtenerEstadoActualizacion, recargarAppUnaVez } from './services/actualizacionApp';
import './index.css';

if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onNeedReload() {
      // La comprobación manual decide cuándo es seguro recargar; ambos
      // caminos comparten la guarda para no interrumpirse con dos recargas.
      const estado = obtenerEstadoActualizacion().estado;
      if (estado === 'reposo' || estado === 'al_dia') recargarAppUnaVez();
    },
    onOfflineReady() {
      // App shell ready for offline usage
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
