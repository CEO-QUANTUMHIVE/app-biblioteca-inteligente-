import { Pool, type PoolClient } from 'pg';
import { attachDatabasePool } from '@neon/functions';

let base: Pool | undefined;

/** Neon Functions reutiliza el pool entre solicitudes; nunca se comparte identidad de sesión SQL. */
export function obtenerBase(): Pool {
  if (!base) {
    if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL en el servidor.');
    base = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
    attachDatabasePool(base);
  }
  return base;
}

export async function transaccion<T>(operacion: (cliente: PoolClient) => Promise<T>): Promise<T> {
  const cliente = await obtenerBase().connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await operacion(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}
