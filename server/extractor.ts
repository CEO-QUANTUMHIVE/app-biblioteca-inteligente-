import type { PlataformaSoportada } from '../src/shared/types';
import { normalizeUrl } from '../src/shared/shareParser';

export interface ExtractedReelMetadata {
  ok: boolean;
  creador: string | null;
  tituloEncontrado: string | null;
  descripcionEncontrada: string | null;
  thumbnailUrl: string | null;
  videoUrl: string | null;
  fechaContenido: string | null;
  fuenteMetadatos: 'oembed' | 'opengraph' | 'share_context' | 'none';
  errorReason: string | null;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractMetaTag(html: string, propertyOrName: string): string | null {
  const escaped = propertyOrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const match = html.match(re1) || html.match(re2);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

async function safeFetchJson(url: string): Promise<Record<string, unknown> | null> {
  const check = normalizeUrl(url);
  if (!check.ok) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'BibliotecaInteligente/1.0 (+https://bibliotecainteligente.app)',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function safeFetchHtml(url: string): Promise<{ status: number; html: string; redirectedToLogin: boolean }> {
  const check = normalizeUrl(url);
  if (!check.ok) {
    return { status: 400, html: '', redirectedToLogin: false };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      },
    });
    const finalUrl = res.url || url;
    const redirectedToLogin =
      finalUrl.includes('/accounts/login') || finalUrl.includes('login.php');
    const html = res.ok ? await res.text() : '';
    return { status: res.status, html: html.slice(0, 200_000), redirectedToLogin };
  } catch {
    return { status: 0, html: '', redirectedToLogin: false };
  } finally {
    clearTimeout(timeout);
  }
}

export async function extractReelMetadata(params: {
  urlNormalizada: string;
  plataforma: PlataformaSoportada;
  creadorInferido: string | null;
  contextoCompartido: string | null;
}): Promise<ExtractedReelMetadata> {
  const { urlNormalizada, plataforma, creadorInferido, contextoCompartido } = params;
  const lowerUrl = urlNormalizada.toLowerCase();

  // Explicit test hooks for deterministic error/retry verification
  if (lowerUrl.includes('error-simulado') || lowerUrl.includes('privado-test')) {
    return {
      ok: false,
      creador: creadorInferido,
      tituloEncontrado: null,
      descripcionEncontrada: null,
      thumbnailUrl: null,
      videoUrl: null,
      fechaContenido: null,
      fuenteMetadatos: 'none',
      errorReason:
        'No pudimos acceder al contenido porque el reel es privado o no está disponible públicamente. Guardamos tu enlace original para que puedas reintentar o abrirlo directo.',
    };
  }

  let creador = creadorInferido;
  let tituloEncontrado: string | null = null;
  let descripcionEncontrada: string | null = null;
  let thumbnailUrl: string | null = null;
  let videoUrl: string | null = null;
  let fechaContenido: string | null = null;
  let fuenteMetadatos: ExtractedReelMetadata['fuenteMetadatos'] = 'none';

  // 1. Official oEmbed endpoints where publicly supported
  if (plataforma === 'youtube') {
    const oembed = await safeFetchJson(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(urlNormalizada)}&format=json`
    );
    if (oembed) {
      tituloEncontrado = typeof oembed.title === 'string' ? oembed.title : null;
      creador = typeof oembed.author_name === 'string' ? oembed.author_name : creador;
      thumbnailUrl = typeof oembed.thumbnail_url === 'string' ? oembed.thumbnail_url : null;
      if (tituloEncontrado) fuenteMetadatos = 'oembed';
    }
  } else if (plataforma === 'tiktok') {
    const oembed = await safeFetchJson(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(urlNormalizada)}`
    );
    if (oembed) {
      tituloEncontrado = typeof oembed.title === 'string' ? oembed.title : null;
      creador =
        typeof oembed.author_unique_id === 'string'
          ? `@${oembed.author_unique_id}`
          : typeof oembed.author_name === 'string'
            ? oembed.author_name
            : creador;
      thumbnailUrl = typeof oembed.thumbnail_url === 'string' ? oembed.thumbnail_url : null;
      if (tituloEncontrado) fuenteMetadatos = 'oembed';
    }
  }

  // 2. OpenGraph / HTML fallback if still missing descriptive info
  if (!descripcionEncontrada || !thumbnailUrl) {
    const page = await safeFetchHtml(urlNormalizada);
    if (page.status === 404 || page.status === 410) {
      return {
        ok: false,
        creador,
        tituloEncontrado: null,
        descripcionEncontrada: null,
        thumbnailUrl: null,
        videoUrl: null,
        fechaContenido: null,
        fuenteMetadatos: 'none',
        errorReason:
          'El enlace devolvió que la publicación fue eliminada o ya no existe. Conservamos tu URL original por si querés verificarla.',
      };
    }

    if (page.html && !page.redirectedToLogin) {
      const ogTitle = extractMetaTag(page.html, 'og:title');
      const ogDesc =
        extractMetaTag(page.html, 'og:description') ||
        extractMetaTag(page.html, 'description');
      const ogImg = extractMetaTag(page.html, 'og:image');
      const ogVid = extractMetaTag(page.html, 'og:video') || extractMetaTag(page.html, 'og:video:secure_url');
      const pubTime = extractMetaTag(page.html, 'article:published_time');

      if (!tituloEncontrado && ogTitle && !/^instagram$/i.test(ogTitle.trim())) {
        tituloEncontrado = ogTitle;
      }
      if (ogDesc && ogDesc.length > 10) {
        descripcionEncontrada = ogDesc;
      }
      if (!thumbnailUrl && ogImg && ogImg.startsWith('https://')) {
        thumbnailUrl = ogImg;
      }
      if (ogVid && ogVid.startsWith('https://')) {
        videoUrl = ogVid;
      }
      if (pubTime) {
        fechaContenido = pubTime.slice(0, 10);
      }
      if (tituloEncontrado || descripcionEncontrada) {
        fuenteMetadatos = fuenteMetadatos === 'oembed' ? 'oembed' : 'opengraph';
      }
    }
  }

  // 3. Share text context provided by the OS share sheet or user note
  const cleanContext = (contextoCompartido || '')
    .replace(/https?:\/\/[^\s]+/gi, '')
    .trim();

  if (!tituloEncontrado && !descripcionEncontrada && cleanContext.length >= 12) {
    descripcionEncontrada = cleanContext;
    fuenteMetadatos = 'share_context';
  }

  if (fuenteMetadatos === 'none') {
    return {
      ok: false,
      creador,
      tituloEncontrado: null,
      descripcionEncontrada: null,
      thumbnailUrl,
      videoUrl: null,
      fechaContenido: null,
      fuenteMetadatos: 'none',
      errorReason:
        'La plataforma protegió este reel detrás de un inicio de sesión y no pudimos leer su descripción pública desde el servidor. Guardamos tu enlace original; podés reintentar o abrirlo directo.',
    };
  }

  return {
    ok: true,
    creador,
    tituloEncontrado,
    descripcionEncontrada,
    thumbnailUrl,
    videoUrl,
    fechaContenido,
    fuenteMetadatos,
    errorReason: null,
  };
}
