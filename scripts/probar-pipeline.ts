import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {config} from 'dotenv';
import {Pool} from 'pg';

config({path:['.env.local','.env'],quiet:true});
const origen=process.env.PRUEBA_PIPELINE_ORIGEN || 'https://biblioteca.quantumhive.com.ar';
const url='https://www.instagram.com/reel/DgfdzfPB-wK/';
const archivo=process.argv.includes('--segunda-cuenta') ? '.data/cuenta-prueba-pipeline-dos.json' : '.data/cuenta-prueba-pipeline.json';
mkdirSync('.data',{recursive:true});
type Cuenta={email:string;password:string;registrada:boolean;conversacionId?:string};
let cuenta:Cuenta;
if(existsSync(archivo)) cuenta=JSON.parse(readFileSync(archivo,'utf8'));
else {
  if(!process.argv.includes('--crear-cuenta'))throw Error('ALTA_DE_PRUEBA_NO_AUTORIZADA');
  cuenta={email:`pipeline-${randomUUID()}@example.com`,password:randomBytes(28).toString('base64url')+'Aa1!',registrada:false};
  writeFileSync(archivo,JSON.stringify(cuenta),{mode:0o600,flag:'wx'});
}
const cookies=new Map<string,string>();let token='';
const base=new Pool({connectionString:process.env.DATABASE_URL,max:1});
async function solicitar(ruta:string,cuerpo?:unknown,autenticada=true){
  const headers=new Headers({Origin:origen,Accept:'application/json'});
  if(cuerpo!==undefined)headers.set('Content-Type','application/json');
  if(autenticada&&token)headers.set('Authorization',`Bearer ${token}`);
  if(cookies.size)headers.set('Cookie',[...cookies].map(([n,v])=>`${n}=${v}`).join('; '));
  const r=await fetch(origen+ruta,{method:cuerpo===undefined?'GET':'POST',headers,body:cuerpo===undefined?undefined:JSON.stringify(cuerpo),signal:AbortSignal.timeout(150_000)});
  for(const v of r.headers.getSetCookie()){const p=v.split(';')[0],i=p.indexOf('=');if(i>0)cookies.set(p.slice(0,i),p.slice(i+1));}
  const d=await r.json().catch(()=>null);
  if(!r.ok)throw Error(`HTTP_${r.status}_${typeof d?.code==='string'&&/^[\w.-]{1,70}$/.test(d.code)?d.code:'OPERACION_RECHAZADA'}`);
  return d;
}
try{
  if(!cuenta.registrada){
    await solicitar('/api/neon-auth/sign-up/email',{email:cuenta.email,password:cuenta.password,name:'Prueba del pipeline'},false);
    cuenta.registrada=true;writeFileSync(archivo,JSON.stringify(cuenta),{mode:0o600});
  }else await solicitar('/api/neon-auth/sign-in/email',{email:cuenta.email,password:cuenta.password},false);
  const credencial=await solicitar('/api/neon-auth/token',undefined,false);token=credencial.token;assert.ok(token);
  const {user}=await solicitar('/api/auth/me');assert.ok(user?.id);assert.equal(user.es_demo,false);
  await solicitar('/api/auth/onboarding',{});
  console.log('APROBADO: identidad y perfil reales de prueba. Credenciales ocultas.');
  let ingesta=await solicitar('/api/ingestas',{url,origen:'prueba_pipeline_real',idempotency_key:'pipeline-real-DgfdzfPB-wK'});
  if(['fallido','pendiente','recibido'].includes(ingesta.estado)&&process.argv.includes('--reintentar')) {
    try { ingesta=await solicitar(`/api/ingestas/${ingesta.id}/reintentar`,{}); }
    catch(error) { if(!(error instanceof Error)||!error.message.startsWith('HTTP_409_'))throw error;ingesta=await solicitar(`/api/ingestas/${ingesta.id}`); }
  }
  const inicio=Date.now();let anterior='';
  while(Date.now()-inicio<300_000){
    if(ingesta.estado!==anterior){console.log(JSON.stringify({estado:ingesta.estado,progreso:ingesta.progreso}));anterior=ingesta.estado;}
    if(ingesta.estado==='guardado'||ingesta.estado==='duplicado')break;
    if(ingesta.estado==='fallido'){
      const {rows}=await base.query('SELECT ultimo_codigo_error FROM biblioteca.ingestas WHERE usuario_id=$1 AND id=$2',[user.id,ingesta.id]);
      const codigo=rows[0]?.ultimo_codigo_error;
      throw Error(typeof codigo==='string'&&/^[A-Z_]{1,80}$/.test(codigo)?codigo:'INGESTA_FALLIDA');
    }
    await new Promise(r=>setTimeout(r,2000));
    ingesta=await solicitar(`/api/ingestas/${ingesta.id}`);
  }
  assert.ok(['guardado','duplicado'].includes(ingesta.estado),'PIPELINE_NO_TERMINADO');
  const {recurso}=await solicitar(`/api/recursos/${ingesta.recurso_id}`);
  assert.equal(recurso.estado_analisis,'guardado');assert.ok(recurso.resumen_completo.length>20);assert.ok(recurso.categorias?.length>0);
  const persistencia=await base.query(`SELECT r.datos->>'estado_analisis' estado,count(c.categoria_id)::int categorias
    FROM biblioteca.recursos r LEFT JOIN biblioteca.recurso_categorias c ON c.usuario_id=r.usuario_id AND c.recurso_id=r.id
    WHERE r.usuario_id=$1 AND r.id=$2 GROUP BY r.id`,[user.id,recurso.id]);
  assert.equal(persistencia.rows[0]?.estado,'guardado');assert.ok(persistencia.rows[0]?.categorias>0);
  console.log(JSON.stringify({analisisPersistido:true,categorias:recurso.categorias.length,transcripcionCaracteres:recurso.transcripcion?.length||0}));
  if(!cuenta.conversacionId){
    const d=await solicitar('/api/conversaciones',{recurso_contexto_id:recurso.id});cuenta.conversacionId=d.conversacion.id;
    writeFileSync(archivo,JSON.stringify(cuenta),{mode:0o600});
  }
  const mensaje=await solicitar(`/api/conversaciones/${cuenta.conversacionId}/mensajes`,{texto:'Resumí este reel en dos frases usando su análisis y citá este recurso como fuente.',recurso_contexto_id:recurso.id,idempotency_key:`resumen-pipeline-${recurso.id}`});
  assert.ok(mensaje.texto?.length>10);assert.ok(mensaje.referencias?.some((r:{recurso_id:string})=>r.recurso_id===recurso.id));
  const historial=await solicitar(`/api/conversaciones/${cuenta.conversacionId}/mensajes`);
  assert.ok(historial.mensajes.some((m:{id:string})=>m.id===mensaje.mensaje_id));
  const recomendacion=await solicitar(`/api/conversaciones/${cuenta.conversacionId}/mensajes`,{texto:'¿Qué me recomendás mirar de mi biblioteca y por qué? Citá el recurso recomendado.',recurso_contexto_id:null,idempotency_key:`recomendacion-pipeline-${recurso.id}`});
  assert.ok(recomendacion.referencias?.some((r:{recurso_id:string})=>r.recurso_id===recurso.id));
  const pruebaPublica=await fetch(origen+'/api/recursos/'+recurso.id);assert.equal(pruebaPublica.status,401);
  const evidencia={fecha:new Date().toISOString(),origen,reel:url,ingestaId:ingesta.id,recursoId:recurso.id,estado:'APROBADO',persistenciaReal:true,categorias:recurso.categorias.length,transcripcionCaracteres:recurso.transcripcion?.length||0,asistenteConFuentes:true,recomendacionGeneralConFuentes:true,historialPersistido:true,lecturaAnonimaRechazada:true,androidFisico:false};
  writeFileSync('.data/evidencia-pipeline-real.json',JSON.stringify(evidencia,null,2));
  console.log(JSON.stringify(evidencia));
}catch(error){
  const mensaje=error instanceof Error?error.message:'ERROR_NO_IDENTIFICADO';
  console.error(JSON.stringify({estado:'FALLO',codigo:/^[A-Z0-9_:.\- ]{1,180}$/.test(mensaje)?mensaje:'VERIFICACION_NO_COMPLETADA'}));process.exitCode=1;
}finally{
  if(token)await solicitar('/api/neon-auth/sign-out',{},false).catch(()=>{});
  token='';cookies.clear();await base.end();
}
