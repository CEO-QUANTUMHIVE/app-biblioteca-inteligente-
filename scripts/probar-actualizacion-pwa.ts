import { strict as comprobar } from 'node:assert';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const raiz = fileURLToPath(new URL('../', import.meta.url));
await mkdir(path.join(raiz, '.data'), { recursive: true });
const compilacion = await mkdtemp(path.join(raiz, '.data', 'prueba-actualizacion-pwa-'));
const resultado = spawnSync(process.execPath, [path.join(raiz, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', compilacion], {
  cwd: raiz, encoding: 'utf8', env: { ...process.env, VITE_API_BASE_URL: '', VITE_NEON_AUTH_URL: '', VITE_DEMO_MODE: 'false' },
});
if (resultado.status !== 0) {
  console.error('Falló la compilación aislada de prueba PWA.');
  console.error((resultado.stderr || '').slice(-2000));
  process.exit(1);
}

let version = 1;
const tipos: Record<string, string> = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const servidor = createServer(async (peticion, respuesta) => {
  try {
    const ruta = new URL(peticion.url || '/', 'http://localhost').pathname;
    if (ruta.startsWith('/api/')) {
      respuesta.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      respuesta.end(JSON.stringify(ruta === '/api/auth/me' ? { user: null } : { privado: 'prueba' }));
      return;
    }
    let archivo = path.resolve(compilacion, `.${decodeURIComponent(ruta)}`);
    if (archivo !== compilacion && !archivo.startsWith(`${compilacion}${path.sep}`)) throw new Error('Ruta inválida.');
    const existente = await stat(archivo).catch(() => null);
    if (!existente?.isFile()) archivo = path.join(compilacion, 'index.html');
    let contenido = await readFile(archivo);
    if (ruta === '/sw.js') {
      contenido = Buffer.concat([contenido, Buffer.from(`\nself.addEventListener('message',event=>{if(event.data==='version-prueba')event.ports[0]?.postMessage(${version})});\n`)]);
    }
    respuesta.writeHead(200, { 'Content-Type': tipos[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    respuesta.end(contenido);
  } catch {
    respuesta.writeHead(500);
    respuesta.end();
  }
});
await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver));
const direccion = servidor.address();
if (!direccion || typeof direccion === 'string') throw new Error('No se pudo iniciar la prueba.');
const origen = `http://127.0.0.1:${direccion.port}`;
const ejecutable = [process.env.NEON_PRUEBA_CHROME, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find((ruta) => ruta && existsSync(ruta));
const navegador = await chromium.launch({ executablePath: ejecutable, headless: true });
const contexto = await navegador.newContext();
const pagina = await contexto.newPage();
let aprobadas = 0;
const aprobar = (detalle: string) => { aprobadas++; console.log(`APROBADO PWA: ${detalle}`); };
try {
  await pagina.goto(origen, { waitUntil: 'domcontentloaded' });
  await pagina.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  aprobar('compilación de producción con Service Worker instalado y controlando la página');
  await pagina.evaluate(() => fetch('/api/prueba-privada').then((respuesta) => respuesta.json()));
  const privadas = await pagina.evaluate(async () => {
    const entradas = await Promise.all((await caches.keys()).map(async (nombre) => (await (await caches.open(nombre)).keys()).map((entrada) => entrada.url)));
    return entradas.flat().filter((url) => new URL(url).pathname.startsWith('/api/'));
  });
  comprobar.deepEqual(privadas, []);
  await contexto.setOffline(true);
  const apiSinConexion = await pagina.evaluate(async () => {
    try { await fetch('/api/prueba-privada'); return false; } catch { return true; }
  });
  comprobar.equal(apiSinConexion, true);
  aprobar('respuestas privadas fuera de caché y petición API rechazada sin red');
  const respuesta = await pagina.goto(`${origen}/perfil`, { waitUntil: 'domcontentloaded' });
  comprobar.equal(respuesta?.status(), 200);
  comprobar.equal(await pagina.locator('#root').count(), 1);
  aprobar('navegación interna offline resuelta mediante index.html revisionado');
  await contexto.setOffline(false);
  version = 2;
  await Promise.all([
    pagina.waitForEvent('framenavigated', { predicate: (marco) => marco === pagina.mainFrame(), timeout: 30_000 }),
    pagina.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update()),
  ]);
  await pagina.waitForLoadState('domcontentloaded');
  await pagina.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const activa = await pagina.evaluate(() => new Promise<number>((resolver) => {
    const canal = new MessageChannel();
    canal.port1.onmessage = (evento) => resolver(evento.data);
    navigator.serviceWorker.controller!.postMessage('version-prueba', [canal.port2]);
  }));
  comprobar.equal(activa, 2);
  aprobar('segunda revisión activada y recarga automática en el mismo origen');
} catch (error) {
  console.error('FALLÓ PWA:', error instanceof Error ? error.message.slice(0, 250) : 'error de prueba');
  process.exitCode = 1;
} finally {
  console.log(`Resultado PWA: ${aprobadas}/4 verificaciones; compilación aislada conservada en .data.`);
  await navegador.close();
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
}
