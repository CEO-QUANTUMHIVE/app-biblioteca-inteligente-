import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {config} from 'dotenv';
import {obtenerBase} from '../backend/base';
config({path:['.env.local','.env'],quiet:true});
const base=obtenerBase();
const cliente=await base.connect();
const usuarioId=`prueba-fence-${randomUUID()}`;
try{
  await cliente.query('BEGIN');
  await cliente.query('INSERT INTO biblioteca.perfiles(usuario_id,nombre) VALUES($1,$2)',[usuarioId,'Prueba reversible']);
  await cliente.query('INSERT INTO biblioteca.eliminaciones_cuenta(usuario_id) VALUES($1)',[usuarioId]);
  for(const operacion of [
    ()=>cliente.query('INSERT INTO biblioteca.perfiles(usuario_id,nombre) VALUES($1,$2) ON CONFLICT DO NOTHING',[usuarioId,'Recrear']),
    ()=>cliente.query('UPDATE biblioteca.perfiles SET nombre=$2 WHERE usuario_id=$1',[usuarioId,'Escritura tardía']),
  ]){
    await cliente.query('SAVEPOINT comprobacion');
    let codigo='';
    try{await operacion();}catch(error){codigo=(error as {code?:string}).code || '';}
    await cliente.query('ROLLBACK TO SAVEPOINT comprobacion');
    assert.equal(codigo,'55000','Una marca de eliminación debe bloquear INSERT y UPDATE dentro de PostgreSQL.');
  }
  await cliente.query('DELETE FROM biblioteca.perfiles WHERE usuario_id=$1',[usuarioId]);
  const restante=await cliente.query('SELECT 1 FROM biblioteca.perfiles WHERE usuario_id=$1',[usuarioId]);
  assert.equal(restante.rowCount,0,'La limpieza DELETE debe seguir permitida.');
  console.log('APROBADO: fence PostgreSQL bloquea INSERT y UPDATE, permite DELETE; prueba revertida.');
}finally{
  await cliente.query('ROLLBACK');
  cliente.release();
  await base.end();
}
