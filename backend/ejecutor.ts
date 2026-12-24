import {waitUntil} from '@neon/functions';
import {adquirirVideoInstagram} from './adquisicion';
import {almacenarVideoAdquirido} from './almacenamiento-ingesta';
import {crearAlmacenProcesamientoPg, ejecutarLoteIngestas} from './procesamiento';
import {analizarVideoAlmacenado, completarRelaciones, prepararVideoParaAnalisis} from './servicios';
import {guardarAnalisisIngesta} from './dominio';
import {conCupoIA, LIMITE_IA_GLOBAL_24H} from './cupos';
import {actualizarMapaPendiente} from './mapa';
import {exigirCuotaGratuitaAlibaba} from './alibaba';
import {procesarEliminacionesPendientes} from './eliminacion-cuenta';

export async function procesarEnCola(filtro: {usuarioId?:string;ingestaId?:string} = {}) {
  if (!filtro.ingestaId) await procesarEliminacionesPendientes();
  if (process.env.PROCESAMIENTO_AUTOMATICO !== 'true') return {estado:'deshabilitado'};
  exigirCuotaGratuitaAlibaba(process.env.IA_MODELO_VIDEO || '');
  const resultado = await ejecutarLoteIngestas({
    almacen: crearAlmacenProcesamientoPg(filtro), adquirirVideo: adquirirVideoInstagram,
    almacenarVideo: almacenarVideoAdquirido, prepararVideo: prepararVideoParaAnalisis, analizarVideo: analizarVideoAlmacenado,
    guardarAnalisis: guardarAnalisisIngesta, conCupoIA,
  }, {limite: filtro.ingestaId ? 1 : 3, duracionMaximaMs:240_000});
  // Los videos van primero: sólo se relacionan los reels cuando la cola está vacía.
  if (!filtro.ingestaId && !filtro.usuarioId && resultado.reclamadas === 0) await relacionarSiHaceFalta();
  console.log('Procesamiento de biblioteca:', JSON.stringify(resultado));
  return resultado;
}

/** Intento inmediato soportado por Functions; PostgreSQL y cron conservan el trabajo. */
export function despertarProcesador(usuarioId: string, ingestaId: string) {
  if (process.env.PROCESAMIENTO_AUTOMATICO !== 'true') return;
  waitUntil(Promise.resolve().then(() => procesarEnCola({usuarioId, ingestaId})).catch(() => {
    console.error('El procesamiento inmediato no terminó; la cola durable conserva el trabajo.');
  }));
}

/** Nunca interrumpe el análisis de videos: el mapa es un agregado. */
export async function relacionarSiHaceFalta() {
  try { return await actualizarMapaPendiente({completar: completarRelaciones, conCupoIA, limiteDiario: LIMITE_IA_GLOBAL_24H}); }
  catch { console.error('El mapa de reels no se pudo actualizar; se reintenta en la próxima vuelta.'); return 'fallido'; }
}
