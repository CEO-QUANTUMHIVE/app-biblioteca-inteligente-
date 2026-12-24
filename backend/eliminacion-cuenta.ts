import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { obtenerBase, transaccion } from './base';
import { ErrorServicio, prefijoUsuario, validarClaveVideo } from './servicios';

type Usuario = {id: string; email: string};
type Entrada = {confirmacionEmail?: unknown; password?: unknown};
type Dependencias = {
  autenticarPassword(usuario: Usuario, password: string, peticion: Request): Promise<void>;
  registrar(usuarioId: string): Promise<void>;
  eliminarIdentidad(password: string, peticion: Request): Promise<void>;
  confirmarIdentidad(usuarioId: string): Promise<string>;
};

/** No se almacena ni registra la contraseña o las cookies. */
export async function solicitarEliminacionCuenta(usuario: Usuario, entrada: Entrada, peticion: Request,
  dependencias: Dependencias = dependenciasReales) {
  if (!usuario.email || typeof entrada?.confirmacionEmail !== 'string' ||
    entrada.confirmacionEmail.trim().toLowerCase() !== usuario.email.toLowerCase()) {
    throw new ErrorServicio('CONFIRMACION_CUENTA_INVALIDA', 'Confirmá el correo de tu cuenta.', 422);
  }
  if (typeof entrada.password !== 'string' || !entrada.password || entrada.password.length > 1024) {
    throw new ErrorServicio('REAUTENTICACION_REQUERIDA', 'Ingresá tu contraseña para confirmar la eliminación.', 422);
  }
  await dependencias.autenticarPassword(usuario, entrada.password, peticion);
  await dependencias.registrar(usuario.id);
  try { await dependencias.eliminarIdentidad(entrada.password, peticion); }
  catch (error) {
    if (error instanceof ErrorServicio && error.codigo==='AUTH_DELETE_USER_404') {
      return {estado:'pendiente',requiereGestionIdentidad:true,
        mensaje:'Solicitud recibida; tu acceso quedó bloqueado. La eliminación de identidad está pendiente de gestión.'};
    }
    throw error;
  }
  const proximoIntentoEn = await dependencias.confirmarIdentidad(usuario.id);
  return {estado: 'pendiente', mensaje: 'Tu acceso fue revocado. La eliminación de tus datos continuará automáticamente después de 15 minutos para cerrar las operaciones en curso.', proximoIntentoEn};
}

async function solicitarAuth(ruta: 'get-session'|'verify-password'|'delete-user', peticion: Request, password?: string) {
  const base = new URL(process.env.NEON_AUTH_BASE_URL || '');
  if (base.protocol !== 'https:' || !base.pathname.endsWith('/auth') || base.username || base.password) {
    throw new ErrorServicio('AUTH_CONFIGURACION_INVALIDA', 'No se pudo verificar la identidad.');
  }
  const origen = peticion.headers.get('Origin');
  const permitidos = new Set((process.env.ORIGENES_PERMITIDOS || process.env.URL_APLICACION ||
    'https://biblioteca.quantumhive.com.ar,https://app-biblioteca-inteligente.sergiopalomba05.workers.dev,http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173').split(',').map(x=>x.trim()));
  if (!origen || !permitidos.has(origen)) throw new ErrorServicio('ORIGEN_NO_AUTORIZADO', 'El origen no está autorizado.', 403);
  const headers = new Headers({Origin: origen, 'Content-Type':'application/json', 'x-neon-auth-middleware':'true'});
  const autorizacion = peticion.headers.get('authorization');
  if (autorizacion && autorizacion.length<=8192) headers.set('Authorization',autorizacion);
  // Sólo cookies del proveedor; nunca se acepta un identificador de usuario del cliente.
  const cookies = (peticion.headers.get('cookie') || '').split(';').map(x=>x.trim())
    .filter(x=>/^(?:__Secure-|__Host-)?neon-auth[._-][^=]*=/.test(x)).join('; ');
  if (!cookies) throw new ErrorServicio('REAUTENTICACION_REQUERIDA', 'Volvé a iniciar sesión antes de eliminar la cuenta.', 401);
  headers.set('Cookie', cookies);
  let respuesta: Response;
  try {
    respuesta = await fetch(`${base.toString().replace(/\/$/,'')}/${ruta}`, {
      method: ruta === 'get-session' ? 'GET':'POST', headers,
      body: ruta === 'get-session' ? undefined : JSON.stringify({password}),
      redirect:'error', signal:AbortSignal.timeout(30_000),
    });
  } catch { throw new ErrorServicio('AUTH_NO_RESPONDE', 'No se pudo confirmar la eliminación. Reintentá más tarde.'); }
  const datos = await respuesta.json().catch(()=>null);
  if (!respuesta.ok) {
    const operacion = ruta.toUpperCase().replaceAll('-','_');
    // Diagnóstico acotado: ruta fija, HTTP y código del proveedor; nunca mensaje/cookies/cuerpo.
    const codigo = typeof datos?.code==='string' && /^[A-Z0-9_]{1,80}$/.test(datos.code) ? datos.code : 'SIN_CODIGO';
    console.warn('Eliminación Auth',JSON.stringify({operacion,estado:respuesta.status,codigo}));
    throw new ErrorServicio(`AUTH_${operacion}_${respuesta.status}`, 'No se pudo verificar tu contraseña o sesión.', respuesta.status === 429 ? 429 : 401);
  }
  return datos;
}

const dependenciasReales: Dependencias = {
  async autenticarPassword(usuario, password, peticion) {
    const sesion = await solicitarAuth('get-session', peticion);
    if (sesion?.user?.id !== usuario.id) throw new ErrorServicio('SESION_NO_COINCIDE', 'La sesión no corresponde a tu cuenta.', 401);
    const verificacion = await solicitarAuth('verify-password', peticion, password);
    if (verificacion?.status !== true) throw new ErrorServicio('REAUTENTICACION_RECHAZADA', 'La contraseña no se pudo verificar.', 401);
  },
  registrar: (usuarioId) => transaccion(async cliente => {
    await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`biblioteca:${usuarioId}`]);
    const existente = await cliente.query('SELECT 1 FROM biblioteca.eliminaciones_cuenta WHERE usuario_id=$1',[usuarioId]);
    if (existente.rowCount) return;
    // Invalida leases: los workers en vuelo ya no pueden publicar resultados.
    await cliente.query(`UPDATE biblioteca.ingestas SET estado='fallido',arrendamiento_id=null,arrendamiento_vence_en=null,
      error_publico='Cuenta en eliminación',ultimo_codigo_error='CUENTA_EN_ELIMINACION'
      WHERE usuario_id=$1 AND estado NOT IN ('guardado','duplicado')`, [usuarioId]);
    await cliente.query('INSERT INTO biblioteca.eliminaciones_cuenta(usuario_id) VALUES($1)', [usuarioId]);
  }),
  async eliminarIdentidad(password, peticion) {
    const resultado = await solicitarAuth('delete-user', peticion, password);
    if (resultado?.success !== true || resultado?.message !== 'User deleted') {
      throw new ErrorServicio('ELIMINACION_IDENTIDAD_PENDIENTE', 'La identidad aún no fue eliminada. Reintentá después de completar la verificación del proveedor.');
    }
  },
  async confirmarIdentidad(usuarioId) {
    const {rows:[fila]} = await obtenerBase().query(`UPDATE biblioteca.eliminaciones_cuenta SET estado='identidad_eliminada',ultimo_error=null
      WHERE usuario_id=$1 RETURNING limpiar_desde`, [usuarioId]);
    return new Date(fila.limpiar_desde).toISOString();
  },
};

export async function borrarVideosPropios(usuarioId: string, cliente: Pick<S3Client,'send'>, bucket: string) {
  const prefijo = prefijoUsuario(usuarioId);
  // Se vuelve a leer la primera página: no saltar objetos por borrar mientras se pagina.
  for (let pagina=0; pagina<1000; pagina++) {
    const listado = await cliente.send(new ListObjectsV2Command({Bucket:bucket, Prefix:prefijo, MaxKeys:1000}));
    const claves = (listado.Contents || []).map(objeto=>validarClaveVideo(usuarioId, objeto.Key || ''));
    if (!claves.length) return;
    const resultado = await cliente.send(new DeleteObjectsCommand({Bucket:bucket, Delete:{Objects:claves.map(Key=>({Key})), Quiet:true}}));
    if (resultado.Errors?.length) throw new Error('ALMACENAMIENTO_ELIMINACION_INCOMPLETA');
  }
  throw new Error('ALMACENAMIENTO_ELIMINACION_PAGINAS_AGOTADAS');
}

/** Cron durable: sólo solicitudes autenticadas cuyo período de drenaje terminó. */
export const CONSULTA_ELIMINACIONES_PENDIENTES = `SELECT usuario_id,intentos FROM biblioteca.eliminaciones_cuenta
    WHERE estado IN ('solicitada','identidad_eliminada') AND limpiar_desde<=now() AND proximo_intento_en<=now()
      AND NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id::text=usuario_id)
    ORDER BY proximo_intento_en,solicitada_en LIMIT 3`;

export function segundosReintentoEliminacion(intentos: number): number {
  return Math.min(3600,60 * 2 ** Math.min(10,Math.max(0,intentos)));
}

export async function procesarEliminacionesPendientes() {
  const base = obtenerBase();
  const pendientes = await base.query(CONSULTA_ELIMINACIONES_PENDIENTES);
  let completadas=0;
  for (const {usuario_id:usuarioId,intentos} of pendientes.rows) {
    const cliente = await base.connect();
    let bloqueo=false;
    try {
      const {rows:[candado]} = await cliente.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS obtenido', [`eliminar:${usuarioId}`]);
      bloqueo=!!candado.obtenido;
      if (!bloqueo) continue;
      // Una respuesta exitosa de Auth pudo perderse: comprobar ausencia también cubre ese caso en reintento.
      const identidad = await cliente.query('SELECT 1 FROM neon_auth."user" WHERE id::text=$1', [usuarioId]);
      if (identidad.rowCount) throw new Error('IDENTIDAD_AUN_PRESENTE');
      const s3 = new S3Client({endpoint:process.env.AWS_ENDPOINT_URL_S3,region:process.env.AWS_REGION,forcePathStyle:true,maxAttempts:2});
      await borrarVideosPropios(usuarioId,s3,process.env.BIBLIOTECA_BUCKET || 'uploads');
      await cliente.query('BEGIN');
      for (const tabla of ['acciones','mensajes','conversaciones','recurso_categorias','recurso_colecciones','ingestas','recursos','categorias','colecciones','preferencias']) {
        await cliente.query(`DELETE FROM biblioteca.${tabla} WHERE usuario_id=$1`, [usuarioId]);
      }
      // Retención técnica mínima: borrar una cuenta no libera cupo global ya
      // consumido. El barrido final de 24h elimina también este ledger expirado.
      await cliente.query(`DELETE FROM biblioteca.solicitudes_ia WHERE usuario_id=$1 AND created_at<=now()-interval '24 hours'`,[usuarioId]);
      // El código puede publicarse antes que la migración 007.
      const mapas = await cliente.query("SELECT to_regclass('biblioteca.mapas') AS tabla");
      if (mapas.rows[0]?.tabla) await cliente.query('DELETE FROM biblioteca.mapas WHERE usuario_id=$1',[usuarioId]);
      // uso_diario es una tabla opcional de la capa de pago, aún no habilitada.
      const uso = await cliente.query("SELECT to_regclass('biblioteca.uso_diario') AS tabla");
      if (uso.rows[0]?.tabla) await cliente.query('DELETE FROM biblioteca.uso_diario WHERE usuario_id=$1',[usuarioId]);
      await cliente.query('DELETE FROM biblioteca.perfiles WHERE usuario_id=$1',[usuarioId]);
      // No dar por terminada la limpieza con la primera página vacía: barrer
      // durante 24h cubre cargas tardías iniciadas antes de revocar el acceso.
      const terminado = await cliente.query(`UPDATE biblioteca.eliminaciones_cuenta SET
        estado=CASE WHEN verificar_hasta<=now() THEN 'completada' ELSE 'identidad_eliminada' END,
        completada_en=CASE WHEN verificar_hasta<=now() THEN now() ELSE null END,
        ultimo_barrido_en=now(),intentos=0,ultimo_error=null,
        proximo_intento_en=greatest(now(),least(now()+interval '15 minutes',verificar_hasta))
        WHERE usuario_id=$1 RETURNING estado`,[usuarioId]);
      await cliente.query('COMMIT');
      if (terminado.rows[0]?.estado==='completada') completadas++;
    } catch {
      await cliente.query('ROLLBACK').catch(()=>{});
      await base.query(`UPDATE biblioteca.eliminaciones_cuenta SET ultimo_error='ELIMINACION_REINTENTO_REQUERIDO',
        proximo_intento_en=now()+make_interval(secs=>$2::int),intentos=intentos+1
        WHERE usuario_id=$1`,[usuarioId,segundosReintentoEliminacion(Number(intentos))]);
    } finally {
      if (bloqueo) await cliente.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[`eliminar:${usuarioId}`]);
      cliente.release();
    }
  }
  return {completadas};
}
