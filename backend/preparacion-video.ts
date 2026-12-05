import { execFile } from 'node:child_process';

export const LIMITE_VIDEO_COMPRIMIDO = 7_400_000;
const LIMITE_ORIGINAL = 25 * 1024 * 1024;
const PLAZO_MS = 120_000;

export class ErrorPreparacionVideo extends Error {
  constructor(public codigo: string, mensaje: string) { super(mensaje); this.name = 'ErrorPreparacionVideo'; }
}

type Ejecutar = (binario: string, argumentos: string[], entrada: Uint8Array, maximo: number, signal?: AbortSignal) => Promise<Buffer>;
type Opciones = { ffmpeg: string; ffprobe: string; signal?: AbortSignal; ejecutar?: Ejecutar };

/** Pipes locales: no URLs, shell, archivos temporales ni contenido en logs. */
const ejecutarBinario: Ejecutar = (binario, argumentos, entrada, maximo, signal) => new Promise((resolver, rechazar) => {
  const hijo = execFile(binario, argumentos, { encoding: 'buffer', timeout: PLAZO_MS,
    maxBuffer: maximo, windowsHide: true, signal, killSignal: 'SIGKILL' }, (error, stdout) => {
    if (error) rechazar(new ErrorPreparacionVideo('VIDEO_COMPRESION_NO_COMPLETADA', 'No se pudo preparar una copia liviana del video. Se conserva el original.'));
    else resolver(stdout);
  });
  hijo.stdin?.on('error', () => { /* El callback de execFile informa el cierre del proceso. */ });
  hijo.stdin?.end(entrada);
});

type DatosVideo = { duracion: number; audio: boolean; video: boolean };
async function inspeccionar(bytes: Uint8Array, opciones: Opciones): Promise<DatosVideo> {
  const salida = await (opciones.ejecutar || ejecutarBinario)(opciones.ffprobe,
    ['-v','error','-protocol_whitelist','pipe','-show_entries','format=duration:stream=codec_type','-of','json','-i','pipe:0'], bytes, 128 * 1024, opciones.signal);
  try {
    const datos = JSON.parse(salida.toString('utf8'));
    const duracion = Number(datos.format?.duration);
    if (!Number.isFinite(duracion) || duracion <= 0 || !Array.isArray(datos.streams)) throw Error();
    return { duracion, audio: datos.streams.some((s: {codec_type?:string}) => s.codec_type === 'audio'),
      video: datos.streams.some((s: {codec_type?:string}) => s.codec_type === 'video') };
  } catch { throw new ErrorPreparacionVideo('VIDEO_COMPRESION_NO_VERIFICADA', 'No se pudo verificar la imagen, el audio y la duración del video.'); }
}

/** Conserva el original y entrega sólo una copia audiovisual para inferencia. */
export async function comprimirVideoParaOmni(original: Uint8Array, opciones: Opciones): Promise<Uint8Array> {
  if (!opciones.ffmpeg || !opciones.ffprobe) throw new ErrorPreparacionVideo('VIDEO_COMPRESION_NO_CONFIGURADA', 'La preparación de videos grandes todavía no está habilitada.');
  if (original.byteLength < 24 || original.byteLength > LIMITE_ORIGINAL || Buffer.from(original.subarray(4,8)).toString('ascii') !== 'ftyp') {
    throw new ErrorPreparacionVideo('VIDEO_COMPRESION_ENTRADA_INVALIDA', 'Se requiere un MP4 de hasta 25 MiB.');
  }
  const antes = await inspeccionar(original, opciones);
  if (!antes.video || antes.duracion > 180) throw new ErrorPreparacionVideo('VIDEO_DURACION_INVALIDA', 'Por ahora se analizan videos de hasta 3 minutos.');
  if (original.byteLength <= LIMITE_VIDEO_COMPRIMIDO) return original;
  // Margen del contenedor y picos: nunca usar -fs/-t, que cortarían contenido.
  const tasaAudio = antes.audio ? 64_000 : 0;
  const tasaVideo = Math.min(2_000_000, Math.floor(7_000_000 * 8 / antes.duracion * 0.9 - tasaAudio));
  const argumentos = ['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','pipe',
    '-i','pipe:0','-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-sn','-dn',
    '-vf',"scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-r','15','-c:v','libx264','-preset','veryfast','-threads','1','-pix_fmt','yuv420p',
    '-b:v',String(tasaVideo),'-maxrate',String(tasaVideo),'-bufsize',String(tasaVideo * 2),
    '-c:a','aac','-b:a','64000','-ac','1','-movflags','frag_keyframe+empty_moov+default_base_moof','-f','mp4','pipe:1'];
  const comprimido = await (opciones.ejecutar || ejecutarBinario)(opciones.ffmpeg, argumentos, original, LIMITE_VIDEO_COMPRIMIDO, opciones.signal);
  if (comprimido.byteLength < 24 || comprimido.byteLength >= LIMITE_VIDEO_COMPRIMIDO || Buffer.from(comprimido.subarray(4,8)).toString('ascii') !== 'ftyp') {
    throw new ErrorPreparacionVideo('VIDEO_COMPRESION_TAMANO', 'No se pudo reducir el video al tamaño admitido sin cortarlo. Se conserva el original.');
  }
  const despues = await inspeccionar(comprimido, opciones);
  if (!despues.video || antes.audio !== despues.audio || Math.abs(antes.duracion - despues.duracion) > 1) {
    throw new ErrorPreparacionVideo('VIDEO_COMPRESION_INCOMPLETA', 'La copia liviana no conserva la duración o el audio del original.');
  }
  return new Uint8Array(comprimido);
}
