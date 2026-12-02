import React, { useState } from 'react';
import { Bookmark, Film } from 'lucide-react';
import type { PlataformaSoportada } from '../shared/types';

interface ResourceMediaProps {
  thumbnailUrl: string | null;
  titulo: string;
  plataforma: PlataformaSoportada;
  tema?: string;
  aspectClass?: string;
  eager?: boolean;
}

const PLATFORM_LABELS: Record<PlataformaSoportada, string> = {
  instagram: 'Instagram Reel',
  tiktok: 'TikTok',
  youtube: 'YouTube Shorts',
  facebook: 'Facebook Reel',
  threads: 'Threads',
};

export const ResourceMedia: React.FC<ResourceMediaProps> = ({
  thumbnailUrl,
  titulo,
  plataforma,
  tema,
  aspectClass = 'aspect-[4/3]',
  eager = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (thumbnailUrl && !failed) {
    return (
      <div className={`relative w-full ${aspectClass} overflow-hidden bg-[#ECE8DF] dark:bg-[#24272E]`}>
        <img
          src={thumbnailUrl}
          alt={titulo}
          loading={eager ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 via-black/15 to-transparent"
        />
        <span className="absolute bottom-2.5 left-3 text-[11px] font-medium text-white/95 drop-shadow-sm">
          {PLATFORM_LABELS[plataforma] || plataforma}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative flex w-full ${aspectClass} flex-col justify-between overflow-hidden bg-[#EFECE5] p-4 text-[#1A1B1E] dark:bg-[#24272E] dark:text-[#F4F2ED]`}
    >
      <div className="flex items-center justify-between text-xs text-[#52565E] dark:text-[#A1A7B3]">
        <span className="font-medium">{PLATFORM_LABELS[plataforma] || plataforma}</span>
        <Film className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
      </div>
      <div className="my-auto flex items-start gap-2.5">
        <Bookmark className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
        <p className="line-clamp-3 font-display text-base font-semibold leading-snug text-[#1A1B1E] dark:text-[#F4F2ED]">
          {titulo}
        </p>
      </div>
      {tema ? (
        <span className="text-xs font-medium text-[#52565E] dark:text-[#A1A7B3]">{tema}</span>
      ) : (
        <span className="text-xs text-[#52565E] dark:text-[#A1A7B3]">Archivo personal</span>
      )}
    </div>
  );
};
