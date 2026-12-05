import {config} from 'dotenv';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
config({path:['.env.local','.env'],quiet:true});
const conexion = process.env.DATABASE_URL_UNPOOLED;
if (!conexion || new URL(conexion).hostname.includes('-pooler')) throw Error('Se requiere conexión directa.');
const base = new Pool({connectionString:conexion,max:1,connectionTimeoutMillis:15000});
try {
  await base.query(readFileSync(new URL('../migraciones/005_eliminaciones_cuenta.sql',import.meta.url),'utf8'));
  console.log('Migración005 aplicada: tabla aditiva, sin borrar datos.');
} finally {await base.end();}
