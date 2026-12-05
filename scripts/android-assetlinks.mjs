import { pathToFileURL } from 'node:url';

export function normalizarHuella(valor) {
  const compacta = String(valor || '').replace(/:/g, '').toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(compacta)) throw new Error('Se requiere una huella SHA-256 real de 32 bytes.');
  return compacta.match(/.{2}/g).join(':');
}

export function generarAssetlinks(paquete, huellas) {
  if (!/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){2,}$/.test(paquete || '')) throw new Error('Paquete Android inválido.');
  if (!huellas?.length) throw new Error('Falta la huella de firma; no se genera un enlace ficticio.');
  return [{ relation: ['delegate_permission/common.handle_all_urls'], target: {
    namespace: 'android_app', package_name: paquete,
    sha256_cert_fingerprints: [...new Set(huellas.map(normalizarHuella))],
  } }];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    const indice = args.indexOf('--paquete');
    const paquete = indice >= 0 ? args[indice + 1] : 'ar.com.quantumhive.biblioteca';
    const huellas = args.flatMap((valor, i) => valor === '--huella' ? [args[i + 1]] : []);
    process.stdout.write(`${JSON.stringify(generarAssetlinks(paquete, huellas), null, 2)}\n`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
