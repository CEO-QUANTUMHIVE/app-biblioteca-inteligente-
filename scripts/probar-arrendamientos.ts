import assert from 'node:assert/strict';
import{randomUUID}from'node:crypto';
import{readFileSync}from'node:fs';
import{config}from'dotenv';
import{Pool}from'pg';
import{crearAlmacenProcesamientoPg,type TrabajoProcesamiento}from'../backend/procesamiento';
import{obtenerBase}from'../backend/base';
config({path:['.env.local','.env'],quiet:true});
const cuenta=JSON.parse(readFileSync('.data/cuenta-prueba-pipeline.json','utf8'));
assert.match(cuenta.email,/^pipeline-[a-f0-9-]+@example\.com$/);
const base=new Pool({connectionString:process.env.DATABASE_URL,max:1});
let original:Record<string,any>|undefined;let tomado:TrabajoProcesamiento|undefined;
try{
 const{rows}=await base.query(`SELECT i.*,r.datos->>'estado_analisis' estado_recurso,r.datos->>'error_publico' error_recurso
 FROM biblioteca.ingestas i JOIN neon_auth."user" u ON u.id::text=i.usuario_id JOIN biblioteca.recursos r ON r.id=i.recurso_id AND r.usuario_id=i.usuario_id
 WHERE u.email=$1 ORDER BY i.created_at DESC LIMIT 1`,[cuenta.email]);
 original=rows[0];assert.ok(original);assert.equal(original.estado,'pendiente','La prueba sólo modifica su propio trabajo pendiente.');assert.ok(original.clave_video);
 await base.query('UPDATE biblioteca.ingestas SET proximo_intento_en=now() WHERE usuario_id=$1 AND id=$2',[original.usuario_id,original.id]);
 const almacen=crearAlmacenProcesamientoPg({usuarioId:original.usuario_id,ingestaId:original.id});
 const reservas=await Promise.all([almacen.reclamar(),almacen.reclamar()]);
 assert.equal(reservas.filter(Boolean).length,1);tomado=reservas.find(Boolean)!;
 assert.equal(await almacen.vigente(tomado),true);
 const vieja={...tomado,arrendamientoId:randomUUID()};
 assert.equal(await almacen.vigente(vieja),false);
 assert.equal(await almacen.conservarVideo(vieja,original.clave_video),false);
 assert.equal(await almacen.registrarFallo(vieja,{codigo:'PRUEBA',mensaje:'Prueba de reserva antigua',proximoIntento:null}),false);
 assert.equal(await almacen.vigente(tomado),true);
 console.log('APROBADO PG REAL: dos reclamos concurrentes producen una reserva; la reserva vieja no lee vigencia ni escribe video/error.');
}finally{
 if(original){
  const restaurada=await base.query(`UPDATE biblioteca.ingestas SET estado=$3,progreso=$4,intentos_procesamiento=$5,
  proximo_intento_en=$6,arrendamiento_id=$7,arrendamiento_vence_en=$8,error_publico=$9,ultimo_codigo_error=$10,updated_at=$11
  WHERE usuario_id=$1 AND id=$2 AND ($12::uuid IS NULL OR arrendamiento_id=$12) RETURNING id`,[original.usuario_id,original.id,original.estado,original.progreso,original.intentos_procesamiento,original.proximo_intento_en,original.arrendamiento_id,original.arrendamiento_vence_en,original.error_publico,original.ultimo_codigo_error,original.updated_at,tomado?.arrendamientoId??null]);
  if(restaurada.rowCount)await base.query('UPDATE biblioteca.recursos SET datos=datos || $3::jsonb WHERE usuario_id=$1 AND id=$2',[original.usuario_id,original.recurso_id,{estado_analisis:original.estado_recurso,error_publico:original.error_recurso}]);
 }
 await base.end();await obtenerBase().end();
}
