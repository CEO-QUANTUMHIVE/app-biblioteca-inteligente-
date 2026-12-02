import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { MiddlewareHandler } from 'hono';

export type EntornoBiblioteca = {
  Variables: { usuario: { id: string; email: string; name?: string } };
};

let claves: ReturnType<typeof createRemoteJWKSet> | undefined;

export const autenticar: MiddlewareHandler<EntornoBiblioteca> = async (contexto, siguiente) => {
  const cabecera = contexto.req.header('authorization');
  if (!cabecera?.toLowerCase().startsWith('bearer ')) {
    return contexto.json({ error: 'Iniciá sesión para acceder a tu biblioteca.' }, 401);
  }
  const urlClaves = process.env.NEON_AUTH_JWKS_URL;
  const urlAutenticacion = process.env.NEON_AUTH_BASE_URL;
  if (!urlClaves || !urlAutenticacion) {
    return contexto.json({ error: 'La autenticación de Neon todavía no está configurada.' }, 503);
  }
  try {
    claves ??= createRemoteJWKSet(new URL(urlClaves));
    const { payload } = await jwtVerify(cabecera.slice(7), claves, {
      issuer: new URL(urlAutenticacion).origin,
      algorithms: ['EdDSA', 'ES256', 'RS256'],
    });
    if (!payload.sub) return contexto.json({ error: 'Sesión no válida.' }, 401);
    contexto.set('usuario', {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : undefined,
    });
  } catch {
    return contexto.json({ error: 'La sesión venció. Volvé a iniciar sesión.' }, 401);
  }
  return siguiente();
};
