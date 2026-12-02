import { DatabaseSync } from 'node:sqlite';
import { existsSync, appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';

const directorio = process.env.FREELLMAPI_DATOS || path.join(
  process.env.LOCALAPPDATA || '', 'Packages', 'TashAhmed.FreeLLMAPI_6nczed04ys4da',
  'LocalCache', 'Roaming', 'FreeLLMAPI',
);
const archivo = path.join(directorio, 'freeapi.db');
if (!existsSync(archivo)) throw new Error('No se encontró la instalación local configurada de FreeLLMAPI.');
const base = new DatabaseSync(archivo, { readOnly: true });
let clave: string | undefined;
try {
  const registro = base.prepare('SELECT value FROM settings WHERE key=?').get('unified_api_key');
  clave = typeof registro?.value === 'string' ? registro.value : undefined;
  const proveedores = base.prepare('SELECT platform,count(*) cantidad FROM api_keys WHERE enabled=1 GROUP BY platform').all();
  console.log('Proveedores con claves habilitadas:', JSON.stringify(proveedores));
} finally { base.close(); }
if (!clave) throw new Error('Falta la clave unificada de cliente de FreeLLMAPI.');
const configuracion = path.join(directorio, 'config.json');
const puerto = existsSync(configuracion) ? JSON.parse(readFileSync(configuracion, 'utf8')).port || 31415 : 31415;
const direccion = `http://127.0.0.1:${puerto}/v1`;
const respuesta = await fetch(`${direccion}/models?execution_status=ready`, {
  headers: { Authorization: `Bearer ${clave}` }, signal: AbortSignal.timeout(15_000),
});
if (!respuesta.ok) throw new Error(`FreeLLMAPI no autorizó el catálogo: HTTP ${respuesta.status}.`);
const catalogo = await respuesta.json();
const disponibles = (catalogo.data || []).filter((modelo: { execution_status?: string }) => modelo.execution_status === 'ready');
console.log('Modelos reales disponibles:', JSON.stringify(disponibles.map((modelo: { id: string }) => modelo.id).slice(0, 30)));
if (process.argv.includes('--guardar')) {
  const destino = '.env.local';
  const previo = existsSync(destino) ? readFileSync(destino, 'utf8') : '';
  const variables = { FREELLMAPI_BASE_URL: direccion, FREELLMAPI_API_KEY: clave };
  for (const [nombre, valor] of Object.entries(variables)) {
    if (new RegExp(`^${nombre}=`, 'm').test(previo)) continue;
    appendFileSync(destino, `\n${nombre}=${JSON.stringify(valor)}\n`);
    console.log(`${nombre}: configurada (valor privado omitido).`);
  }
}
if (!disponibles.length) {
  console.error('FreeLLMAPI está activo pero no tiene modelos con proveedor y clave utilizables.');
  process.exitCode = 1;
}
if (disponibles.length && process.argv.includes('--activar-local')) {
  let entornoLocal = readFileSync('.env.local', 'utf8');
  const variablesLocales = {
    IA_PROVEEDOR: 'freellmapi', IA_MODELO_CHAT: 'qwen3.8-27b',
    VITE_API_BASE_URL: 'http://127.0.0.1:3001',
  };
  const { writeFileSync } = await import('node:fs');
  for (const [nombre, valor] of Object.entries(variablesLocales)) {
    const linea = `${nombre}=${JSON.stringify(valor)}`;
    const patron = new RegExp(`^${nombre}=.*$`, 'm');
    entornoLocal = patron.test(entornoLocal) ? entornoLocal.replace(patron, linea) : `${entornoLocal}\n${linea}\n`;
  }
  writeFileSync('.env.local', entornoLocal);
  console.log('API local y proveedor FreeLLMAPI activados; credenciales Neon conservadas.');
}
