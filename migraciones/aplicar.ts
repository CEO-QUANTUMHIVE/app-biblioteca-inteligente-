import { readFile, readdir } from 'node:fs/promises';
import { Pool } from 'pg';
import { config } from 'dotenv';

config({ path: '.env.local', quiet: true });
config({ path: '.env', quiet: true });
const conexion = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!conexion) throw new Error('Falta conexión de Neon; ejecutá neon deploy primero.');
if (new URL(conexion).hostname.includes('-pooler')) throw new Error('La migración necesita DATABASE_URL_UNPOOLED (conexión directa).');
const base = new Pool({ connectionString: conexion, max: 1, connectionTimeoutMillis: 15000 });
const cliente = await base.connect();
try {
  await cliente.query('SELECT pg_advisory_lock(hashtextextended($1,0))', ['biblioteca:migraciones']);
  const carpeta = new URL('./', import.meta.url);
  const archivos = (await readdir(carpeta)).filter((nombre) => /^\d+.*\.sql$/.test(nombre) && !nombre.endsWith('.retroceso.sql')).sort();
  for (const archivo of archivos) {
    await cliente.query(await readFile(new URL(archivo, carpeta), 'utf8'));
    console.log(`Migración ${archivo} aplicada (esquema aditivo; datos conservados).`);
  }
} finally {
  try { await cliente.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', ['biblioteca:migraciones']); }
  finally { cliente.release(); }
  await base.end();
}
