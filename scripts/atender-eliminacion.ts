/** Operador local: usa sesión CLI de Neon; nunca se distribuye en la Function. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {config} from 'dotenv';
import {obtenerBase} from '../backend/base';

config({path:['.env.local','.env'],quiet:true});
const usuarioId=process.argv[2];
const argumento=(nombre:string)=>process.argv[process.argv.indexOf(nombre)+1];
assert.ok(process.argv.includes('--confirmar'),'Requiere --confirmar y autorización de borrado.');
if(!/^[A-Za-z0-9_-]{1,256}$/.test(usuarioId || ''))throw new Error('Identificador no válido.');
assert.ok(process.argv.includes('--project-id') && process.argv.includes('--branch'),'Indicar --project-id y --branch explícitos.');
const proyecto=argumento('--project-id'),rama=argumento('--branch');
assert.match(proyecto,/^[A-Za-z0-9_-]{1,120}$/);
assert.match(rama,/^[A-Za-z0-9_-]{1,120}$/);
assert.equal(rama,process.env.NEON_BRANCH_ID,'La rama CLI debe coincidir con DATABASE_URL del entorno descargado.');
const require=createRequire(import.meta.url);
let cli:string;
try { cli=require.resolve('neon/dist/cli.js'); }
catch { cli=join(process.env.APPDATA || '', 'npm','node_modules','neon','dist','cli.js'); }
assert.ok(existsSync(cli),'No se encontró la CLI oficial Neon instalada.');
const base=obtenerBase(),cliente=await base.connect();
let bloqueado=false;
try{
  const {rows:[candado]}=await cliente.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS obtenido',[`operador-eliminar:${usuarioId}`]);
  assert.ok(candado.obtenido,'La solicitud ya está siendo atendida.');bloqueado=true;
  const {rows:[solicitud]}=await cliente.query(`SELECT estado FROM biblioteca.eliminaciones_cuenta
    WHERE usuario_id=$1 AND estado='solicitada' AND solicitada_en<=now()`,[usuarioId]);
  assert.ok(solicitud,'Sólo se permite atender una solicitud autenticada durable en estado solicitada.');
  const identidad=await cliente.query('SELECT 1 FROM neon_auth."user" WHERE id::text=$1',[usuarioId]);
  if(identidad.rowCount){
    try{
      // Node ejecuta el entrypoint oficial: sin shell, sin interpolar usuario y sin salida con PII.
      execFileSync(process.execPath,[cli,'neon-auth','user','delete',usuarioId,'--project-id',proyecto,'--branch',rama],
        {stdio:'pipe',timeout:90_000,env:process.env,maxBuffer:1024*1024});
    }catch{throw new Error('CLI_ELIMINACION_NO_CONFIRMADA');}
  }
  const restante=await cliente.query('SELECT 1 FROM neon_auth."user" WHERE id::text=$1',[usuarioId]);
  assert.equal(restante.rowCount,0,'La identidad todavía existe; la limpieza no fue habilitada.');
  await cliente.query(`UPDATE biblioteca.eliminaciones_cuenta SET estado='identidad_eliminada',ultimo_error=null
    WHERE usuario_id=$1 AND estado='solicitada'`,[usuarioId]);
  console.log('APROBADO: ausencia de identidad comprobada; solicitud habilitada para limpieza durable.');
}catch{
  console.error('La gestión no se completó. La solicitud y el bloqueo se conservan; no se imprime información privada.');
  process.exitCode=1;
}finally{
  if(bloqueado)await cliente.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[`operador-eliminar:${usuarioId}`]);
  cliente.release();await base.end();
}
