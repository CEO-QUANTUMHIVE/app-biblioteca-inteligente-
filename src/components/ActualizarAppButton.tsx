import React, { useId, useSyncExternalStore } from 'react';
import { RefreshCw } from 'lucide-react';
import { actualizarApp, obtenerEstadoActualizacion, suscribirActualizacion } from '../services/actualizacionApp';

export const ActualizarAppButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const informe = useSyncExternalStore(suscribirActualizacion, obtenerEstadoActualizacion, obtenerEstadoActualizacion);
  const descripcion = useId();
  const ocupada = informe.estado === 'buscando' || informe.estado === 'actualizando';
  const fallo = informe.estado === 'error' || informe.estado === 'sin_conexion';

  return (
    <div className={`flex flex-col items-start gap-2 ${className}`}>
      <button
        type="button"
        onClick={() => { void actualizarApp(); }}
        disabled={ocupada}
        aria-busy={ocupada}
        aria-describedby={descripcion}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white px-4 py-2.5 text-xs font-semibold text-[#1A1B1E] transition-colors hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:hover:bg-[#24272E]"
      >
        <RefreshCw className={`h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA] ${ocupada ? 'animate-spin' : ''}`} aria-hidden="true" />
        {informe.estado === 'buscando' ? 'Buscando actualización…' : informe.estado === 'actualizando' ? 'Actualizando app…' : fallo ? 'Reintentar actualización' : 'Actualizar app'}
      </button>
      <p
        id={descripcion}
        role={fallo ? 'alert' : 'status'}
        className={`max-w-lg text-xs leading-relaxed ${fallo ? 'text-[#991B1B] dark:text-[#FECACA]' : 'text-[#52565E] dark:text-[#A1A7B3]'}`}
      >
        {informe.mensaje}
      </p>
    </div>
  );
};
