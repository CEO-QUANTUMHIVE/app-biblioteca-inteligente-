import { config } from 'dotenv';
config({ path: ['.env.local', '.env'], quiet: true });
process.env.URL_APLICACION ||= 'http://127.0.0.1:3000';

const { serve } = await import('@hono/node-server');
const { default: aplicacion } = await import('./api');
const puerto = Number(process.env.PUERTO_API || 3001);
serve({ fetch: aplicacion.fetch, port: puerto }, () => {
  console.log(`API Biblioteca disponible en http://localhost:${puerto}`);
});
