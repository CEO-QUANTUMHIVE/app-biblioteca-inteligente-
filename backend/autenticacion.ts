import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { MiddlewareHandler } from 'hono';
import { obtenerBase } from './base';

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
  // Un JWT emitido antes del borrado no debe recrear perfiles o acceder a datos.
  try {
    const {rows:[identidad]} = await obtenerBase().query(`SELECT
      EXISTS(SELECT 1 FROM neon_auth."user" WHERE id::text=$1) AS viva,
      EXISTS(SELECT 1 FROM biblioteca.eliminaciones_cuenta WHERE usuario_id=$1) AS eliminando`, [contexto.get('usuario').id]);
    if (!identidad?.viva) return contexto.json({error:'La cuenta ya no está disponible.'},401);
    if (identidad.eliminando && !(contexto.req.method==='DELETE' && contexto.req.path==='/api/auth/account')) {
      return contexto.json({error:'La eliminación de tu cuenta está en curso.',code:'CUENTA_EN_ELIMINACION'},403);
    }
  } catch { return contexto.json({error:'No se pudo comprobar el estado de la cuenta.'},503); }
  return siguiente();
};
