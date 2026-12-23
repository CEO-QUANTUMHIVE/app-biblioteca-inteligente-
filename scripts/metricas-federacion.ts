/**
 * Imprime las métricas agregadas de la app para que el CEO de
 * `biblioteca-inteligente` las publique como hito en QuantumCore.
 *
 *   npm run metricas:federacion
 *
 * Sólo lee conteos de Neon (DATABASE_URL de .env.local). No escribe en la
 * base de la app ni en QuantumCore, y no imprime IDs, enlaces ni usuarios.
 */
import { config } from 'dotenv';
import { execFileSync } from 'node:child_process';
import { Pool } from 'pg';
import {
  CONSULTA_INGESTAS_POR_ESTADO,
  CONSULTA_RECURSOS,
  armarMetricas,
  redactarHito,
  type FilaIngestas,
} from '../backend/metricas-federacion';

config({ path: ['.env.local', '.env'], quiet: true });
if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL en .env.local.');

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const base = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const ingestas = await base.query<FilaIngestas>(CONSULTA_INGESTAS_POR_ESTADO);
  const recursos = await base.query<{ total: number }>(CONSULTA_RECURSOS);
  const metricas = armarMetricas(ingestas.rows, recursos.rows[0]?.total ?? 0, commit, new Date());
  console.log(JSON.stringify({ metricas, hito: redactarHito(metricas) }, null, 2));
} finally {
  await base.end();
}
