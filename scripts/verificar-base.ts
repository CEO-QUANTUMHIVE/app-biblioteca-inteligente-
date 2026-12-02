import { config } from 'dotenv';
import { Pool } from 'pg';
config({ path: ['.env.local', '.env'], quiet: true });
const base = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const tablas = await base.query("SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('biblioteca','neon_auth') ORDER BY 1,2");
  console.log('Tablas reales:', tablas.rows.map((fila) => `${fila.schemaname}.${fila.tablename}`).join(', '));
  const identidades = await base.query('SELECT count(*)::int cantidad FROM neon_auth."user"');
  const perfiles = await base.query('SELECT count(*)::int cantidad FROM biblioteca.perfiles');
  console.log({ identidades: identidades.rows[0].cantidad, perfiles: perfiles.rows[0].cantidad });
  for (const tabla of ['perfiles', 'recursos', 'ingestas', 'conversaciones', 'mensajes', 'categorias', 'colecciones']) {
    if (!tablas.rows.some((fila) => fila.schemaname === 'biblioteca' && fila.tablename === tabla)) throw new Error(`Falta la tabla ${tabla}.`);
  }
  console.log('Backend SQL creado y accesible; sin consultar correos ni contenido de usuarios.');
} finally { await base.end(); }
