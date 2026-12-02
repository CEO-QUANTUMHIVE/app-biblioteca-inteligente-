import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { autenticar, type EntornoBiblioteca } from './autenticacion';
import { asegurarPerfil, crearRutasDominio, obtenerIngesta, reclamarIngesta, guardarAnalisisIngesta, fallarIngesta } from './dominio';
import { crearSubidaVideo, firmarLecturaVideo, comprobarVideo, analizarVideoAlmacenado, responderAsistente, listarModelosDisponibles, ErrorServicio } from './servicios';
import { obtenerConsultaIngestas } from './tiempo-real';
import { conCupoIA } from './cupos';
import { ErrorAlibaba } from './alibaba';
import { reenviarAuth } from './proxy-auth';

const aplicacion = new Hono<EntornoBiblioteca>();
const origenes = new Set((process.env.ORIGENES_PERMITIDOS ||
  'https://biblioteca.quantumhive.com.ar,http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173').split(',').map((valor) => valor.trim()));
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
aplicacion.get('/api/salud', (contexto) => contexto.json({ servicio: 'biblioteca', estado: 'disponible' }));
aplicacion.all('/api/neon-auth/*', (contexto) => reenviarAuth(contexto.req.raw));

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
aplicacion.delete('/api/auth/account', (contexto) => contexto.json({
  error: 'La eliminación de la cuenta todavía necesita integrar la baja de identidad y de archivos. No se eliminó ningún dato.',
}, 501));
aplicacion.post('/api/tiempo-real/ingestas', async (contexto) => contexto.json(await obtenerConsultaIngestas(contexto.get('usuario').id)));
aplicacion.post('/api/archivos/subida', async (contexto) => {
  const entrada = await contexto.req.json();
  return contexto.json(await crearSubidaVideo(contexto.get('usuario').id, entrada));
});
aplicacion.get('/api/archivos/lectura', async (contexto) => contexto.json({
  url: await firmarLecturaVideo(contexto.get('usuario').id, contexto.req.query('clave') || ''),
}));
aplicacion.get('/api/ia/modelos', async (contexto) => contexto.json({ modelos: await listarModelosDisponibles() }));
aplicacion.post('/api/ingestas/:id/video', async (contexto) => {
  const usuarioId = contexto.get('usuario').id;
  const ingestaId = contexto.req.param('id');
  const { clave } = await contexto.req.json();
  await obtenerIngesta(usuarioId, ingestaId);
  await comprobarVideo(usuarioId, clave);
  const ingesta = await reclamarIngesta(usuarioId, ingestaId);
  try {
    const analisis = await conCupoIA(usuarioId, () => analizarVideoAlmacenado(usuarioId, clave));
    return contexto.json(await guardarAnalisisIngesta(usuarioId, ingestaId, analisis, clave, ingesta.arrendamiento_id));
  } catch (error) {
    const mensaje = error instanceof ErrorServicio ? error.message : 'El análisis no se pudo completar. Podés reintentarlo.';
    await fallarIngesta(usuarioId, ingesta.id, mensaje, ingesta.arrendamiento_id);
    throw error;
  }
});
aplicacion.route('/', crearRutasDominio({ responderAsistente: (entrada, usuarioId) =>
  conCupoIA(usuarioId, () => responderAsistente(entrada)).then((respuesta) => ({ ...respuesta, acciones_propuestas: [] as [] })),
}));
aplicacion.notFound((contexto) => contexto.json({ error: 'No se encontró esa operación.' }, 404));
aplicacion.onError((error, contexto) => {
  if (error instanceof ErrorServicio || error instanceof ErrorAlibaba) {
    if (error.reintentarEnSegundos) contexto.header('Retry-After', String(error.reintentarEnSegundos));
    return contexto.json({ error: error.message, code: error.codigo }, error.estado as 400);
  }
  if (error instanceof HTTPException) return contexto.json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return contexto.json({ error: 'La solicitud no tiene un JSON válido.' }, 400);
  console.error('Error de biblioteca:', error.name);
  return contexto.json({ error: 'La operación no se pudo completar. Probá nuevamente.' }, 503);
});
export default aplicacion;
