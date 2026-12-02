import { config } from 'dotenv';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { functionBaseUrl } from '@neon/env';

config({ path: ['.env.local', '.env'], quiet: true });
const archivo = existsSync('.env') ? '.env' : '.env.local';
const actual = existsSync(archivo) ? readFileSync(archivo, 'utf8') : '';
const variables: Record<string, string | undefined> = {
  VITE_NEON_AUTH_URL: process.env.NEON_AUTH_BASE_URL,
  VITE_API_BASE_URL: process.env.NEON_FUNCTION_BIBLIOTECA_URL || functionBaseUrl('biblioteca'),
  VITE_DEMO_MODE: 'false',
};
for (const [nombre, valor] of Object.entries(variables)) {
  if (!valor || new RegExp(`^${nombre}=`, 'm').test(actual)) continue;
  appendFileSync(archivo, `\n${nombre}=${JSON.stringify(valor)}\n`);
  console.log(`${nombre}: configurada (valor oculto).`);
}
if (!variables.VITE_NEON_AUTH_URL) {
  console.error('Falta NEON_AUTH_BASE_URL: completá neon login y neon deploy.');
  process.exitCode = 1;
}
