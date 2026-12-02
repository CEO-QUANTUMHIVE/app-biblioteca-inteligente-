import { strict as comprobar } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import { config as cargarEntorno } from 'dotenv';
import { functionBaseUrl } from '@neon/env';
import { createRealtimeClient, type SealedLiveQuery, type MaterializedLiveQuerySubscription } from '@neon/realtime/client';
import { WebSocket } from 'ws';
import { Pool } from 'pg';
import type { Ingesta, UserProfile } from '../src/shared/types';
import type { EstadoIngestaEnVivo } from '../backend/tiempo-real';

cargarEntorno({ path: '.env.local', quiet: true });
cargarEntorno({ path: '.env', quiet: true });

/** No imprime cuerpos de error externos: pueden incluir credenciales o URLs firmadas. */
class FalloPrueba extends Error {}
type Sesion = { token: string; perfil: UserProfile; cookies: Map<string, string> };
const resultados: Array<{ servicio: string; estado: 'APROBADO' | 'FALLÓ'; detalle: string }> = [];

async function verificar(servicio: string, trabajo: () => Promise<string>) {
  try {
    const detalle = await trabajo();
    resultados.push({ servicio, estado: 'APROBADO', detalle });
    console.log(`APROBADO ${servicio}: ${detalle}`);
  } catch (error) {
    const detalle = error instanceof FalloPrueba ? error.message : 'La comprobación no pudo completarse; no se considera aprobada.';
    resultados.push({ servicio, estado: 'FALLÓ', detalle });
    console.error(`FALLÓ ${servicio}: ${detalle}`);
    process.exitCode = 1;
  }
}

function direccionApi() {
  if (process.env.NEON_PRUEBA_API_URL) return process.env.NEON_PRUEBA_API_URL.replace(/\/+$/, '');
  try { return functionBaseUrl(process.env.NEON_PRUEBA_FUNCION || 'biblioteca'); }
  catch { throw new FalloPrueba('Falta NEON_PRUEBA_API_URL o las variables de Neon Functions.'); }
}

let api: string;
try { api = direccionApi(); }
catch (error) {
  console.error(error instanceof FalloPrueba ? error.message : 'No hay URL de la API.');
  process.exit(1);
}

async function peticion(ruta: string, sesion?: Sesion, metodo = 'GET', cuerpo?: unknown, esperado?: number) {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${api}${ruta}`, {
      method: metodo,
      headers: {
        ...(sesion ? { Authorization: `Bearer ${sesion.token}` } : {}),
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        'X-Requested-With': 'BibliotecaInteligente',
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(45_000),
    });
  } catch { throw new FalloPrueba('La API no respondió dentro del plazo de 45 segundos.'); }
  if (esperado !== undefined) {
    if (respuesta.status !== esperado) throw new FalloPrueba(`HTTP ${respuesta.status}; se esperaba ${esperado}.`);
    return respuesta;
  }
  if (!respuesta.ok) throw new FalloPrueba(`La API devolvió HTTP ${respuesta.status}; no se contó como éxito.`);
  return respuesta;
}

async function json<T = Record<string, unknown>>(ruta: string, sesion?: Sesion, metodo = 'GET', cuerpo?: unknown): Promise<T> {
  const respuesta = await peticion(ruta, sesion, metodo, cuerpo);
  if (!respuesta.headers.get('content-type')?.includes('application/json')) {
    throw new FalloPrueba('Se recibió HTML u otro formato en lugar de JSON de la API.');
  }
  return respuesta.json() as Promise<T>;
}

function guardarCookies(respuesta: Response, cookies: Map<string, string>) {
  for (const cookie of respuesta.headers.getSetCookie()) {
    const pareja = cookie.split(';', 1)[0];
    const separador = pareja.indexOf('=');
    if (separador > 0) cookies.set(pareja.slice(0, separador), pareja.slice(separador + 1));
  }
}

async function autenticar(ruta: string, cookies: Map<string, string>, cuerpo?: unknown) {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new FalloPrueba('Falta NEON_AUTH_BASE_URL: Auth no está aprovisionado en este entorno.');
  const respuesta = await fetch(`${base.replace(/\/+$/, '')}${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: {
      Origin: process.env.NEON_PRUEBA_ORIGEN || 'http://localhost:3000',
      Cookie: Array.from(cookies, ([clave, valor]) => `${clave}=${valor}`).join('; '),
      ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(30_000),
  });
  guardarCookies(respuesta, cookies);
  if (!respuesta.ok) throw new FalloPrueba(`Neon Auth ${ruta} devolvió HTTP ${respuesta.status}. Si exige verificar email, usar cuentas de prueba verificadas.`);
  return respuesta.json() as Promise<Record<string, any>>;
}

async function crearSesion(sufijo: string): Promise<Sesion> {
  const cookies = new Map<string, string>();
  const email = `prueba-biblioteca-${randomUUID()}-${sufijo}@example.invalid`;
  const password = `${randomBytes(24).toString('base64url')}Aa9!`;
  await autenticar('/sign-up/email', cookies, { name: `Prueba Neon ${sufijo}`, email, password });
  // Se comprueba también el ingreso con contraseña, no sólo el alta automática.
  await autenticar('/sign-out', cookies, {});
  cookies.clear();
  await autenticar('/sign-in/email', cookies, { email, password });
  const datos = await autenticar('/token', cookies);
  if (typeof datos.token !== 'string') throw new FalloPrueba('Auth no entregó un JWT verificable para Functions.');
  const sesion = { token: datos.token, perfil: null as unknown as UserProfile, cookies };
  sesion.perfil = (await json<{ user: UserProfile }>('/api/auth/me', sesion)).user;
  if (!sesion.perfil?.id) throw new FalloPrueba('Functions no pudo identificar la sesión recién creada.');
  return sesion;
}

async function esperarInstantanea(
  suscripcion: MaterializedLiveQuerySubscription<EstadoIngestaEnVivo>,
  criterio: (filas: readonly EstadoIngestaEnVivo[]) => boolean,
) {
  await new Promise<void>((resolver, rechazar) => {
    const temporizador = setTimeout(() => {
      quitar();
      rechazar(new FalloPrueba('Realtime no entregó los datos esperados en 25 segundos.'));
    }, 25_000);
    const revisar = () => {
      const instantanea = suscripcion.getSnapshot();
      if (instantanea.status === 'error') {
        clearTimeout(temporizador);
        quitar();
        rechazar(new FalloPrueba('Realtime rechazó la suscripción; revisar habilitación, tablas y origen permitido.'));
      } else if (instantanea.status === 'live' && instantanea.data && criterio(instantanea.data)) {
        clearTimeout(temporizador);
        quitar();
        resolver();
      }
    };
    const quitar = suscripcion.onChange(revisar);
    revisar();
  });
}

await verificar('Functions / sin sesión', async () => {
  await peticion('/api/salud');
  await peticion('/api/recursos', undefined, 'GET', undefined, 401);
  await peticion('/api/tiempo-real/ingestas', undefined, 'POST', {}, 401);
  return 'API responde y rechaza lecturas privadas y sellado anónimo con HTTP 401.';
});

if (!process.argv.includes('--crear-datos-prueba')) {
  console.error('Pendiente: usar --crear-datos-prueba para crear dos cuentas desechables, filas y un objeto de prueba. No se prueba E2E sin esos datos reales.');
  process.exitCode = 1;
} else {
  let sesionA: Sesion | undefined;
  let sesionB: Sesion | undefined;
  let ingestaA: Ingesta | undefined;
  let ingestaB: Ingesta | undefined;
  let coleccionId: string | undefined;

  await verificar('Neon Auth', async () => {
    sesionA = await crearSesion('A');
    sesionB = await crearSesion('B');
    comprobar.notEqual(sesionA.perfil.id, sesionB.perfil.id);
    return 'Dos altas, cierres e ingresos reales; sus JWT identifican dos bibliotecas distintas.';
  });

  const requerirSesiones = () => {
    if (!sesionA || !sesionB) throw new FalloPrueba('Depende del inicio de sesión real de ambas cuentas, que todavía no se completó.');
    return [sesionA, sesionB] as const;
  };

  await verificar('Postgres / persistencia y aislamiento', async () => {
    const [a, b] = requerirSesiones();
    const nombre = `Verificación ${randomUUID()}`;
    const creada = await json<{ coleccion: { id: string } }>('/api/colecciones', a, 'POST', { nombre });
    coleccionId = creada.coleccion.id;
    const propias = await json<{ colecciones: Array<{ id: string }> }>('/api/colecciones', a);
    const ajenas = await json<{ colecciones: Array<{ id: string }> }>('/api/colecciones', b);
    comprobar.ok(propias.colecciones.some((c) => c.id === coleccionId));
    comprobar.ok(!ajenas.colecciones.some((c) => c.id === coleccionId));
    await peticion(`/api/colecciones/${coleccionId}`, b, 'PATCH', { nombre: 'Acceso que debe rechazarse' }, 404);
    if (!process.env.DATABASE_URL) throw new FalloPrueba('La API respondió, pero falta DATABASE_URL para confirmar persistencia real en PostgreSQL.');
    const base = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    try {
      const filas = await base.query('SELECT id FROM biblioteca.colecciones WHERE id = $1 AND usuario_id = $2', [coleccionId, a.perfil.id]);
      comprobar.equal(filas.rowCount, 1);
    } finally { await base.end(); }
    const claveA = randomUUID();
    ingestaA = await json<Ingesta>('/api/ingestas', a, 'POST', { url: `https://www.instagram.com/reel/Prueba${claveA.replace(/-/g, '')}/`, idempotency_key: claveA });
    const repetida = await json<Ingesta>('/api/ingestas', a, 'POST', { url: ingestaA.url_original, idempotency_key: claveA });
    comprobar.equal(repetida.id, ingestaA.id);
    ingestaB = await json<Ingesta>('/api/ingestas', b, 'POST', { url: `https://www.instagram.com/reel/Prueba${randomUUID().replace(/-/g, '')}/`, idempotency_key: randomUUID() });
    await peticion(`/api/ingestas/${ingestaA.id}`, b, 'GET', undefined, 404);
    if (ingestaA.recurso_id) await peticion(`/api/recursos/${ingestaA.recurso_id}`, b, 'GET', undefined, 404);
    comprobar.notEqual(ingestaA.estado, 'guardado');
    return 'Colección confirmada por SQL, datos privados, acceso cruzado denegado e ingesta idempotente sin análisis inventado.';
  });

  await verificar('Object Storage', async () => {
    const [a, b] = requerirSesiones();
    const contenido = new TextEncoder().encode(`Prueba de almacenamiento privado ${randomUUID()}`);
    const subida = await json<{ clave: string; url: string; cabeceras?: Record<string, string> }>('/api/archivos/subida', a, 'POST', { nombre: 'prueba-almacenamiento.mp4', tipo: 'video/mp4', tamano: contenido.byteLength });
    const envio = await fetch(subida.url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', ...subida.cabeceras }, body: contenido, signal: AbortSignal.timeout(30_000) });
    if (!envio.ok) throw new FalloPrueba(`El PUT real al bucket devolvió HTTP ${envio.status}.`);
    const lectura = await json<{ url: string }>(`/api/archivos/lectura?clave=${encodeURIComponent(subida.clave)}`, a);
    const recuperada = await fetch(lectura.url, { signal: AbortSignal.timeout(30_000) });
    if (!recuperada.ok) throw new FalloPrueba(`El GET real al bucket devolvió HTTP ${recuperada.status}.`);
    comprobar.deepEqual(new Uint8Array(await recuperada.arrayBuffer()), contenido);
    const ajena = await fetch(`${api}/api/archivos/lectura?clave=${encodeURIComponent(subida.clave)}`, {
      headers: { Authorization: `Bearer ${b.token}` }, signal: AbortSignal.timeout(15_000),
    });
    comprobar.ok(ajena.status === 403 || ajena.status === 404, 'No se debe firmar una clave de otro usuario.');
    const publica = new URL(lectura.url);
    publica.search = '';
    const anonima = await fetch(publica, { signal: AbortSignal.timeout(30_000) });
    comprobar.ok(anonima.status === 401 || anonima.status === 403);
    return 'PUT y GET reales conservan bytes; bucket privado y otro usuario sin permiso de firma. El objeto contiene sólo texto de prueba, no es evidencia audiovisual.';
  });

  await verificar('Realtime', async () => {
    const [a, b] = requerirSesiones();
    if (!ingestaA || !ingestaB) throw new FalloPrueba('Depende de las ingestas de prueba reales.');
    type Consulta = { url: string; consulta: SealedLiveQuery<EstadoIngestaEnVivo> };
    const consultaA = await json<Consulta>('/api/tiempo-real/ingestas', a, 'POST', {});
    const consultaB = await json<Consulta>('/api/tiempo-real/ingestas', b, 'POST', {});
    // ws permite enviar Origin igual que el navegador; el servicio aplica allowedOrigins.
    const opciones = { webSocketFactory: (url: string, protocolos: string | string[]) => new WebSocket(url, protocolos, { origin: process.env.NEON_PRUEBA_ORIGEN || 'http://localhost:3000' }) };
    const clienteA = createRealtimeClient({ url: consultaA.url, ...opciones });
    const clienteB = createRealtimeClient({ url: consultaB.url, ...opciones });
    const suscripcionA = clienteA.subscribe(consultaA.consulta);
    const suscripcionB = clienteB.subscribe(consultaB.consulta);
    try {
      await Promise.all([
        esperarInstantanea(suscripcionA, (filas) => filas.some((f) => f.id === ingestaA!.id)),
        esperarInstantanea(suscripcionB, (filas) => filas.some((f) => f.id === ingestaB!.id)),
      ]);
      comprobar.ok(!suscripcionA.getSnapshot().data?.some((f) => f.id === ingestaB!.id));
      comprobar.ok(!suscripcionB.getSnapshot().data?.some((f) => f.id === ingestaA!.id));
      const nueva = await json<Ingesta>('/api/ingestas', a, 'POST', { url: `https://www.instagram.com/reel/Prueba${randomUUID().replace(/-/g, '')}/`, idempotency_key: randomUUID() });
      await esperarInstantanea(suscripcionA, (filas) => filas.some((f) => f.id === nueva.id));
      const renovada = await json<Consulta>('/api/tiempo-real/ingestas', a, 'POST', {});
      await suscripcionA.renew(renovada.consulta);
      comprobar.ok(!suscripcionB.getSnapshot().data?.some((f) => f.id === nueva.id));
      return 'Dos consultas selladas aisladas, instantánea inicial, inserción recibida por WebSocket y renovación autenticada.';
    } finally {
      suscripcionA.unsubscribe();
      suscripcionB.unsubscribe();
      clienteA.close();
      clienteB.close();
    }
  });

  await verificar('IA / catálogo del proveedor seleccionado', async () => {
    const [a] = requerirSesiones();
    const respuesta = await json<any>('/api/ia/modelos', a);
    const modelos = Array.isArray(respuesta) ? respuesta : respuesta.modelos || respuesta.data;
    comprobar.ok(Array.isArray(modelos) && modelos.length > 0);
    return 'Catálogo real accesible. Esta comprobación por sí sola no demuestra una inferencia.';
  });

  await verificar('IA / inferencia del asistente', async () => {
    const [a] = requerirSesiones();
    const conversacion = await json<{ conversacion: { id: string } }>('/api/conversaciones', a, 'POST', { recurso_contexto_id: null });
    const respuesta = await json<any>(`/api/conversaciones/${conversacion.conversacion.id}/mensajes`, a, 'POST', { texto: '¿Cómo puedo organizar mi biblioteca si todavía no hay videos analizados? No inventes contenidos.', recurso_contexto_id: null, idempotency_key: randomUUID() });
    const mensaje = respuesta.mensaje || respuesta;
    comprobar.ok(typeof mensaje.texto === 'string' && mensaje.texto.length > 0);
    comprobar.ok(Array.isArray(mensaje.referencias) && mensaje.referencias.length === 0);
    const guardados = await json<{ mensajes: Array<{ rol: string; texto: string }> }>(`/api/conversaciones/${conversacion.conversacion.id}/mensajes`, a);
    comprobar.ok(guardados.mensajes.some((m) => m.rol === 'assistant' && m.texto === mensaje.texto));
    return 'El proveedor respondió y la conversación quedó persistida sin referencias inventadas. No se compraron créditos.';
  });

  for (const sesion of [sesionA, sesionB]) {
    if (sesion) {
      try { await autenticar('/sign-out', sesion.cookies, {}); }
      catch { console.error('No se pudo cerrar una sesión de prueba; no se eliminaron cuentas ni datos.'); process.exitCode = 1; }
    }
  }
}

const aprobados = resultados.filter((r) => r.estado === 'APROBADO').length;
console.log(`Resultado: ${aprobados}/${resultados.length} comprobaciones aprobadas. Las comprobaciones pendientes o fallidas impiden declarar todos los servicios operativos.`);
