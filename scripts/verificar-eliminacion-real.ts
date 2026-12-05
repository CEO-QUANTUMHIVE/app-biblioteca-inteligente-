import {config} from 'dotenv';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {obtenerBase} from '../backend/base';
import {procesarEliminacionesPendientes} from '../backend/eliminacion-cuenta';
import {S3Client,PutObjectCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {prefijoUsuario} from '../backend/servicios';
config({path:['.env.local','.env'],quiet:true});
const base=obtenerBase();
const origen='https://biblioteca.quantumhive.com.ar';
const archivo='.data/prueba-eliminacion.json';
mkdirSync('.data',{recursive:true});
const cuenta=existsSync(archivo)?JSON.parse(readFileSync(archivo,'utf8')):
  {email:`eliminacion-${randomUUID()}@example.com`,password:randomBytes(24).toString('base64url')+'Aa1!',id:null};
assert.match(cuenta.email,/^eliminacion-[a-f0-9-]+@example\.com$/);
const cookies=new Map<string,string>();
const s3=new S3Client({endpoint:process.env.AWS_ENDPOINT_URL_S3,region:process.env.AWS_REGION,forcePathStyle:true});
async function auth(ruta:string,cuerpo?:unknown) {
  const r=await fetch(`${origen}/api/neon-auth/${ruta}`,{method:cuerpo?'POST':'GET',headers:{Origin:origen,'Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join('; ')},body:cuerpo?JSON.stringify(cuerpo):undefined,signal:AbortSignal.timeout(45000)});
  for(const c of r.headers.getSetCookie()){const par=c.split(';')[0], i=par.indexOf('=');cookies.set(par.slice(0,i),par.slice(i+1));}
  if(!r.ok)throw Error(`AUTH_HTTP_${r.status}`);
  return r.json();
}
try {
  if(process.argv.includes('--comprobar-limpieza')) {
    assert.ok(cuenta.id);
    await procesarEliminacionesPendientes();
    const {rows:[estado]}=await base.query(`SELECT e.estado,e.ultimo_barrido_en,e.limpiar_desde,e.proximo_intento_en,e.ultimo_error,e.intentos,now() AS comprobado_en,EXISTS(SELECT 1 FROM neon_auth."user" WHERE id::text=e.usuario_id) AS identidad,
      (SELECT count(*)::int FROM biblioteca.perfiles WHERE usuario_id=e.usuario_id) AS perfiles,
      (SELECT count(*)::int FROM biblioteca.recursos WHERE usuario_id=e.usuario_id) AS recursos FROM biblioteca.eliminaciones_cuenta e WHERE usuario_id=$1`,[cuenta.id]);
    console.log(JSON.stringify(estado));
    assert.ok(['identidad_eliminada','completada'].includes(estado.estado));assert.ok(estado.ultimo_barrido_en,'Aún no ocurrió el barrido tras el drenaje.');assert.equal(estado.identidad,false);assert.equal(estado.perfiles,0);assert.equal(estado.recursos,0);
    const objetos=await s3.send(new ListObjectsV2Command({Bucket:process.env.BIBLIOTECA_BUCKET || 'uploads',Prefix:prefijoUsuario(cuenta.id)}));
    assert.equal(objetos.Contents?.length || 0,0);
    console.log('Almacenamiento propio de prueba vacío.');
  } else {
    const registrado=cuenta.id ? await auth('sign-in/email',{email:cuenta.email,password:cuenta.password})
      : await auth('sign-up/email',{email:cuenta.email,password:cuenta.password,name:'Prueba eliminación'});
    cuenta.id=registrado.user?.id || cuenta.id;
    assert.ok(cuenta.id);
    writeFileSync(archivo,JSON.stringify(cuenta),{mode:0o600});
    const credencial=await auth('token');assert.ok(credencial.token);
    const {default:app}=await import('../backend/api');
    const headers={Origin:origen,Authorization:`Bearer ${credencial.token}`,'Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join('; ')};
    const perfil=await app.request('/api/auth/me',{headers});
    assert.ok([200,403].includes(perfil.status));
    if(perfil.status===200){
      const recursoId=randomUUID();
      await base.query('INSERT INTO biblioteca.recursos(id,usuario_id,url_normalizada,datos) VALUES($1,$2,$3,$4)',[recursoId,cuenta.id,`https://example.com/prueba-eliminacion/${recursoId}`,{titulo:'Dato sintético para comprobar limpieza',estado_analisis:'recibido'}]);
      await s3.send(new PutObjectCommand({Bucket:process.env.BIBLIOTECA_BUCKET || 'uploads',Key:`${prefijoUsuario(cuenta.id)}${randomUUID()}.mp4`,Body:new Uint8Array(32),ContentType:'video/mp4'}));
    }
    const resultado=await app.request('/api/auth/account',{method:'DELETE',headers,body:JSON.stringify({confirmacionEmail:cuenta.email,password:cuenta.password})});
    const datos=await resultado.json();
    console.log(JSON.stringify({http:resultado.status,estado:datos.estado,codigo:datos.code || null,proximoIntentoEn:datos.proximoIntentoEn || null}));
    assert.equal(resultado.status,202);
    const rechazo=await app.request('/api/auth/me',{headers});assert.equal(rechazo.status,datos.requiereGestionIdentidad ? 403 : 401);
    const {rows:[evidencia]}=await base.query(`SELECT estado,limpiar_desde,NOT EXISTS(SELECT 1 FROM neon_auth."user" WHERE id::text=$1) AS identidad_eliminada FROM biblioteca.eliminaciones_cuenta WHERE usuario_id=$1`,[cuenta.id]);
    assert.equal(evidencia.identidad_eliminada,!datos.requiereGestionIdentidad);console.log(JSON.stringify(evidencia));
  }
} finally {cookies.clear();await base.end();}
