import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { autenticar, type EntornoBiblioteca } from './autenticacion';
import { asegurarPerfil, crearRutasDominio, obtenerIngesta, reclamarIngesta, guardarAnalisisIngesta, fallarIngesta } from './dominio';
import { crearSubidaVideo, firmarLecturaVideo, comprobarVideo, prepararVideoParaAnalisis, analizarVideoAlmacenado, responderAsistente, listarModelosDisponibles, ErrorServicio } from './servicios';
import { obtenerConsultaIngestas } from './tiempo-real';
import { conCupoIA } from './cupos';
import { ErrorAlibaba } from './alibaba';
import { ErrorAzure } from './azure';
import { ErrorCuadrosVideo } from './cuadros-video';
import { reenviarAuth } from './proxy-auth';
import { parseTriggerDelivery } from '@neon/functions/triggers';
import { despertarProcesador, procesarEnCola } from './ejecutor';
import { rateLimitGlobal, rateLimitAuth, rateLimitSubida, rateLimitAnalisis } from './rate-limit';
import { solicitarEliminacionCuenta } from './eliminacion-cuenta';

const aplicacion = new Hono<EntornoBiblioteca>();
const origenes = new Set((process.env.ORIGENES_PERMITIDOS ||
  'https://biblioteca.quantumhive.com.ar,https://app-biblioteca-inteligente.sergiopalomba05.workers.dev,http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173').split(',').map((valor) => valor.trim()));
aplicacion.use('*', cors({
  origin: (origen) => origenes.has(origen) ? origen : undefined,
  credentials: true,
  allowHeaders: ['Authorization', 'Content-Type', 'X-Requested-With'],
  allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  exposeHeaders: ['Retry-After'],
}));
aplicacion.use('*', bodyLimit({ maxSize: 128 * 1024 }));
aplicacion.use('*', async (contexto, siguiente) => {
  contexto.header('Cache-Control', 'no-store');
  contexto.header('X-Content-Type-Options', 'nosniff');
  await siguiente();
});
aplicacion.use('*', rateLimitGlobal);
aplicacion.use('/api/neon-auth/*', rateLimitAuth);
aplicacion.get('/api/salud', (contexto) => contexto.json({ servicio: 'biblioteca', estado: 'disponible', pipeline:'omni-inline-v1' }));

// Asset Links para TWA (sin autenticar, sin rate limit agresivo)
aplicacion.get('/.well-known/assetlinks.json', (contexto) => {
  const huellas = (process.env.ANDROID_CERTIFICADOS_SHA256 || '').split(',').map(valor=>valor.trim()).filter(Boolean);
  if (huellas.some(valor=>!/^([A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(valor))) {
    return contexto.json({error:'La firma Android requiere configuración válida.'},503);
  }
  const assetLinks = huellas.length ? [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name:'ar.com.quantumhive.biblioteca',sha256_cert_fingerprints:huellas }
  }] : [];
  return contexto.json(assetLinks, 200, { 'Content-Type': 'application/json' });
});
aplicacion.all('/api/neon-auth/*', (contexto) => reenviarAuth(contexto.req.raw));

// La primera versión es gratuita. Estas rutas no acceden a Stripe ni a la
// base de suscripciones hasta que se implemente la capa de pago.
for (const ruta of ['/api/stripe/webhook', '/api/suscripcion/*']) {
  aplicacion.all(ruta, (contexto) => contexto.json({
    error: 'Los pagos todavía no están habilitados. Podés usar la versión gratuita.',
    code: 'PAGOS_NO_HABILITADOS',
  }, 503));
}

// El proxy de Functions quita x-neon-* enviados por visitantes. Sólo el
// disparador de Neon puede entregar el encabezado validado por este parser.
aplicacion.post('/interno/procesar', async (contexto) => {
  const entrega = await parseTriggerDelivery(contexto.req.raw);
  if (!entrega.ok) return contexto.json({error:'Invocación de procesamiento no autorizada.'}, 401);
  if (entrega.invocation.type !== 'schedule' || entrega.invocation.trigger.name !== 'procesar-ingestas') {
    return contexto.json({error:'Disparador de procesamiento no permitido.'}, 403);
  }
  return contexto.json(await procesarEnCola());
});

// El POST del sistema Android no tiene JWT. Se conserva el enlace y la página
// autenticada realiza la ingesta, incluso después del inicio de sesión.
aplicacion.post('/share-target', async (contexto) => {
  const formulario = await contexto.req.parseBody();
  const parametros = new URLSearchParams();
  for (const campo of ['url', 'text', 'title']) {
    const valor = formulario[campo];
    if (typeof valor === 'string') parametros.set(campo, valor.slice(0, 8000));
  }
  const destino = new URL('/recibir', process.env.URL_APLICACION || 'http://localhost:3000');
  destino.search = parametros.toString();
  return contexto.redirect(destino.toString(), 303);
});

aplicacion.use('/api/*', autenticar);
aplicacion.get('/api/auth/me', async (contexto) => contexto.json({ user: await asegurarPerfil(contexto.get('usuario')) }));
aplicacion.post('/api/auth/logout', (contexto) => contexto.body(null, 204));
aplicacion.delete('/api/auth/account', async (contexto) => contexto.json(
  await solicitarEliminacionCuenta(contexto.get('usuario'), await contexto.req.json(), contexto.req.raw), 202));
aplicacion.post('/api/tiempo-real/ingestas', async (contexto) => contexto.json(await obtenerConsultaIngestas(contexto.get('usuario').id)));
aplicacion.post('/api/archivos/subida', rateLimitSubida, async (contexto) => {
  const entrada = await contexto.req.json();
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) throw new HTTPException(400, {message:'Se esperaba una solicitud de subida.'});
  return contexto.json(await crearSubidaVideo(contexto.get('usuario').id, entrada));
});
aplicacion.get('/api/archivos/lectura', async (contexto) => contexto.json({
  url: await firmarLecturaVideo(contexto.get('usuario').id, contexto.req.query('clave') || ''),
}));
aplicacion.get('/api/ia/modelos', async (contexto) => contexto.json({ modelos: await listarModelosDisponibles() }));
aplicacion.post('/api/ingestas/:id/video', rateLimitAnalisis, async (contexto) => {
  const usuarioId = contexto.get('usuario').id;
  const ingestaId = contexto.req.param('id');
  const entrada = await contexto.req.json();
  if (!entrada || typeof entrada !== 'object' || typeof entrada.clave !== 'string') throw new HTTPException(400, {message:'Falta la referencia privada del video.'});
  const { clave } = entrada;
  await obtenerIngesta(usuarioId, ingestaId);
  await comprobarVideo(usuarioId, clave);
  await prepararVideoParaAnalisis(usuarioId, clave);
  const ingesta = await reclamarIngesta(usuarioId, ingestaId);
  try {
    const analisis = await conCupoIA(usuarioId, () => analizarVideoAlmacenado(usuarioId, clave));
    return contexto.json(await guardarAnalisisIngesta(usuarioId, ingestaId, analisis, clave, ingesta.arrendamiento_id));
  } catch (error) {
    const mensaje = error instanceof ErrorServicio || error instanceof ErrorAzure || error instanceof ErrorCuadrosVideo ? error.message : 'El análisis no se pudo completar. Podés reintentarlo.';
    await fallarIngesta(usuarioId, ingesta.id, mensaje, ingesta.arrendamiento_id);
    throw error;
  }
});
aplicacion.route('/', crearRutasDominio({
  alEncolar: despertarProcesador,
  responderAsistente: (entrada, usuarioId) =>
    conCupoIA(usuarioId, () => responderAsistente(entrada)).then((respuesta) => ({ ...respuesta, acciones_propuestas: [] as [] })),
}));
aplicacion.notFound((contexto) => contexto.json({ error: 'No se encontró esa operación.' }, 404));
aplicacion.onError((error, contexto) => {
  if (error instanceof ErrorServicio || error instanceof ErrorAlibaba || error instanceof ErrorAzure || error instanceof ErrorCuadrosVideo) {
    if (error.reintentarEnSegundos) contexto.header('Retry-After', String(error.reintentarEnSegundos));
    return contexto.json({ error: error.message, code: error.codigo }, error.estado as 400);
  }
  if (error instanceof HTTPException) return contexto.json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return contexto.json({ error: 'La solicitud no tiene un JSON válido.' }, 400);
  console.error('Error de biblioteca:', error.name);
  return contexto.json({ error: 'La operación no se pudo completar. Probá nuevamente.' }, 503);
});
export default aplicacion;
