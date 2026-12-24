import React, { useCallback, useEffect, useState } from 'react';
import { VistaMapas } from '../components/VistaMapas';
import { apiClient } from '../services/apiClient';
import type { MapaBiblioteca } from '../shared/mapa';

interface MapasPageProps { onNavigate: (path: string) => void }

export const MapasPage: React.FC<MapasPageProps> = ({ onNavigate }) => {
  const [mapa, setMapa] = useState<MapaBiblioteca | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      setMapa(await apiClient.getMapa());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos cargar tus mapas.');
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const cantidad = mapa?.fichas.length ?? 0;
  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight text-[#1A1B1E] dark:text-[#F4F2ED] sm:text-4xl">Mapas visuales</h1>
      <p className="mb-6 mt-1.5 text-sm leading-relaxed text-[#52565E] dark:text-[#A1A7B3]">
        {cantidad ? `Cómo se conectan tus ${cantidad} reels y para qué te sirven juntos.` : 'Cómo se conectan tus reels y para qué te sirven juntos.'}
      </p>
      {error ? (
        <div role="alert" className="rounded-2xl bg-[#FEF2F2] p-4 text-sm text-[#991B1B] dark:bg-[#450A0A] dark:text-[#FECACA]">
          <p>{error}</p>
          <button type="button" onClick={cargar} className="mt-2 min-h-[44px] font-semibold underline">Probar de nuevo</button>
        </div>
      ) : !mapa ? (
        <p role="status" className="text-sm text-[#52565E] dark:text-[#A1A7B3]">Armando tu mapa...</p>
      ) : cantidad < 2 ? (
        <div className="rounded-2xl border border-[#1A1B1E]/10 bg-white p-6 dark:border-white/10 dark:bg-[#1A1C21]">
          <p className="text-sm font-medium text-[#1A1B1E] dark:text-[#F4F2ED]">Con dos reels analizados ya empieza tu mapa. Compartí uno desde Instagram y va a aparecer acá.</p>
          <button type="button" onClick={() => onNavigate('/')} className="mt-4 min-h-[44px] rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white">Ir a la biblioteca</button>
        </div>
      ) : (
        <VistaMapas mapa={mapa} onAbrir={(id) => onNavigate(`/recursos/${id}`)} />
      )}
    </div>
  );
};
