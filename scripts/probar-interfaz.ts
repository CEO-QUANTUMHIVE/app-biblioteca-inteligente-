import { chromium, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';

const origen = process.env.NEON_PRUEBA_UI_URL || 'http://127.0.0.1:3000';
const ejecutable = [process.env.NEON_PRUEBA_CHROME, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find((ruta) => ruta && existsSync(ruta));
if (!ejecutable) throw new Error('No se encontró Chrome para la prueba de interfaz.');
const navegador = await chromium.launch({ executablePath: ejecutable, headless: true });
const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
const pagina = await contexto.newPage();
pagina.setDefaultTimeout(45_000);
const usarCuentaExistente = process.env.NEON_PRUEBA_UI_CUENTA_EXISTENTE === '1';
const correo = process.env.NEON_PRUEBA_UI_CORREO || `prueba-interfaz-${Date.now()}@example.com`;
const clave = process.env.NEON_PRUEBA_UI_CLAVE || randomBytes(24).toString('base64url') + 'Aa1!';
if (usarCuentaExistente && (!process.env.NEON_PRUEBA_UI_CORREO || !process.env.NEON_PRUEBA_UI_CLAVE)) {
  await navegador.close();
  throw new Error('La prueba con cuenta existente necesita sus variables privadas de acceso.');
}
const enlace = `https://www.instagram.com/reel/prueba-interfaz-${Date.now()}/`;
const fallosHttp = new Set<string>();
const erroresPagina: string[] = [];
const rutasObservadas: string[] = [];
let altas = 0;
let etapa = 'carga pública';
let aprobadas = 0;
pagina.on('response', (respuesta) => {
  const ruta = new URL(respuesta.url()).pathname;
  rutasObservadas.push(`${respuesta.status()} ${ruta}`);
  if (ruta.endsWith('/sign-up/email') && respuesta.ok()) altas++;
  if (respuesta.status() >= 400 && !ruta.endsWith('/token') && !ruta.endsWith('/get-session')) fallosHttp.add(`${respuesta.status()} ${ruta}`);
});
pagina.on('pageerror', (error) => erroresPagina.push(error.message.replace(/https?:\/\/\S+/g, '[URL]').slice(0, 220)));
function aprobar(detalle: string) { aprobadas++; console.log(`APROBADO interfaz: ${detalle}`); }

try {
  await pagina.goto(`${origen}/recibir?${new URLSearchParams({ pendingUrl: enlace, title: 'Prueba visual Neon' })}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => pagina.evaluate(() => Boolean(sessionStorage.getItem('bi_pending_share_v1')))).toBe(true);
  aprobar('la recepción sin sesión conserva el enlace pendiente');

  etapa = 'alta por formulario y obtención JWT';
  await pagina.goto(`${origen}/bienvenida`, { waitUntil: 'domcontentloaded' });
  await expect(pagina.getByText('Tenés un reel compartido esperando', { exact: true })).toBeVisible();
  if (usarCuentaExistente) await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  else await pagina.locator('#onb-nombre').fill('Prueba interfaz Neon');
  await pagina.locator('#onb-email').fill(correo);
  await pagina.locator('#onb-password').fill(clave);
  await pagina.getByRole('button', { name: usarCuentaExistente ? 'Entrar a mi biblioteca' : 'Crear mi biblioteca', exact: true }).click();
  await pagina.waitForFunction(() => !document.querySelector('#onb-email') || Boolean(document.querySelector('[role="alert"]')), undefined, { timeout: 60_000 });
  if (await pagina.getByRole('alert').count()) throw new Error((await pagina.getByRole('alert').first().innerText()).slice(0, 240));
  const sesion = await pagina.evaluate(async () => {
    const ruta = '/src/services/apiClient.ts';
    const modulo = await import(ruta);
    const usuario = await modulo.apiClient.getMe();
    return { activa: Boolean(usuario), ejemplo: usuario?.es_demo, token: Boolean(modulo.getAuthToken()) };
  });
  if (!sesion.activa || sesion.ejemplo || !sesion.token) throw new Error('El alta no obtuvo sesión real/JWT de Neon.');
  aprobar('alta real por UI y SDK .token() con JWT verificado por la API');

  etapa = 'onboarding y reanudación del enlace';
  if (await pagina.getByRole('button', { name: 'Continuar y guardar mi reel', exact: true }).count()) await pagina.getByRole('button', { name: 'Continuar y guardar mi reel', exact: true }).click();
  await expect.poll(() => new URL(pagina.url()).searchParams.has('ingestaId'), { timeout: 60_000 }).toBe(true);
  const guardado = await pagina.evaluate(async (url) => {
    const ruta = '/src/services/apiClient.ts';
    const modulo = await import(ruta);
    const biblioteca = await modulo.apiClient.listRecursos();
    const recurso = biblioteca.recursos.find((actual: { url_original: string }) => actual.url_original === url);
    return { existe: Boolean(recurso), estado: recurso?.estado_analisis, pendienteLimpio: sessionStorage.getItem('bi_pending_share_v1') === null };
  }, enlace);
  if (!guardado.existe || guardado.estado !== 'recibido' || !guardado.pendienteLimpio) throw new Error('El enlace no se reanudó correctamente o su análisis se marcó completo sin evidencia.');
  aprobar('el enlace previo al login llega a PostgreSQL y conserva análisis pendiente');

  etapa = 'persistencia de sesión y biblioteca tras recarga';
  await pagina.goto(`${origen}/`, { waitUntil: 'domcontentloaded' });
  await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();
  await pagina.reload({ waitUntil: 'domcontentloaded' });
  await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();
  aprobar('biblioteca visible y sesión real restaurada tras recargar');

  etapa = 'cierre de sesión e inicio por UI';
  await pagina.goto(`${origen}/perfil`, { waitUntil: 'domcontentloaded' });
  await pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await pagina.waitForURL('**/instalar');
  await pagina.goto(`${origen}/bienvenida`, { waitUntil: 'domcontentloaded' });
  await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await pagina.locator('#onb-email').fill(correo);
  await pagina.locator('#onb-password').fill(clave);
  await pagina.getByRole('button', { name: 'Entrar a mi biblioteca', exact: true }).click();
  await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();
  aprobar('logout e inicio de sesión recuperan la misma biblioteca');
  if (process.argv.includes('--probar-asistente')) {
    etapa = 'asistente real con FreeLLMAPI y persistencia';
    const asistente = await pagina.evaluate(async () => {
      const ruta = '/src/services/apiClient.ts';
      const { apiClient } = await import(ruta);
      const conversacion = await apiClient.createConversacion();
      const respuesta = await apiClient.sendMensaje(conversacion.id, {
        texto: 'Decime cómo organizar una biblioteca vacía. No inventes reels ni referencias.',
        recurso_contexto_id: null, idempotency_key: crypto.randomUUID(),
      });
      const historial = await apiClient.listMensajes(conversacion.id);
      return { texto: respuesta.texto, referencias: respuesta.referencias.length,
        persistido: historial.some((mensaje: { id: string }) => mensaje.id === respuesta.id) };
    });
    if (!asistente.texto || asistente.referencias || !asistente.persistido) throw new Error('El asistente no devolvió una respuesta real persistida.');
    await pagina.goto(`${origen}/asistente`, { waitUntil: 'domcontentloaded' });
    await expect(pagina.getByRole('heading', { name: 'Asistente Personal', exact: true })).toBeVisible();
    aprobar('chat real por la PWA, proveedor FreeLLMAPI, respuesta y conversación persistidas');
  }
} catch (error) {
  // Únicamente mensajes públicos de UI/estado. Nunca contraseñas, cookies ni cuerpos de red.
  const alerta = await pagina.getByRole('alert').first().innerText().catch(() => '');
  const detalle = alerta && !/https?:|token|password|secret/i.test(alerta) ? alerta.slice(0, 240) : (error instanceof Error && /El alta|El enlace/.test(error.message) ? error.message : 'La interfaz no alcanzó el estado esperado.');
  console.error(`FALLÓ interfaz en ${etapa}: ${detalle}`);
  console.error(`Estado visible: ${(await pagina.locator('body').innerText().catch(() => '')).slice(0, 300)}`);
  for (const errorPagina of erroresPagina) console.error(`Error JS: ${errorPagina}`);
  for (const fallo of fallosHttp) console.error(`HTTP observado: ${fallo}`);
  for (const ruta of rutasObservadas.filter((ruta) => /token|auth|session|api\//.test(ruta)).slice(-12)) console.error(`Ruta observada: ${ruta}`);
  process.exitCode = 1;
} finally {
  console.log(`Resultado interfaz: ${aprobadas}/${process.argv.includes('--probar-asistente') ? 6 : 5} verificaciones; ${altas} cuenta de prueba creada; sin compras.`);
  await contexto.close();
  await navegador.close();
}
