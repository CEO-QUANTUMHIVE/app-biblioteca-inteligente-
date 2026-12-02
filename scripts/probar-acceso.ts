import { chromium, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const crear = process.argv.includes('--crear-cuenta');
const correo = process.env.NEON_PRUEBA_UI_CORREO || (crear ? `diagnostico-${Date.now()}@example.com` : '');
const clave = process.env.NEON_PRUEBA_UI_CLAVE || (crear ? `${randomBytes(24).toString('base64url')}Aa1!` : '');
if (!correo || !clave) throw new Error('Usá credenciales de prueba mediante variables privadas o --crear-cuenta para autorizar una sola alta.');
const origenes = (process.env.NEON_PRUEBA_UI_ORIGENES || process.env.NEON_PRUEBA_UI_URL || 'https://biblioteca.quantumhive.com.ar').split(',').map((valor) => valor.trim().replace(/\/$/, ''));
const navegador = await chromium.launch({
  executablePath: process.env.NEON_PRUEBA_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});
let altas = 0;

try {
  for (const [indice, origen] of origenes.entries()) {
    const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(30_000);
    let token = ''; // Sólo memoria: jamás se imprime ni se guarda.
    let esperarAnonimo = true;
    const rutas: Array<{ ruta: string; estado: number }> = [];
    const errores: string[] = [];
    const fallosHttp: Array<{ ruta: string; estado: number }> = [];
    const cancelaciones: string[] = [];
    pagina.on('request', (peticion) => {
      if (new URL(peticion.url()).pathname.startsWith('/api/')) {
        const autorizacion = peticion.headers()['authorization'];
        if (autorizacion?.startsWith('Bearer ')) token = autorizacion.slice(7);
      }
    });
    pagina.on('response', (respuesta) => {
      const ruta = new URL(respuesta.url()).pathname;
      if (/auth|^\/api\//.test(ruta)) rutas.push({ ruta, estado: respuesta.status() });
      const anonimoEsperado = esperarAnonimo && respuesta.status() === 401 && ['/api/neon-auth/token', '/api/neon-auth/get-session'].includes(ruta);
      if (respuesta.status() >= 400 && !anonimoEsperado) fallosHttp.push({ ruta, estado: respuesta.status() });
      if (ruta.endsWith('/sign-up/email') && respuesta.ok()) altas++;
    });
    pagina.on('requestfailed', (peticion) => {
      const motivo = peticion.failure()?.errorText || 'fallo de red';
      const detalle = `${new URL(peticion.url()).pathname}: ${motivo}`;
      // Cambiar de página o recargar cancela solicitudes secundarias que siguen en curso.
      // Se informan separadas; cada llamada crítica se verifica por su respuesta real.
      if (motivo === 'net::ERR_ABORTED') cancelaciones.push(detalle);
      else errores.push(detalle);
    });
    pagina.on('pageerror', (error) => errores.push(error.message.replace(/https?:\/\/\S+/g, '[URL]').slice(0, 180)));
    try {
      await pagina.goto(`${origen}/bienvenida`, { waitUntil: 'domcontentloaded' });
      await pagina.locator('#onb-email').waitFor({ state: 'visible' });
      const registrar = crear && indice === 0;
      if (registrar) await pagina.locator('#onb-nombre').fill('Prueba de acceso');
      else await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      await pagina.locator('#onb-email').fill(correo);
      await pagina.locator('#onb-password').fill(clave);
      await pagina.getByRole('button', { name: registrar ? 'Crear mi biblioteca' : 'Entrar a mi biblioteca', exact: true }).click();
      await pagina.waitForFunction(() => !document.querySelector('#onb-email') || Boolean(document.querySelector('[role="alert"]')));
      const alertas = await pagina.getByRole('alert').allTextContents();
      if (alertas.length) throw new Error(alertas.join(' ').replaceAll(correo, '[CORREO DE PRUEBA]').slice(0, 240));
      if (!token) throw new Error('La UI no obtuvo un JWT para consultar la biblioteca.');
      esperarAnonimo = false;
      const headers = { Authorization: `Bearer ${token}` };
      const perfil = await contexto.request.get(`${origen}/api/auth/me`, { headers });
      if (!perfil.ok()) throw new Error(`La consulta del perfil falló: HTTP ${perfil.status()}.`);
      const datosPerfil = await perfil.json();
      if (!datosPerfil.user?.id || datosPerfil.user.es_demo) throw new Error('La API no devolvió una cuenta real.');
      const continuar = pagina.getByRole('button', { name: 'Entendido, abrir mi biblioteca', exact: true });
      if (await continuar.count()) await continuar.click();
      await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();
      const recursos = await contexto.request.get(`${origen}/api/recursos`, { headers });
      if (!recursos.ok()) throw new Error(`La biblioteca falló: HTTP ${recursos.status()}.`);
      const biblioteca = await recursos.json();
      if (!Array.isArray(biblioteca.recursos)) throw new Error('La respuesta de biblioteca no coincide con el contrato.');
      await pagina.reload({ waitUntil: 'domcontentloaded' });
      await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();

      // Cerrar y volver a entrar en el mismo origen, con las cookies reales del navegador.
      await pagina.goto(`${origen}/perfil`, { waitUntil: 'domcontentloaded' });
      const cierre = pagina.waitForResponse((respuesta) => new URL(respuesta.url()).pathname === '/api/neon-auth/sign-out');
      esperarAnonimo = true;
      await pagina.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
      const respuestaCierre = await cierre;
      if (!respuestaCierre.ok()) throw new Error(`El cierre de sesión falló: HTTP ${respuestaCierre.status()}.`);
      await pagina.waitForURL('**/instalar');
      token = '';
      const sesionCerrada = await contexto.request.get(`${origen}/api/neon-auth/get-session`);
      if (![200, 401].includes(sesionCerrada.status())) throw new Error(`No se pudo verificar el cierre: HTTP ${sesionCerrada.status()}.`);
      if (sesionCerrada.ok()) {
        const estado = await sesionCerrada.json();
        if (estado?.session || estado?.user) throw new Error('Neon conservó una sesión activa después del cierre.');
      }
      await pagina.goto(`${origen}/bienvenida`, { waitUntil: 'domcontentloaded' });
      await pagina.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
      await pagina.locator('#onb-email').fill(correo);
      await pagina.locator('#onb-password').fill(clave);
      await pagina.getByRole('button', { name: 'Entrar a mi biblioteca', exact: true }).click();
      await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();
      if (!token) throw new Error('El nuevo ingreso no obtuvo un JWT.');
      esperarAnonimo = false;
      const perfilReingreso = await contexto.request.get(`${origen}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
      if (!perfilReingreso.ok()) throw new Error(`El perfil tras el reingreso falló: HTTP ${perfilReingreso.status()}.`);
      if ((await perfilReingreso.json()).user?.id !== datosPerfil.user.id) throw new Error('El nuevo ingreso no recuperó la misma cuenta.');
      await pagina.reload({ waitUntil: 'domcontentloaded' });
      await expect(pagina.getByRole('heading', { name: 'Mi Biblioteca', exact: true })).toBeVisible();
      if (errores.length) throw new Error('Se detectaron errores de red o JavaScript durante el recorrido.');
      if (fallosHttp.length) throw new Error('Se detectaron respuestas HTTP de error fuera de la comprobación anónima esperada.');
      console.log(JSON.stringify({ origen, resultado: 'APROBADO', registro: registrar, perfilPersistido: true, bibliotecaAccesible: true, sesionTrasRecarga: true, cierreVerificado: true, reingresoMismoOrigen: true, mismaCuenta: true, recargaTrasReingreso: true, rutas, errores, fallosHttp, cancelaciones }));
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'No se completó el acceso.';
      console.error(JSON.stringify({ origen, resultado: 'FALLO', mensaje: mensaje.replaceAll(correo, '[CORREO DE PRUEBA]').replace(/sk-[^\s"']+/g, '[OCULTO]').slice(0, 300), rutas, errores, fallosHttp, cancelaciones }));
      process.exitCode = 1;
    } finally {
      token = '';
      await contexto.close();
    }
  }
} finally {
  console.log(`Altas de prueba: ${altas}. No se imprimieron credenciales ni se hicieron inferencias.`);
  await navegador.close();
}
