import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Prepara la entrada audiovisual para modelos que ven imágenes pero no video
 * (por ejemplo, los GPT mini de Azure OpenAI): cuadros JPEG a intervalos
 * regulares y una pista de audio M4A para transcribir.
 *
 * Usa un directorio temporal privado (FFmpeg necesita leer el MP4 con acceso
 * aleatorio: muchos MP4 tienen el índice al final) y lo elimina al terminar.
 * Nunca recibe URLs: sólo los bytes ya verificados del almacenamiento propio.
 */

export const CUADROS_MAXIMOS = 10; // Azure OpenAI admite hasta 10 imágenes por solicitud de chat.
const PLAZO_MS = 120_000;
const TAMANO_MAXIMO_CUADRO = 4 * 1024 * 1024;

export class ErrorCuadrosVideo extends Error {
  constructor(public codigo: string, mensaje: string, public estado = 503, public reintentarEnSegundos?: number) {
    super(mensaje);
    this.name = 'ErrorCuadrosVideo';
  }
}

export type EjecutarFFmpeg = (binario: string, argumentos: string[], signal?: AbortSignal) => Promise<{ stderr: string }>;

const ejecutarBinario: EjecutarFFmpeg = (binario, argumentos, signal) => new Promise((resolver, rechazar) => {
  execFile(binario, argumentos, {
    encoding: 'utf8', timeout: PLAZO_MS, maxBuffer: 256 * 1024, windowsHide: true, signal, killSignal: 'SIGKILL',
  }, (error, _stdout, stderr) => {
    if (error) rechazar(Object.assign(new Error('ffmpeg terminó con error'), { stderr: String(stderr || '') }));
    else resolver({ stderr: String(stderr || '') });
  });
});

export interface OpcionesCuadros {
  ffmpeg: string;
  duracionSegundos: number;
  cantidad?: number;
  anchoMaximo?: number;
  signal?: AbortSignal;
  ejecutar?: EjecutarFFmpeg;
}

function comprobarEntrada(bytes: Uint8Array): void {
  if (bytes.byteLength < 24 || Buffer.from(bytes.subarray(4, 8)).toString('ascii') !== 'ftyp') {
    throw new ErrorCuadrosVideo('VIDEO_FORMATO_INVALIDO', 'El archivo no tiene una cabecera MP4 válida.', 422);
  }
}

async function conDirectorioTemporal<T>(bytes: Uint8Array, trabajo: (directorio: string, entrada: string) => Promise<T>): Promise<T> {
  const directorio = await mkdtemp(join(tmpdir(), 'biblioteca-video-'));
  try {
    const entrada = join(directorio, 'entrada.mp4');
    await writeFile(entrada, bytes, { mode: 0o600 });
    return await trabajo(directorio, entrada);
  } finally {
    // Sólo se borra el directorio temporal creado arriba, nunca el original del bucket.
    await rm(directorio, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Calcula las marcas (en segundos) de cuadros repartidos en todo el video. */
export function marcasDeCuadros(duracionSegundos: number, cantidad: number): number[] {
  const total = Math.max(1, Math.min(CUADROS_MAXIMOS, Math.floor(cantidad)));
  if (!Number.isFinite(duracionSegundos) || duracionSegundos <= 0) return [0];
  const intervalo = duracionSegundos / total;
  // Centro de cada tramo: evita tomar sólo el cuadro negro inicial.
  return Array.from({ length: total }, (_valor, indice) => Math.round((intervalo * (indice + 0.5)) * 10) / 10);
}

export interface CuadroVideo { segundo: number; jpeg: Buffer }

/** Extrae hasta 10 JPEG reducidos, cada uno en el centro de un tramo del video. */
export async function extraerCuadrosVideo(bytes: Uint8Array, opciones: OpcionesCuadros): Promise<CuadroVideo[]> {
  if (!opciones.ffmpeg) {
    throw new ErrorCuadrosVideo('VIDEO_CUADROS_SIN_CONFIGURAR', 'La extracción de cuadros necesita FFmpeg en el servidor.');
  }
  comprobarEntrada(bytes);
  const marcas = marcasDeCuadros(opciones.duracionSegundos, opciones.cantidad ?? 8);
  const ancho = Math.max(256, Math.min(1280, Math.floor(opciones.anchoMaximo ?? 768)));
  const ejecutar = opciones.ejecutar ?? ejecutarBinario;
  return conDirectorioTemporal(bytes, async (directorio, entrada) => {
    const cuadros: CuadroVideo[] = [];
    for (const [indice, segundo] of marcas.entries()) {
      const salida = join(directorio, `cuadro-${String(indice).padStart(2, '0')}.jpg`);
      try {
        await ejecutar(opciones.ffmpeg, [
          '-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file',
          '-ss', segundo.toFixed(1), '-i', entrada, '-an', '-sn', '-dn', '-frames:v', '1',
          '-vf', `scale=w='min(${ancho},iw)':h='min(${ancho},ih)':force_original_aspect_ratio=decrease`,
          '-q:v', '5', '-f', 'image2', '-c:v', 'mjpeg', salida,
        ], opciones.signal);
      } catch {
        throw new ErrorCuadrosVideo('VIDEO_CUADROS_NO_COMPLETADOS', 'No se pudieron extraer cuadros del video. Se conserva el original.');
      }
      let jpeg: Buffer;
      try { jpeg = await readFile(salida); } catch { continue; } // Marca posterior al último cuadro decodificable.
      if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg.length > TAMANO_MAXIMO_CUADRO) {
        throw new ErrorCuadrosVideo('VIDEO_CUADROS_INVALIDOS', 'Los cuadros extraídos no son imágenes válidas.');
      }
      cuadros.push({ segundo, jpeg });
    }
    if (!cuadros.length) {
      throw new ErrorCuadrosVideo('VIDEO_SIN_IMAGEN', 'El video no tiene imagen decodificable.', 422);
    }
    return cuadros;
  });
}

/**
 * Copia sólo la pista de audio (sin recodificar) a un M4A para transcribir.
 * Devuelve null cuando el video no tiene audio.
 */
export async function extraerAudioVideo(bytes: Uint8Array, opciones: Pick<OpcionesCuadros, 'ffmpeg' | 'signal' | 'ejecutar'>): Promise<Buffer | null> {
  if (!opciones.ffmpeg) {
    throw new ErrorCuadrosVideo('VIDEO_CUADROS_SIN_CONFIGURAR', 'La extracción de audio necesita FFmpeg en el servidor.');
  }
  comprobarEntrada(bytes);
  const ejecutar = opciones.ejecutar ?? ejecutarBinario;
  return conDirectorioTemporal(bytes, async (directorio, entrada) => {
    const salida = join(directorio, 'audio.m4a');
    try {
      await ejecutar(opciones.ffmpeg, [
        '-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file',
        '-i', entrada, '-map', '0:a:0?', '-vn', '-sn', '-dn', '-map_metadata', '-1',
        '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', salida,
      ], opciones.signal);
    } catch (error) {
      const stderr = String((error as { stderr?: unknown })?.stderr || '');
      if (/does not contain any stream|Output file is empty|matches no streams/i.test(stderr)) return null;
      throw new ErrorCuadrosVideo('VIDEO_AUDIO_NO_COMPLETADO', 'No se pudo separar el audio del video. Se conserva el original.');
    }
    const archivos = await readdir(directorio);
    if (!archivos.includes('audio.m4a')) return null;
    const audio = await readFile(salida);
    return audio.length > 64 ? audio : null;
  });
}
