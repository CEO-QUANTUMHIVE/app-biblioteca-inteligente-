import type { EntornoPublicacion } from '../cloudflare.config';

/** La PWA conserva un origen fijo; la API privada no pasa por el fallback SPA. */
export default {
  async fetch(peticion: Request, entorno: EntornoPublicacion) {
    const url = new URL(peticion.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/share-target') {
      const destino = new URL(url.pathname + url.search, entorno.API_NEON);
      const cabeceras = new Headers(peticion.headers);
      cabeceras.delete('host');
      const respuesta = await fetch(destino, {
        method: peticion.method, headers: cabeceras,
        body: ['GET', 'HEAD'].includes(peticion.method) ? undefined : peticion.body,
        redirect: 'manual',
      });
      const salida = new Response(respuesta.body, respuesta);
      salida.headers.set('Cache-Control', 'no-store');
      return salida;
    }
    if (!['GET', 'HEAD'].includes(peticion.method)) return new Response('Método no permitido', { status: 405 });
    const respuesta = await entorno.ARCHIVOS.fetch(peticion.url, { method: peticion.method });
    const salida = new Response(respuesta.body, { status: respuesta.status, headers: new Headers(respuesta.headers) });
    salida.headers.set('X-Content-Type-Options', 'nosniff');
    if (url.pathname === '/sw.js') {
      salida.headers.set('Cache-Control', 'no-cache, max-age=0, must-revalidate');
      salida.headers.set('Service-Worker-Allowed', '/');
    } else if (url.pathname === '/version.json' || (salida.headers.get('Content-Type') || '').includes('text/html') || url.pathname.endsWith('.webmanifest')) {
      salida.headers.set('Cache-Control', 'no-cache, max-age=0, must-revalidate');
    }
    return salida;
  },
};
