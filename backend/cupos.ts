import { randomUUID } from 'node:crypto';
import { obtenerBase, transaccion } from './base';
import { ErrorServicio } from './servicios';

/** Cuotas compartidas entre instancias: los intentos fallidos también consumen cupo. */
export async function conCupoIA<T>(usuarioId: string, trabajo: () => Promise<T>): Promise<T> {
  const id = await transaccion(async (cliente) => {
    await cliente.query("SELECT pg_advisory_xact_lock(hashtextextended('biblioteca:ia:global',0))");
    const { rows: [uso] } = await cliente.query(`SELECT
      count(*) FILTER(WHERE created_at > now() - interval '1 minute')::int AS minuto,
      count(*)::int AS dia,
      count(*) FILTER(WHERE usuario_id=$1)::int AS usuario,
      count(*) FILTER(WHERE finalizada_en IS NULL AND vence_en>now())::int AS activas
      FROM biblioteca.solicitudes_ia WHERE created_at>now()-interval '24 hours'`, [usuarioId]);
    if (uso.activas >= 1 || uso.minuto >= 18) {
      throw new ErrorServicio('IA_LIMITE', 'El asistente está ocupado. Probá nuevamente en un minuto.', 429, 60);
    }
    if (uso.dia >= 45 || uso.usuario >= 10) {
      throw new ErrorServicio('IA_CUPO_DIARIO', 'Se alcanzó el cupo diario de análisis y consultas gratuitas.', 429, 86400);
    }
    const solicitudId = randomUUID();
    await cliente.query('INSERT INTO biblioteca.solicitudes_ia(id,usuario_id) VALUES($1,$2)', [solicitudId,usuarioId]);
    return solicitudId;
  });
  try { return await trabajo(); }
  finally {
    await obtenerBase().query('UPDATE biblioteca.solicitudes_ia SET finalizada_en=now() WHERE id=$1 AND usuario_id=$2', [id,usuarioId]);
  }
}
