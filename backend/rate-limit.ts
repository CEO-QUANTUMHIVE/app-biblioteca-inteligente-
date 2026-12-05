/** Rate limiting por IP y por usuario (memoria + Redis opcional). */
import { HTTPException } from 'hono/http-exception';
import type { Env } from 'hono';

interface LimiteConfig {
  ventanaMs: number;
  max: number;
  clave: (c: any) => string;
  mensaje?: string;
}

const caches = new Map<string, Map<string, { count: number; resetAt: number }>>();

function getCache(nombre: string) {
  if (!caches.has(nombre)) caches.set(nombre, new Map());
  return caches.get(nombre)!;
}

function limpiarExpirados(cache: Map<string, { count: number; resetAt: number }>, ahora: number) {
  for (const [clave, valor] of cache.entries()) {
    if (valor.resetAt <= ahora) cache.delete(clave);
  }
}

export function rateLimit(config: LimiteConfig) {
  const cache = getCache(config.clave.name || 'default');
  return async (contexto: any, siguiente: () => Promise<void>) => {
    const ahora = Date.now();
    limpiarExpirados(cache, ahora);
    const clave = config.clave(contexto);
    const entry = cache.get(clave) || { count: 0, resetAt: ahora + config.ventanaMs };
    entry.count++;
    cache.set(clave, entry);

    const restantes = Math.max(0, config.max - entry.count);
    contexto.header('X-RateLimit-Limit', String(config.max));
    contexto.header('X-RateLimit-Remaining', String(restantes));
    contexto.header('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > config.max) {
      const retryAfter = Math.ceil((entry.resetAt - ahora) / 1000);
      throw new HTTPException(429, {
        message: config.mensaje || `Límite de ${config.max} solicitudes por ${config.ventanaMs / 1000}s excedido.`,
        res: new Response(null, { status: 429, headers: { 'Retry-After': String(retryAfter) } }),
      });
    }
    await siguiente();
  };
}

// Configuraciones predefinidas
export const rateLimitGlobal = rateLimit({
  ventanaMs: 60_000, // 1 minuto
  max: 100, // 100 req/min por IP
  clave: (c) => `ip:${c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'unknown'}`,
  mensaje: 'Demasiadas solicitudes globales. Esperá un minuto.',
});

export const rateLimitAuth = rateLimit({
  ventanaMs: 15 * 60_000, // 15 min
  max: 10, // 10 intentos login/registro por IP
  clave: (c) => `auth:${c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'unknown'}`,
  mensaje: 'Demasiados intentos de autenticación. Probá en 15 minutos.',
});

export const rateLimitSubida = rateLimit({
  ventanaMs: 60_000, // 1 min
  max: 5, // 5 subidas/min por usuario
  clave: (c) => `upload:${c.get('usuario')?.id || 'anon'}`,
  mensaje: 'Límite de subidas por minuto alcanzado.',
});

export const rateLimitAnalisis = rateLimit({
  ventanaMs: 60_000, // 1 min
  max: 3, // 3 análisis/min por usuario
  clave: (c) => `analisis:${c.get('usuario')?.id || 'anon'}`,
  mensaje: 'Límite de análisis por minuto alcanzado.',
});