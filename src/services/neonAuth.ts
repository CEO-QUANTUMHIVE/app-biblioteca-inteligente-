import { createAuthClient } from '@neon/auth';
import { BetterAuthVanillaAdapter } from '@neon/auth/vanilla/adapters';

const entorno = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
export const autenticacionNeonConfigurada = Boolean(entorno?.VITE_NEON_AUTH_URL);
const crearCliente = (url: string) => createAuthClient(url, { adapter: BetterAuthVanillaAdapter() });
let cliente: ReturnType<typeof crearCliente> | undefined;

export function obtenerAutenticacionNeon() {
  const configurada = entorno?.VITE_NEON_AUTH_URL;
  if (!configurada) throw new Error('Falta configurar la autenticación de la biblioteca.');
  const url = typeof window === 'undefined' ? configurada : new URL('/api/neon-auth', window.location.origin).toString();
  return cliente ??= crearCliente(url);
}

export function crearErrorAutenticacion(error: { code?: string; message?: string }) {
  const codigo = error.code || '';
  let mensaje = error.message || 'No pudimos completar el ingreso. Probá nuevamente.';
  if (/USER_ALREADY_EXISTS|USER_WITH_EMAIL_ALREADY_EXISTS/.test(codigo)) mensaje = 'Ese correo ya tiene una cuenta. Usá Iniciar sesión con tu contraseña.';
  if (/INVALID_EMAIL_OR_PASSWORD|INVALID_PASSWORD/.test(codigo)) mensaje = 'El correo o la contraseña no son correctos.';
  if (/PASSWORD_TOO_SHORT/.test(codigo)) mensaje = 'Usá una contraseña de al menos 8 caracteres.';
  if (/EMAIL_NOT_VERIFIED/.test(codigo)) mensaje = 'Necesitás verificar tu correo antes de entrar.';
  return Object.assign(new Error(mensaje), { code: codigo });
}

export async function obtenerTokenNeon(): Promise<string | null> {
  if (!autenticacionNeonConfigurada) return null;
  // El proxy Better Auth expone /token, pero la declaración del adaptador
  // 0.8.2 omite jwtClient. Se limita el tipo al contrato oficial de ese método.
  const clienteToken = obtenerAutenticacionNeon() as ReturnType<typeof crearCliente> & {
    token(): Promise<{ data: { token: string } | null; error: unknown }>;
  };
  const resultado = await clienteToken.token();
  return resultado.error ? null : resultado.data?.token ?? null;
}
