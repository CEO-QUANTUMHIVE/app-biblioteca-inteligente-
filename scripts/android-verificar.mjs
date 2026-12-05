import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalizarHuella } from './android-assetlinks.mjs';

const args = process.argv.slice(2);
const opcion = (nombre) => { const i = args.indexOf(nombre); return i >= 0 ? args[i + 1] : undefined; };
const errores = [];
const registrar = (mensaje) => errores.push(mensaje);
const configuracion = JSON.parse(readFileSync(new URL('../android/preparacion.json', import.meta.url), 'utf8'));
const bundle = opcion('--aab');
const bundletool = opcion('--bundletool');
const enlaces = opcion('--assetlinks');
let huella;
try { huella = normalizarHuella(opcion('--huella-play')); } catch { registrar('Falta --huella-play con el SHA-256 real de App signing en Play Console.'); }
if (!bundle || !existsSync(bundle) || !statSync(bundle).isFile() || !/\.aab$/i.test(bundle)) registrar('Falta --aab con un Android App Bundle existente.');
if (!bundletool || !existsSync(bundletool) || !/\.jar$/i.test(bundletool)) registrar('Falta --bundletool con el JAR oficial para inspeccionar el manifiesto real del AAB.');
if (!enlaces || !existsSync(enlaces)) registrar('Falta --assetlinks con el JSON que se publicará en el dominio.');
else {
  try {
    const declaraciones = JSON.parse(readFileSync(enlaces, 'utf8'));
    const valido = Array.isArray(declaraciones) && declaraciones.some((fila) =>
      fila.relation?.includes('delegate_permission/common.handle_all_urls') &&
      fila.target?.namespace === 'android_app' && fila.target.package_name === configuracion.paquete &&
      fila.target.sha256_cert_fingerprints?.some((h) => normalizarHuella(h) === huella));
    if (!valido) registrar('Asset Links no acredita el paquete y la firma Play esperados.');
  } catch { registrar('Asset Links no es un JSON válido con huellas SHA-256.'); }
}

if (!errores.length) {
  const resultado = spawnSync(opcion('--java') || 'java', ['-jar', resolve(bundletool), 'dump', 'manifest', `--bundle=${resolve(bundle)}`, '--module=base'], { encoding:'utf8', timeout:60000, maxBuffer:2*1024*1024, shell:false });
  if (resultado.error || resultado.status !== 0) registrar('No se pudo inspeccionar el AAB con Java/bundletool; no se declara verificado.');
  else {
    const xml = resultado.stdout;
    if (!xml.includes(`package="${configuracion.paquete}"`)) registrar('El paquete real del AAB no coincide.');
    const sdk = Number(xml.match(/(?:android:)?targetSdkVersion="(\d+)"/)?.[1]);
    if (!Number.isInteger(sdk) || sdk < configuracion.sdkObjetivoMinimo) registrar(`El AAB debe declarar targetSdkVersion >= ${configuracion.sdkObjetivoMinimo}.`);
    const permisos = [...xml.matchAll(/<uses-permission[^>]*android:name="([^"]+)"/g)].map((m) => m[1]);
    console.log(JSON.stringify({ paquete:configuracion.paquete, targetSdk:sdk, permisos }));
  }
  const firma = spawnSync(opcion('--jarsigner') || 'jarsigner', ['-J-Duser.language=en', '-verify', resolve(bundle)], { encoding:'utf8', timeout:30000, maxBuffer:1024*1024, shell:false });
  if (firma.error || firma.status !== 0 || !/jar verified\./i.test(firma.stdout || '')) registrar('No se comprobó la firma del AAB con jarsigner.');
}

for (const mensaje of errores) console.error(`BLOQUEO: ${mensaje}`);
if (errores.length) process.exitCode = 1;
else console.log('ARTEFACTO VERIFICADO LOCALMENTE. Pendiente: Asset Links desplegado, Play Console y aceptación en dispositivo.');
