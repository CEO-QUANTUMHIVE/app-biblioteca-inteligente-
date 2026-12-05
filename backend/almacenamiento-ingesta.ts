import { crearSubidaVideo, ErrorServicio, validarSolicitudVideo } from './servicios';
import type { VideoAdquirido } from './procesamiento';

/** El backend sube al bucket privado con una firma acotada al propietario. */
export async function almacenarVideoAdquirido(usuarioId: string, video: VideoAdquirido, opciones: {signal?: AbortSignal} = {}) {
  validarSolicitudVideo(video.tamano, video.tipo);
  if (video.bytes.byteLength !== video.tamano) throw new ErrorServicio('VIDEO_TAMANO_INVALIDO', 'El archivo recibido no tiene el tamaño esperado.', 422);
  const subida = await crearSubidaVideo(usuarioId, {tamano: video.tamano, tipo: video.tipo});
  const respuesta = await fetch(subida.url, {
    method: 'PUT', headers: subida.cabeceras, body: new Uint8Array(video.bytes),
    redirect: 'error', signal: opciones.signal ? AbortSignal.any([opciones.signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  if (!respuesta.ok) throw new ErrorServicio('ALMACENAMIENTO_NO_DISPONIBLE', 'No se pudo conservar el video. Se volverá a intentar.', 503);
  return {clave: subida.clave};
}
