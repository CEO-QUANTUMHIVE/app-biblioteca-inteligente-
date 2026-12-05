import { randomUUID } from 'node:crypto';
import { obtenerBase, transaccion } from './base';
import { ErrorServicio } from './servicios';

export const LIMITE_IA_POR_MINUTO = 18;
export const LIMITE_IA_GLOBAL_24H = 45;

function segundosHastaVentanaMovil(inicio: unknown): number {
  const milisegundos = typeof inicio === 'string' || inicio instanceof Date ? new Date(inicio).getTime() : NaN;
  return Number.isFinite(milisegundos)
    ? Math.max(1, Math.ceil((milisegundos + 24 * 60 * 60 * 1000 - Date.now()) / 1000))
    : 24 * 60 * 60;
}

/** Cuotas compartidas entre instancias: los intentos fallidos también consumen cupo. */
export async function conCupoIA<T>(usuarioId: string, trabajo: () => Promise<T>): Promise<T> {
  const id = await transaccion(async (cliente) => {
    await cliente.query("SELECT pg_advisory_xact_lock(hashtextextended('biblioteca:ia:global',0))");
    const { rows: [uso] } = await cliente.query(`SELECT
      count(*) FILTER(WHERE created_at > now() - interval '1 minute')::int AS minuto,
      count(*)::int AS dia,
      min(created_at) AS primera_global,
      count(*) FILTER(WHERE finalizada_en IS NULL AND vence_en>now())::int AS activas
      FROM biblioteca.solicitudes_ia WHERE created_at>now()-interval '24 hours'`);
    if (uso.activas >= 1 || uso.minuto >= LIMITE_IA_POR_MINUTO) {
      throw new ErrorServicio('IA_LIMITE', 'El asistente está ocupado. Probá nuevamente en un minuto.', 429, 60);
    }
    if (uso.dia >= LIMITE_IA_GLOBAL_24H) {
      const segundos = segundosHastaVentanaMovil(uso.primera_global);
      throw new ErrorServicio('IA_CUPO_DIARIO', 'El cupo gratuito compartido está temporalmente agotado. Conservamos tu video y lo reintentaremos cuando se libere.', 429, segundos);
    }
    const solicitudId = randomUUID();
    await cliente.query('INSERT INTO biblioteca.solicitudes_ia(id,usuario_id) VALUES($1,$2)', [solicitudId,usuarioId]);
    return solicitudId;
  });
  try { return await trabajo(); }
  finally {
    try {
      await obtenerBase().query('UPDATE biblioteca.solicitudes_ia SET finalizada_en=now() WHERE id=$1 AND usuario_id=$2', [id,usuarioId]);
    } catch {
      // La reserva vence sola. No descartar una respuesta ya pagada por un fallo de limpieza.
      console.error('No se pudo liberar el cupo de IA; se conserva su vencimiento.');
    }
  }
}
