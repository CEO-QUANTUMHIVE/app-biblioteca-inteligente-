import { lookup as resolverDns } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { request as solicitarHttps } from 'node:https';
import { isIP } from 'node:net';

const LIMITE_VIDEO = 25 * 1024 * 1024;
const LIMITE_PAGINA = 2 * 1024 * 1024;
const PLAZO_TOTAL_MS = 45_000;
const DOMINIOS_INSTAGRAM = new Set(['instagram.com', 'www.instagram.com', 'instagr.am', 'www.instagr.am']);

export class ErrorAdquisicion extends Error {
  constructor(
    public readonly codigo: string,
    mensaje: string,
    public readonly reintentable = false,
    public readonly estado = reintentable ? 503 : 422,
    public readonly reintentarEnSegundos?: number,
  ) {
    super(mensaje);
    this.name = 'ErrorAdquisicion';
  }
}

export function normalizarReelInstagram(valor: string) {
  let direccion: URL;
  try { direccion = new URL(valor); }
  catch { throw new ErrorAdquisicion('URL_INVALIDA', 'El enlace del reel no es válido.'); }
  if (direccion.protocol !== 'https:' || direccion.username || direccion.password || direccion.port ||
      !DOMINIOS_INSTAGRAM.has(direccion.hostname)) {
    throw new ErrorAdquisicion('URL_NO_PERMITIDA', 'Se requiere un enlace HTTPS público de Instagram.');
  }
  const coincidencia = /^\/(?:reel|reels|p)\/([A-Za-z0-9_-]{5,64})\/?$/.exec(direccion.pathname);
  if (!coincidencia) throw new ErrorAdquisicion('REEL_NO_VALIDO', 'El enlace debe apuntar a un reel o publicación de Instagram.');
  return { url: `https://www.instagram.com/reel/${coincidencia[1]}/`, externalId: coincidencia[1] };
}

/** Se rechazan direcciones reservadas y de transición además de las redes privadas. */
export function esDireccionPublica(direccion: string): boolean {
  const familia = isIP(direccion);
  if (familia === 4) {
    const [a, b, c] = direccion.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113));
  }
  if (familia === 6) {
    const partes = direccion.toLowerCase().split(':');
    const primera = Number.parseInt(partes[0] || '0', 16);
    if (primera < 0x2000 || primera >= 0x3fff || primera === 0x2002) return false;
    const segunda = Number.parseInt(partes[1] || '0', 16);
    if (primera === 0x2001 && (segunda < 0x200 || segunda === 0xdb8)) return false;
    return true;
  }
  return false;
}

export function validarDestinoAdquisicion(valor: string, clase: 'pagina' | 'video'): URL {
  let direccion: URL;
  try { direccion = new URL(valor); }
  catch { throw new ErrorAdquisicion('DESTINO_NO_PERMITIDO', 'Instagram no entregó una dirección de video válida.'); }
  const dominio = direccion.hostname;
  const permitido = clase === 'pagina'
    ? DOMINIOS_INSTAGRAM.has(dominio)
    : dominio.endsWith('.cdninstagram.com') || dominio.endsWith('.fbcdn.net');
  if (direccion.protocol !== 'https:' || direccion.username || direccion.password || direccion.port || !permitido) {
    throw new ErrorAdquisicion('DESTINO_NO_PERMITIDO', 'El destino de descarga no pertenece a Instagram o a su CDN.');
  }
  if (clase === 'pagina' && direccion.pathname.startsWith('/accounts/')) {
    throw new ErrorAdquisicion('INSTAGRAM_REQUIERE_ACCESO', 'Instagram solicita acceso para este video; el enlace se conserva sin simular un análisis.');
  }
  return direccion;
}

async function resolverConPlazo(dominio: string, signal: AbortSignal): Promise<LookupAddress[]> {
  const cancelacion = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
  let alCancelar: () => void;
  const limite = new Promise<never>((_resolver, rechazar) => {
    alCancelar = () => rechazar(new ErrorAdquisicion('ADQUISICION_RED', 'No se resolvió Instagram dentro del plazo permitido.', true));
    if (cancelacion.aborted) alCancelar();
    else cancelacion.addEventListener('abort', alCancelar, { once: true });
  });
  try { return await Promise.race([resolverDns(dominio, { all: true, verbatim: true }), limite]); }
  finally { cancelacion.removeEventListener('abort', alCancelar!); }
}

function leerObjetoJson(texto: string, inicio: number): string | null {
  let profundidad = 0;
  let enCadena = false;
  let escape = false;
  for (let indice = inicio; indice < texto.length; indice += 1) {
    const caracter = texto[indice];
    if (enCadena) {
      if (escape) escape = false;
      else if (caracter === '\\') escape = true;
      else if (caracter === '"') enCadena = false;
    } else if (caracter === '"') enCadena = true;
    else if (caracter === '{' || caracter === '[') profundidad += 1;
    else if (caracter === '}' || caracter === ']') {
      profundidad -= 1;
      if (profundidad === 0) return texto.slice(inicio, indice + 1);
    }
  }
  return null;
}

/** Analiza JSON, incluidas sus cadenas anidadas, sin ejecutar JavaScript de la página. */
export function extraerPublicacionInstagram(pagina: string, externalId: string): { video: string | null; titulo_original?: string; descripcion_original?: string } | null {
  if (Buffer.byteLength(pagina) > LIMITE_PAGINA) throw new ErrorAdquisicion('PAGINA_DEMASIADO_GRANDE', 'La respuesta de Instagram supera el límite permitido.');
  let recorridos = 0;
  function recorrer(valor: unknown, profundidad: number): Record<string, unknown> | null {
    if (profundidad > 24 || ++recorridos > 40_000) return null;
    if (typeof valor === 'string') {
      const cadena = valor.trim();
      if ((cadena.startsWith('{') || cadena.startsWith('[')) && cadena.length <= LIMITE_PAGINA) {
        try { return recorrer(JSON.parse(cadena), profundidad + 1); } catch { return null; }
      }
      return null;
    }
    if (!valor || typeof valor !== 'object') return null;
    const objeto = valor as Record<string, unknown>;
    if ((objeto.shortcode === externalId || objeto.code === externalId) && objeto.is_video !== false) {
      return objeto;
    }
    for (const hijo of Object.values(objeto)) {
      const encontrado = recorrer(hijo, profundidad + 1);
      if (encontrado) return encontrado;
    }
    return null;
  }

  for (const coincidencia of pagina.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const atributos = coincidencia[1];
    const contenido = coincidencia[2].trim();
    const candidatos: string[] = [];
    if (/\btype\s*=\s*['"]application\/json['"]/i.test(atributos)) candidatos.push(contenido);
    for (const marcador of ['s.handle(', '__additionalDataLoaded(']) {
      const posicion = contenido.indexOf(marcador);
      if (posicion < 0) continue;
      const inicio = contenido.indexOf('{', posicion + marcador.length);
      if (inicio < 0) continue;
      const candidato = leerObjetoJson(contenido, inicio);
      if (candidato) candidatos.push(candidato);
    }
    for (const candidato of candidatos) {
      try {
        const publicacion = recorrer(JSON.parse(candidato), 0);
        if (publicacion) {
          const caption = publicacion.caption;
          const edges = (publicacion.edge_media_to_caption as {edges?: Array<{node?: {text?: unknown}}>})?.edges;
          const descripcion = typeof caption === 'string' ? caption
            : caption && typeof caption === 'object' ? (caption as {text?: unknown}).text : edges?.[0]?.node?.text;
          const limpiar = (valor: unknown, limite: number) => typeof valor === 'string' ? valor.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, limite) : '';
          const titulo = limpiar(publicacion.title, 300);
          const texto = limpiar(descripcion, 10000);
          return {video: typeof publicacion.video_url === 'string' ? publicacion.video_url : null,
            ...(titulo ? {titulo_original: titulo} : {}), ...(texto ? {descripcion_original: texto} : {})};
        }
      } catch { /* Un script que no es JSON no se ejecuta ni invalida los demás. */ }
    }
  }
  return null;
}

export function extraerVideoPublicoInstagram(pagina: string, externalId: string): string | null {
  return extraerPublicacionInstagram(pagina, externalId)?.video || null;
}

async function descargarLimitado(
  valor: string,
  clase: 'pagina' | 'video',
  limite: number,
  signal: AbortSignal,
  redirecciones = 0,
): Promise<{ bytes: Buffer; tipo: string }> {
  const direccion = validarDestinoAdquisicion(valor, clase);
  if (signal.aborted) throw new ErrorAdquisicion('ADQUISICION_CANCELADA', 'Se canceló la obtención del video.', true);
  let direcciones: LookupAddress[];
  try { direcciones = await resolverConPlazo(direccion.hostname, signal); }
  catch { throw new ErrorAdquisicion('ADQUISICION_RED', 'No se pudo resolver el servidor de Instagram.', true); }
  if (!direcciones.length || direcciones.some((dato) => !esDireccionPublica(dato.address))) {
    throw new ErrorAdquisicion('DESTINO_PRIVADO', 'La descarga resolvió una dirección de red no permitida.');
  }
  // Se fijan las IP aprobadas en TLS sin una segunda resolución. Node conserva
  // su selección IPv6/IPv4 y su alternativa cuando una familia no es accesible.
  const destino = direcciones[0];
  const respuesta = await new Promise<import('node:http').IncomingMessage>((resolver, rechazar) => {
    const peticion = solicitarHttps(direccion, {
      method: 'GET',
      signal,
      timeout: 15_000,
      headers: {
        'User-Agent': 'BibliotecaInteligente/1.0',
        Accept: clase === 'pagina' ? 'text/html' : 'video/mp4',
        'Accept-Encoding': 'identity',
        ...(clase === 'video' ? { Referer: 'https://www.instagram.com/' } : {}),
      },
      lookup: ((_nombre: string, opciones: { all?: boolean }, callback: (...argumentos: any[]) => void) => {
        if (opciones.all) callback(null, direcciones);
        else callback(null, destino.address, destino.family);
      }) as import('node:net').LookupFunction,
    }, resolver);
    peticion.once('timeout', () => peticion.destroy(new Error('PLAZO_AGOTADO')));
    peticion.once('error', () => rechazar(new ErrorAdquisicion('ADQUISICION_RED', 'No se pudo conectar con Instagram dentro del plazo.', true)));
    peticion.end();
  });
  const estado = respuesta.statusCode || 0;
  if ([301, 302, 303, 307, 308].includes(estado)) {
    respuesta.destroy();
    const ubicacion = respuesta.headers.location;
    if (!ubicacion || redirecciones >= 4) throw new ErrorAdquisicion('REDIRECCIONES_AGOTADAS', 'Instagram redirigió demasiadas veces la descarga.');
    return descargarLimitado(new URL(ubicacion, direccion).href, clase, limite, signal, redirecciones + 1);
  }
  if (estado !== 200) {
    respuesta.destroy();
    if (estado === 429) throw new ErrorAdquisicion('INSTAGRAM_LIMITADO', 'Instagram limitó temporalmente las descargas públicas.', true, 429, 60);
    throw new ErrorAdquisicion('INSTAGRAM_NO_DISPONIBLE', 'Instagram no permite obtener públicamente este video.', estado >= 500);
  }
  const longitud = respuesta.headers['content-length'];
  if (longitud && (!/^\d+$/.test(longitud) || Number(longitud) > limite)) {
    respuesta.destroy();
    throw new ErrorAdquisicion('ARCHIVO_DEMASIADO_GRANDE', 'El video supera el límite de 25 MB o la página supera el límite permitido.');
  }
  if (respuesta.headers['content-encoding'] && respuesta.headers['content-encoding'] !== 'identity') {
    respuesta.destroy();
    throw new ErrorAdquisicion('RESPUESTA_NO_PERMITIDA', 'Instagram devolvió un formato de transporte no compatible.');
  }
  const bloques: Buffer[] = [];
  let tamano = 0;
  try {
    for await (const bloque of respuesta) {
      tamano += bloque.length;
      if (tamano > limite) {
        respuesta.destroy();
        throw new ErrorAdquisicion('ARCHIVO_DEMASIADO_GRANDE', 'El video supera el límite de 25 MB o la página supera el límite permitido.');
      }
      bloques.push(Buffer.isBuffer(bloque) ? bloque : Buffer.from(bloque));
    }
  } catch (error) {
    if (error instanceof ErrorAdquisicion) throw error;
    throw new ErrorAdquisicion('ADQUISICION_INTERRUMPIDA', 'Se interrumpió la transferencia del video.', true);
  }
  return { bytes: Buffer.concat(bloques, tamano), tipo: (respuesta.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase() };
}

export function validarArchivoMP4(bytes: Uint8Array, tipo: string): void {
  if (bytes.length > LIMITE_VIDEO) throw new ErrorAdquisicion('ARCHIVO_DEMASIADO_GRANDE', 'El video supera el límite de 25 MB.');
  if (!['video/mp4', 'application/octet-stream'].includes(tipo) || bytes.length < 24 ||
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).subarray(4, 8).toString('ascii') !== 'ftyp') {
    throw new ErrorAdquisicion('VIDEO_NO_VALIDO', 'Instagram no entregó un archivo MP4 reconocible.');
  }
}

export async function adquirirVideoInstagram(url: string, opciones: { signal?: AbortSignal; alObtenerMetadatos?: (datos: {titulo_original?: string; descripcion_original?: string}) => Promise<void> } = {}) {
  const reel = normalizarReelInstagram(url);
  const plazo = AbortSignal.timeout(PLAZO_TOTAL_MS);
  const signal = opciones.signal ? AbortSignal.any([opciones.signal, plazo]) : plazo;
  // La página de inserción pública expone el mismo video sin copiar sesiones personales.
  const pagina = await descargarLimitado(`${reel.url}embed/`, 'pagina', LIMITE_PAGINA, signal);
  if (pagina.tipo !== 'text/html') throw new ErrorAdquisicion('PAGINA_NO_VALIDA', 'Instagram no devolvió la página pública del reel.');
  const publicacion = extraerPublicacionInstagram(pagina.bytes.toString('utf8'), reel.externalId);
  if (publicacion) {
    const {video: _video, ...metadatos} = publicacion;
    await opciones.alObtenerMetadatos?.(metadatos);
  }
  const direccionVideo = publicacion?.video;
  if (!direccionVideo) throw new ErrorAdquisicion('INSTAGRAM_REQUIERE_ACCESO', 'Instagram no expuso el video en su página pública; el enlace queda pendiente y se puede reintentar.');
  const video = await descargarLimitado(direccionVideo, 'video', LIMITE_VIDEO, signal);
  validarArchivoMP4(video.bytes, video.tipo);
  return { bytes: new Uint8Array(video.bytes), tipo: 'video/mp4' as const, tamano: video.bytes.length, externalId: reel.externalId };
}
