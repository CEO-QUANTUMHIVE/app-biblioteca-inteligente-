import { bindings, defineConfig, triggers, type InferEnv } from 'cf/config';

const configuracion = defineConfig({
  accountId: 'a57479ef6b1b9ae2bc6fcbd92a8a5ed4',
  worker: {
    name: 'biblioteca-inteligente',
    compatibilityDate: '2026-12-02',
    entrypoint: './publicacion/entrada.ts',
    env: {
      ARCHIVOS: bindings.assets(),
      API_NEON: bindings.text('https://br-small-silence-bd2bofsb-biblioteca.compute.c-8.us-east-2.aws.neon.tech'),
    },
    assets: { htmlHandling: 'none', notFoundHandling: 'single-page-application', runWorkerFirst: true },
    observability: { enabled: true, redactQueryString: true, logs: { enabled: true }, traces: { enabled: true } },
    workersDev: true,
    triggers: [triggers.fetch({ pattern: 'biblioteca.quantumhive.com.ar/*', zone: 'quantumhive.com.ar' })],
  },
});
export type EntornoPublicacion = InferEnv<typeof configuracion.worker>;
export default configuracion;
