import {waitUntil} from '@neon/functions';
import {adquirirVideoInstagram} from './adquisicion';
import {almacenarVideoAdquirido} from './almacenamiento-ingesta';
import {crearAlmacenProcesamientoPg, ejecutarLoteIngestas} from './procesamiento';
import {analizarVideoAlmacenado, prepararVideoParaAnalisis} from './servicios';
import {guardarAnalisisIngesta} from './dominio';
import {conCupoIA} from './cupos';
import {exigirCuotaGratuitaAlibaba} from './alibaba';
import {procesarEliminacionesPendientes} from './eliminacion-cuenta';

export async function procesarEnCola(filtro: {usuarioId?:string;ingestaId?:string} = {}) {
  if (!filtro.ingestaId) await procesarEliminacionesPendientes();
  if (process.env.PROCESAMIENTO_AUTOMATICO !== 'true') return {estado:'deshabilitado'};
  // Sólo Alibaba tiene esta guardia; exigirla siempre bloqueaba a cualquier otro proveedor.
  if (process.env.IA_PROVEEDOR === 'alibaba') exigirCuotaGratuitaAlibaba(process.env.IA_MODELO_VIDEO || '');
  const resultado = await ejecutarLoteIngestas({
    almacen: crearAlmacenProcesamientoPg(filtro), adquirirVideo: adquirirVideoInstagram,
    almacenarVideo: almacenarVideoAdquirido, prepararVideo: prepararVideoParaAnalisis, analizarVideo: analizarVideoAlmacenado,
    guardarAnalisis: guardarAnalisisIngesta, conCupoIA,
  }, {limite: filtro.ingestaId ? 1 : 3, duracionMaximaMs:240_000});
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
