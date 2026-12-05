const PREFIJO = '/api/neon-auth/';
const OPERACIONES: Record<string, string> = {
  'sign-up/email': 'POST', 'sign-in/email': 'POST', 'get-session': 'GET', token: 'GET',
  'sign-out': 'POST', 'request-password-reset': 'POST', 'reset-password': 'POST', 'verify-email': 'GET',
};
type OpcionesProxyAuth = { entorno?: NodeJS.ProcessEnv; solicitar?: typeof fetch };
const defectoOrigenes = 'https://biblioteca.quantumhive.com.ar,https://app-biblioteca-inteligente.sergiopalomba05.workers.dev,http://127.0.0.1:3000,http://localhost:3000,http://localhost:5173';

function fallo(mensaje: string, estado: number): Response {
  return Response.json({ message: mensaje, error: mensaje }, { status: estado, headers: { 'Cache-Control': 'no-store' } });
}

function cookiePropia(cookie: string): string | null {
  const partes = cookie.split(';').map((parte) => parte.trim());
  const nombre = partes[0]?.split('=', 1)[0];
  if (!nombre || !/^(?:__Secure-|__Host-)?neon-auth[._-]/.test(nombre)) return null;
  // Mantener Secure, HttpOnly, SameSite, Max-Age y Expires. Sólo cambia el alcance.
  const atributos = partes.slice(1).filter((parte) => !/^(?:domain|path)\s*=/i.test(parte));
  if (nombre.startsWith('__Host-') && !atributos.some((parte) => /^secure$/i.test(parte))) return null;
  return [partes[0], ...atributos, 'Path=/'].join('; ');
}

function cookiesDeAuth(cabecera: string | null): string {
  return (cabecera || '').split(';').map((parte) => parte.trim())
    .filter((parte) => /^(?:__Secure-|__Host-)?neon-auth[._-][^=]*=/.test(parte)).join('; ');
}

async function leerCuerpo(peticion: Request): Promise<ArrayBuffer | undefined> {
  if (!peticion.body) return undefined;
  const lector = peticion.body.getReader();
  const partes: Uint8Array[] = [];
  let longitud = 0;
  while (true) {
    const parte = await lector.read();
    if (parte.done) break;
    longitud += parte.value.byteLength;
    if (longitud > 64 * 1024) { await lector.cancel(); throw new Error('CUERPO_GRANDE'); }
    partes.push(parte.value);
  }
  const resultado = new Uint8Array(longitud);
  let posicion = 0;
  for (const parte of partes) { resultado.set(parte, posicion); posicion += parte.byteLength; }
  return resultado.buffer;
}

/** Proxy de Managed Neon Auth; nunca crea un servidor de identidades propio. */
export async function reenviarAuth(peticion: Request, opciones: OpcionesProxyAuth = {}): Promise<Response> {
  const entorno = opciones.entorno ?? process.env;
  const url = new URL(peticion.url);
  const operacion = url.pathname.startsWith(PREFIJO) ? url.pathname.slice(PREFIJO.length) : '';
  if (!OPERACIONES[operacion]) return fallo('Operación de autenticación no encontrada.', 404);
  if (peticion.method !== OPERACIONES[operacion]) return fallo('Método de autenticación no permitido.', 405);
  const permitidos = new Set((entorno.ORIGENES_PERMITIDOS || defectoOrigenes).split(',').map((valor) => valor.trim()));
  const origenRecibido = peticion.headers.get('origin');
  if ((origenRecibido && !permitidos.has(origenRecibido)) || (peticion.method === 'POST' && !origenRecibido)) {
    return fallo('El origen de la solicitud no está autorizado.', 403);
  }
  const origen = origenRecibido || (permitidos.has(url.origin) ? url.origin : entorno.URL_APLICACION);
  if (!origen || !permitidos.has(origen)) return fallo('Falta configurar el origen de la aplicación.', 503);
  let base: URL;
  try {
    base = new URL(entorno.NEON_AUTH_BASE_URL || '');
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !base.pathname.endsWith('/auth')) throw new Error();
  } catch { return fallo('Neon Auth todavía no está configurado.', 503); }
  const destino = new URL(`${base.toString().replace(/\/$/, '')}/${operacion}`);
  const parametros = operacion === 'verify-email' ? ['token', 'callbackURL'] : operacion === 'get-session' ? ['disableCookieCache', 'disableRefresh'] : [];
  for (const parametro of parametros) {
    const valor = url.searchParams.get(parametro);
    if (valor !== null) destino.searchParams.set(parametro, valor);
  }
  const cabeceras = new Headers({ Origin: origen, Referer: `${origen}/`, 'x-neon-auth-middleware': 'true' });
  for (const nombre of ['content-type', 'authorization', 'x-neon-client-info']) {
    const valor = peticion.headers.get(nombre);
    if (valor && valor.length <= 8192) cabeceras.set(nombre, valor);
  }
  const cookies = cookiesDeAuth(peticion.headers.get('cookie'));
  if (cookies) cabeceras.set('Cookie', cookies);
  let cuerpo: ArrayBuffer | undefined;
  try { cuerpo = await leerCuerpo(peticion); } catch { return fallo('La solicitud de autenticación excede el tamaño permitido o no pudo leerse.', 413); }
  let respuesta: Response;
  try {
    respuesta = await (opciones.solicitar ?? fetch)(destino, {
      method: peticion.method, headers: cabeceras, body: cuerpo,
      redirect: 'manual', signal: AbortSignal.timeout(30_000),
    });
  } catch { return fallo('No se pudo conectar con Neon Auth. Probá nuevamente.', 502); }
  const salida = new Headers({ 'Cache-Control': 'no-store', Pragma: 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  for (const nombre of ['content-type', 'set-auth-jwt', 'set-auth-token', 'retry-after']) {
    const valor = respuesta.headers.get(nombre);
    if (valor) salida.set(nombre, valor);
  }
  for (const cookie of respuesta.headers.getSetCookie()) {
    const ajustada = cookiePropia(cookie);
    if (ajustada) salida.append('Set-Cookie', ajustada);
  }
  const redireccion = respuesta.headers.get('location');
  if (redireccion) {
    let siguiente: URL;
    try { siguiente = new URL(redireccion, base); } catch { return fallo('Neon Auth devolvió una redirección no válida.', 502); }
    if (siguiente.origin === base.origin && siguiente.pathname.startsWith(`${base.pathname}/`)) {
      siguiente = new URL(`${PREFIJO}${siguiente.pathname.slice(base.pathname.length + 1)}${siguiente.search}`, origen);
    } else if (!permitidos.has(siguiente.origin)) return fallo('Neon Auth devolvió una redirección no autorizada.', 502);
    salida.set('Location', siguiente.toString());
  }
  if (!respuesta.ok && respuesta.status >= 400) {
    let error: { code?: unknown; message?: unknown } = {};
    try { error = await respuesta.json(); } catch { /* No propagar HTML o cuerpos arbitrarios. */ }
    const mensaje = typeof error.message === 'string' && error.message.length <= 300 && !/https?:\/\/|Bearer\s|sk-[\w-]+|postgres(?:ql)?:/i.test(error.message)
      ? error.message : 'No se pudo completar la autenticación.';
    const codigo = typeof error.code === 'string' && /^[A-Z0-9_.-]{1,100}$/.test(error.code) ? error.code : 'AUTH_ERROR';
    return Response.json({ code: codigo, message: mensaje }, { status: respuesta.status, headers: salida });
  }
  return new Response(respuesta.body, { status: respuesta.status, statusText: respuesta.statusText, headers: salida });
}
