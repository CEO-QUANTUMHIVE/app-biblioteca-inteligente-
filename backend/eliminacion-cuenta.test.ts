import test from 'node:test';
import assert from 'node:assert/strict';
import {ListObjectsV2Command, DeleteObjectsCommand, type S3Client} from '@aws-sdk/client-s3';
import {solicitarEliminacionCuenta, borrarVideosPropios, segundosReintentoEliminacion} from './eliminacion-cuenta';
import {prefijoUsuario,ErrorServicio} from './servicios';

const usuario={id:'usuario-a',email:'persona@example.com'};
const peticion = new Request('https://app.example/api/auth/account',{method:'DELETE'});
const entrada={confirmacionEmail:usuario.email,password:'contraseña privada'};

test('el borrado confirma email y contraseña antes de registrar o eliminar identidad',async()=>{
  const pasos:string[]=[];
  const deps={
    async autenticarPassword(){pasos.push('password');},
    async registrar(){pasos.push('registrar');},
    async eliminarIdentidad(){pasos.push('identidad');},
    async confirmarIdentidad(){pasos.push('confirmar');return '2026-12-05T01:15:00Z';},
  };
  await assert.rejects(solicitarEliminacionCuenta(usuario,{...entrada,confirmacionEmail:'otra@example.com'},peticion,deps),{codigo:'CONFIRMACION_CUENTA_INVALIDA'});
  assert.deepEqual(pasos,[]);
  const resultado=await solicitarEliminacionCuenta(usuario,entrada,peticion,deps);
  assert.deepEqual(pasos,['password','registrar','identidad','confirmar']);
  assert.equal(resultado.estado,'pendiente');
  assert.ok(!JSON.stringify(resultado).includes(entrada.password));
});

test('si la identidad no se elimina no se informa finalización ni se inicia limpieza',async()=>{
  let confirmadas=0;
  await assert.rejects(solicitarEliminacionCuenta(usuario,entrada,peticion,{
    async autenticarPassword(){},async registrar(){},
    async eliminarIdentidad(){throw new Error('Auth no disponible');},
    async confirmarIdentidad(){confirmadas++;return '';},
  }));
  assert.equal(confirmadas,0);
});

test('Managed Auth sin delete-user conserva la solicitud autenticada y avisa gestión pendiente',async()=>{
  let registradas=0,confirmadas=0;
  const resultado=await solicitarEliminacionCuenta(usuario,entrada,peticion,{
    async autenticarPassword(){},async registrar(){registradas++;},
    async eliminarIdentidad(){throw new ErrorServicio('AUTH_DELETE_USER_404','Sin endpoint',401);},
    async confirmarIdentidad(){confirmadas++;return '';},
  });
  assert.equal(registradas,1);
  assert.equal(confirmadas,0);
  assert.equal(resultado.estado,'pendiente');
  assert.equal(resultado.requiereGestionIdentidad,true);
  assert.match(resultado.mensaje,/pendiente de gestión/);
});

test('el sweep verifica propietario antes de borrar y vuelve a listar hasta vacío',async()=>{
  const clave=`${prefijoUsuario(usuario.id)}11111111-1111-1111-1111-111111111111.mp4`;
  const comandos:any[]=[]; let listados=0;
  const cliente={async send(comando:any){comandos.push(comando);if(comando instanceof ListObjectsV2Command)return {Contents:listados++===0?[{Key:clave}]:[]};return {};}} as unknown as Pick<S3Client,'send'>;
  await borrarVideosPropios(usuario.id,cliente,'uploads');
  assert.equal(comandos.length,3);
  assert.equal(comandos[0].input.Prefix,prefijoUsuario(usuario.id));
  assert.ok(comandos[1] instanceof DeleteObjectsCommand);
  assert.deepEqual(comandos[1].input.Delete!.Objects,[{Key:clave}]);
  let borrados=0;
  const ajeno={async send(comando:any){if(comando instanceof ListObjectsV2Command)return {Contents:[{Key:'usuarios/ajeno/video.mp4'}]};borrados++;return {};}} as unknown as Pick<S3Client,'send'>;
  await assert.rejects(borrarVideosPropios(usuario.id,ajeno,'uploads'),{codigo:'VIDEO_NO_ENCONTRADO'});
  assert.equal(borrados,0);
});

test('un error parcial del almacenamiento conserva la posibilidad de reintento',async()=>{
  const clave=`${prefijoUsuario(usuario.id)}11111111-1111-1111-1111-111111111111.mp4`;
  const cliente={async send(comando:any){return comando instanceof ListObjectsV2Command?{Contents:[{Key:clave}]}:{Errors:[{Key:clave,Code:'InternalError'}]};}} as unknown as Pick<S3Client,'send'>;
  await assert.rejects(borrarVideosPropios(usuario.id,cliente,'uploads'),/ALMACENAMIENTO_ELIMINACION_INCOMPLETA/);
});

test('los fallos repetidos se posponen con backoff acotado para no ocupar siempre el lote',()=>{
  assert.equal(segundosReintentoEliminacion(0),60);
  assert.equal(segundosReintentoEliminacion(1),120);
  assert.equal(segundosReintentoEliminacion(5),1920);
  assert.equal(segundosReintentoEliminacion(30),3600);
});
