import type { PlataformaSoportada } from './types';

export interface SharePayloadInput {
  title?: string | null;
  text?: string | null;
  url?: string | null;
}

export interface ParsedShareResult {
  ok: true;
  urlOriginal: string;
  urlNormalizada: string;
  plataforma: PlataformaSoportada;
  externalId: string | null;
  creadorInferido: string | null;
  tituloSugerido: string | null;
}

export interface ParsedShareError {
  ok: false;
  code: 'MISSING_URL' | 'INVALID_URL' | 'UNSUPPORTED_SOURCE' | 'UNSAFE_URL';
  message: string;
}

export type ParseShareOutcome = ParsedShareResult | ParsedShareError;

const TRACKING_PARAMS = new Set([
  'igsh',
  'igshid',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
  's',
  't',
  'feature',
  'share_id',
  'sender_device',
  'is_from_webapp',
  'web_id',
  'rdid',
  'share_url',
  '_r',
  'u_code',
  'checksum',
  'sec_uid',
]);

const URL_REGEX = /https?:\/\/[^\s<>"'`]+/gi;

function stripTrailingPunctuation(raw: string): string {
  return raw.replace(/[),.;!?'"\]}>]+$/g, '');
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const match172 = lower.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function extractCandidateUrls(input: SharePayloadInput): string[] {
  const candidates: string[] = [];
  const fields = [input.url, input.text, input.title];
  for (const field of fields) {
    if (!field || typeof field !== 'string') continue;
    const trimmed = field.trim();
    if (!trimmed) continue;
    const matches = trimmed.match(URL_REGEX);
    if (matches) {
      for (const m of matches) {
        const cleaned = stripTrailingPunctuation(m);
        if (cleaned && !candidates.includes(cleaned)) {
          candidates.push(cleaned);
        }
      }
    }
  }
  return candidates;
}

export function detectPlatformAndId(parsed: URL): {
  plataforma: PlataformaSoportada | null;
  externalId: string | null;
  canonicalHost: string;
  canonicalPath: string;
  keepQueryParams: string[];
  creadorInferido: string | null;
} {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'instagram.com' || host === 'instagr.am') {
    const idx = segments.findIndex((s) => s === 'reel' || s === 'reels' || s === 'p' || s === 'tv');
    let externalId: string | null = null;
    let canonicalPath = parsed.pathname.replace(/\/+$/, '') || '/';
    let creadorInferido: string | null = null;

    if (idx !== -1 && segments[idx + 1]) {
      externalId = segments[idx + 1];
      const kind = segments[idx] === 'reels' ? 'reel' : segments[idx];
      if (idx > 0 && segments[0]) {
        creadorInferido = `@${segments[0].replace(/^@/, '')}`;
      }
      canonicalPath = `/${kind}/${externalId}`;
    } else if (segments[0] === 'share' && segments[1] === 'reel' && segments[2]) {
      externalId = segments[2];
      canonicalPath = `/share/reel/${externalId}`;
    }

    return {
      plataforma: 'instagram',
      externalId,
      canonicalHost: 'www.instagram.com',
      canonicalPath,
      keepQueryParams: [],
      creadorInferido,
    };
  }

  if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    const videoIdx = segments.findIndex((s) => s === 'video');
    let externalId: string | null = null;
    let creadorInferido: string | null = null;
    if (videoIdx !== -1 && segments[videoIdx + 1]) {
      externalId = segments[videoIdx + 1];
    } else if (host !== 'tiktok.com' && segments[0]) {
      externalId = segments[0];
    }
    const creatorSeg = segments.find((s) => s.startsWith('@'));
    if (creatorSeg) creadorInferido = creatorSeg;

    return {
      plataforma: 'tiktok',
      externalId,
      canonicalHost: host === 'tiktok.com' ? 'www.tiktok.com' : host,
      canonicalPath: parsed.pathname.replace(/\/+$/, '') || '/',
      keepQueryParams: [],
      creadorInferido,
    };
  }

  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let externalId: string | null = null;
    let canonicalPath = parsed.pathname.replace(/\/+$/, '') || '/';
    const keepQueryParams: string[] = [];

    if (host === 'youtu.be' && segments[0]) {
      externalId = segments[0];
      canonicalPath = `/shorts/${externalId}`;
    } else if (segments[0] === 'shorts' && segments[1]) {
      externalId = segments[1];
      canonicalPath = `/shorts/${externalId}`;
    } else if (segments[0] === 'watch') {
      const v = parsed.searchParams.get('v');
      if (v) {
        externalId = v;
        keepQueryParams.push('v');
      }
    }

    return {
      plataforma: 'youtube',
      externalId,
      canonicalHost: 'www.youtube.com',
      canonicalPath,
      keepQueryParams,
      creadorInferido: null,
    };
  }

  if (host === 'facebook.com' || host === 'fb.watch') {
    let externalId: string | null = null;
    const keepQueryParams: string[] = [];
    if (segments[0] === 'reel' && segments[1]) {
      externalId = segments[1];
    } else if (parsed.searchParams.get('v')) {
      externalId = parsed.searchParams.get('v');
      keepQueryParams.push('v');
    } else if (host === 'fb.watch' && segments[0]) {
      externalId = segments[0];
    }

    return {
      plataforma: 'facebook',
      externalId,
      canonicalHost: host === 'fb.watch' ? 'fb.watch' : 'www.facebook.com',
      canonicalPath: parsed.pathname.replace(/\/+$/, '') || '/',
      keepQueryParams,
      creadorInferido: null,
    };
  }

  if (host === 'threads.net' || host === 'threads.com') {
    const postIdx = segments.findIndex((s) => s === 'post');
    const externalId = postIdx !== -1 && segments[postIdx + 1] ? segments[postIdx + 1] : null;
    const creatorSeg = segments.find((s) => s.startsWith('@'));

    return {
      plataforma: 'threads',
      externalId,
      canonicalHost: 'www.threads.net',
      canonicalPath: parsed.pathname.replace(/\/+$/, '') || '/',
      keepQueryParams: [],
      creadorInferido: creatorSeg || null,
    };
  }

  return {
    plataforma: null,
    externalId: null,
    canonicalHost: host,
    canonicalPath: parsed.pathname.replace(/\/+$/, '') || '/',
    keepQueryParams: [],
    creadorInferido: null,
  };
}

export function normalizeUrl(rawUrl: string): ParseShareOutcome {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'El enlace compartido no tiene un formato válido.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      code: 'UNSAFE_URL',
      message: 'Solo se admiten enlaces web seguros (http/https).',
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      code: 'UNSAFE_URL',
      message: 'La dirección compartida no es un enlace público válido.',
    };
  }

  const detected = detectPlatformAndId(parsed);
  if (!detected.plataforma) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SOURCE',
      message:
        'Esta fuente todavía no está admitida. Podés compartir reels de Instagram, TikTok, YouTube Shorts, Facebook o Threads.',
    };
  }

  const cleanUrl = new URL(`https://${detected.canonicalHost}${detected.canonicalPath}`);
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith('utm_') || TRACKING_PARAMS.has(lowerKey)) {
      continue;
    }
    if (detected.keepQueryParams.length === 0 || detected.keepQueryParams.includes(key)) {
      if (detected.plataforma === 'youtube' && detected.keepQueryParams.includes(key)) {
        cleanUrl.searchParams.set(key, value);
      } else if (detected.keepQueryParams.includes(key)) {
        cleanUrl.searchParams.set(key, value);
      }
    }
  }

  return {
    ok: true,
    urlOriginal: rawUrl.trim(),
    urlNormalizada: cleanUrl.toString(),
    plataforma: detected.plataforma,
    externalId: detected.externalId,
    creadorInferido: detected.creadorInferido,
    tituloSugerido: null,
  };
}

export function parseSharePayload(input: SharePayloadInput): ParseShareOutcome {
  const candidates = extractCandidateUrls(input);
  if (candidates.length === 0) {
    return {
      ok: false,
      code: 'MISSING_URL',
      message: 'No encontramos un enlace dentro del contenido compartido.',
    };
  }

  let lastError: ParsedShareError | null = null;
  for (const candidate of candidates) {
    const outcome = normalizeUrl(candidate);
    if (outcome.ok) {
      const titleHint =
        typeof input.title === 'string' && input.title.trim() && !input.title.includes('http')
          ? input.title.trim().slice(0, 140)
          : null;
      return {
        ...outcome,
        tituloSugerido: titleHint,
      };
    }
    lastError = outcome;
  }

  return (
    lastError ?? {
      ok: false,
      code: 'UNSUPPORTED_SOURCE',
      message: 'No encontramos un enlace de reel admitido.',
    }
  );
}

export function buildIdempotencyKey(
  workspaceId: string,
  urlNormalizada: string,
  clientKey?: string | null
): string {
  if (clientKey && clientKey.trim().length >= 8) {
    return clientKey.trim().slice(0, 128);
  }
  return `share:${workspaceId}:${urlNormalizada}`;
}
