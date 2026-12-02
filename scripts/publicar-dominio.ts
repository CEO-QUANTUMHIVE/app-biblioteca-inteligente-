import { solicitarCloudflare as nube } from './cloudflare-api';

const zona = '4c90935a588c52e9ce1108ecb6f4b8ba';
const dominio = 'biblioteca.quantumhive.com.ar';
const worker = 'biblioteca-inteligente';
const reglaConjunto = '93f9454483754c1b87a6d4dce0da12ee';
const reglas = await nube(`/zones/${zona}/rulesets/${reglaConjunto}`);
const regla = reglas.rules.find((entrada: { expression: string }) => entrada.expression === `http.host eq "${dominio}"`);
const registros = await nube(`/zones/${zona}/dns_records?name=${dominio}`);
if (registros.length !== 1 || registros[0].name !== dominio || registros[0].type !== 'CNAME') {
  throw new Error('El registro de Biblioteca cambió; se detuvo la publicación antes de modificar DNS.');
}
if (regla?.action !== 'redirect') throw new Error('No se reconoció la regla de redirección previa.');
console.log('Plan: asociar sólo Biblioteca al Worker, actualizar su CNAME y desactivar su redirección temporal.');
if (!process.argv.includes('--aplicar')) process.exit(0);
const rutas = await nube(`/zones/${zona}/workers/routes`);
const ruta = rutas.find((entrada: { pattern: string }) => entrada.pattern === `${dominio}/*`);
if (ruta && ruta.script !== worker) throw new Error('La ruta pertenece a otro Worker; se detuvo la publicación.');
if (!ruta) await nube(`/zones/${zona}/workers/routes`, 'POST', { pattern: `${dominio}/*`, script: worker });
await nube(`/zones/${zona}/dns_records/${registros[0].id}`, 'PATCH', {
  content: 'biblioteca-inteligente.sergiopalomba05.workers.dev', proxied: true,
});
await nube(`/zones/${zona}/rulesets/${reglaConjunto}/rules/${regla.id}`, 'PATCH', {
  action: regla.action, action_parameters: regla.action_parameters,
  description: regla.description, expression: regla.expression, ref: regla.ref, enabled: false,
});
console.log('Biblioteca publicada en su dominio; las reglas de los otros servicios se conservaron.');
