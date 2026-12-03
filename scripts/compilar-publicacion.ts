import { config as cargarEntorno } from 'dotenv';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build as compilarWorker } from 'esbuild';
import { resolveAndParseConfig } from '@cloudflare/config';
import { getWorkerAssetsDir, getWorkerBundleDir, readBuildOutput, writeAssets, writeRootConfig, writeWorkerConfig } from '@cloudflare/build-output-utils';
import configuracion from '../cloudflare.config';

cargarEntorno({ path: ['.env.local', '.env'], quiet: true });
const raiz = process.cwd();
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
process.env.VITE_APP_COMMIT = commit;
process.env.VITE_API_BASE_URL = '';
process.env.VITE_DEMO_MODE = 'false';
process.env.VITE_NEON_AUTH_URL = process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_URL;
if (!process.env.VITE_NEON_AUTH_URL) throw new Error('Falta la URL pública de Neon Auth para producción.');
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { stdio: 'inherit', env: process.env });
writeFileSync('dist/version.json', JSON.stringify({ version: '0.1.0', commit, publicado_en: new Date().toISOString() }));

// Se verifica el artefacto real: un teléfono nunca debe recibir el backend local.
const secretos = Object.entries(process.env).filter(([nombre, valor]) => /(?:API_KEY|SECRET|TOKEN|DATABASE_URL)/.test(nombre) && valor && valor.length >= 20);
function comprobarDirectorio(directorio: string) {
  for (const archivo of readdirSync(directorio, { withFileTypes: true })) {
    const ruta = path.join(directorio, archivo.name);
    if (archivo.isDirectory()) { comprobarDirectorio(ruta); continue; }
    if (!/\.(js|mjs|json|html|css|webmanifest)$/.test(ruta)) continue;
    const contenido = readFileSync(ruta, 'utf8');
    if (/127\.0\.0\.1:3001|localhost:3001/.test(contenido)) throw new Error('El build contiene una API local: publicación detenida.');
    if (secretos.some(([, valor]) => contenido.includes(valor!))) throw new Error('El build contiene una variable privada: publicación detenida.');
  }
}
comprobarDirectorio('dist');
const contexto = { isPreview: false, mode: 'production' };
const validada = await resolveAndParseConfig(configuracion, contexto);
if (!validada.success) throw new Error('La configuración Cloudflare no pasó su validación.');
const datos = validada.data;
// El copiador oficial no sobrescribe archivos existentes. Conservar cada
// salida anterior evita servir un index/sw viejo en la publicación siguiente.
const salidaAnterior = path.resolve(raiz, '.cloudflare/output');
if (existsSync(salidaAnterior)) {
  const respaldo = path.resolve(raiz, '.data/salidas-anteriores', String(Date.now()));
  for (const destino of [salidaAnterior, respaldo]) {
    const relativo = path.relative(raiz, destino);
    if (!relativo || relativo.startsWith('..') || path.isAbsolute(relativo)) throw new Error('Salida fuera del proyecto.');
  }
  mkdirSync(path.dirname(respaldo), { recursive: true });
  cpSync(salidaAnterior, respaldo, { recursive: true });
}
const directorioBundle = getWorkerBundleDir(raiz);
mkdirSync(directorioBundle, { recursive: true });
await compilarWorker({ entryPoints: ['publicacion/entrada.ts'], outfile: path.join(directorioBundle, 'entrada.js'), bundle: true, format: 'esm', platform: 'browser', target: 'es2022' });
await writeRootConfig(raiz, { accountId: configuracion.accountId }, contexto);
if (!datos.worker) throw new Error('Falta el Worker de publicación.');
await writeWorkerConfig({ root: raiz, config: datos.worker,
  manifest: { type: 'complete', mainModule: 'entrada.js', modules: { 'entrada.js': { type: 'esm' } } } });
await writeAssets({ root: raiz, sourceDirectory: path.join(raiz, 'dist') });
cpSync(path.join(raiz, 'dist'), getWorkerAssetsDir(raiz), { recursive: true, force: true });
await readBuildOutput(raiz);
console.log(`Publicación preparada: versión0.1.0, commit${commit}, API mismo origen, sin secretos ni localhost.`);
