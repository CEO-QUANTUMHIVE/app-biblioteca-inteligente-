import { config } from 'dotenv';
import { execFileSync } from 'node:child_process';
config({ path: ['.env.local', '.env'], quiet: true });
const archivos = execFileSync('git', ['diff', '--cached', '--name-only', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const privados = Object.entries(process.env).filter(([nombre, valor]) => /(?:API_KEY|SECRET|TOKEN|DATABASE_URL)/.test(nombre) && valor && valor.length > 20);
for (const archivo of archivos) {
  if (/(^|\/)(\.env(?!\.example)|\.neon$|\.data\/)/.test(archivo)) throw new Error(`Archivo privado preparado para Git: ${archivo}`);
  const contenido = execFileSync('git', ['show', `:${archivo}`], { maxBuffer: 20 * 1024 * 1024 });
  if (privados.some(([, valor]) => contenido.includes(Buffer.from(valor!)))) throw new Error(`Variable privada detectada en ${archivo}; envío detenido.`);
}
console.log(`Git verificado: ${archivos.length} archivos preparados, sin secretos del entorno.`);
