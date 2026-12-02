import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Reutiliza la sesión oficial de cf sin copiar tokens a la aplicación. */
export async function solicitarCloudflare(ruta: string, metodo = 'GET', cuerpo?: unknown) {
  const archivo = path.join(process.env.APPDATA || '', 'xdg.config', 'cloudflare', 'config', 'default.json');
  const credencial = JSON.parse(readFileSync(archivo, 'utf8'));
  const token = process.env.CLOUDFLARE_API_TOKEN || credencial.oauth_token;
  if (!token) throw new Error('Falta iniciar sesión con cf auth login.');
  const respuesta = await fetch(`https://api.cloudflare.com/client/v4${ruta}`, {
    method: metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000),
  });
  const datos = await respuesta.json();
  if (!respuesta.ok || datos.success === false) {
    const codigos = (datos.errors || []).map((error: { code?: number }) => error.code).join(',');
    throw new Error(`Cloudflare HTTP${respuesta.status}; códigos${codigos}. No se muestran cuerpos privados.`);
  }
  return datos.result;
}
