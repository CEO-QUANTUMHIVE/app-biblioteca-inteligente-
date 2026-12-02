import { createRealtime, rawSql } from '@neon/realtime/server';

/** Sólo contiene progreso; el contenido completo se recupera por la API autenticada. */
export interface EstadoIngestaEnVivo {
  id: string;
  estado: string;
  progreso: number;
  recurso_id: string | null;
  error_publico: string | null;
  updated_at: Date;
}

/** usuarioId debe venir de la sesión verificada, nunca del cuerpo de una petición. */
export function generarConsultaIngestas(usuarioId: string) {
  if (!usuarioId || usuarioId.length > 256 || usuarioId.trim() !== usuarioId) {
    throw new Error('Se requiere una identidad autenticada para suscribirse.');
  }
  return rawSql<EstadoIngestaEnVivo>(
    `SELECT id, estado, progreso, recurso_id, error_publico, updated_at
     FROM biblioteca.ingestas
     WHERE usuario_id = $1
     ORDER BY updated_at DESC, id DESC
     LIMIT 100`,
    [usuarioId],
  );
}

/** Se invoca después de autenticar cada solicitud, incluidas las renovaciones. */
export async function obtenerConsultaIngestas(usuarioId: string) {
  const secreto = process.env.NEON_REALTIME_SECRET;
  const direccion = process.env.NEON_REALTIME_URL;
  const conexion = process.env.DATABASE_URL;
  if (!secreto || !direccion || !conexion) {
    throw new Error('Realtime todavía no está configurado en este entorno.');
  }
  const base = decodeURIComponent(new URL(conexion).pathname.replace(/^\//, ''));
  if (!base) throw new Error('La conexión PostgreSQL no indica una base de datos.');
  const tiempoReal = createRealtime({ secret: secreto, db: base });
  const consulta = await tiempoReal.seal({ query: generarConsultaIngestas(usuarioId) });
  return { url: direccion, consulta };
}
