# Preparación para Google Play

Estado inicial: **BLOQUEADO**. Este documento separa evidencia local de la evidencia que sólo puede obtenerse con el AAB final, Play Console y producción.

## Bloqueos actuales

1. La interfaz ofrece eliminar cuenta pero `DELETE /api/auth/account` responde `501`. Antes de enviar a Play debe borrar la cuenta de identidad, datos de `biblioteca`, objetos privados y sesiones; además debe existir una URL pública que permita iniciar la solicitud sin ingresar a la app.
2. El backend contiene Stripe Checkout para el plan Pro. Una compilación distribuida por Play no debe exhibir ni dirigir a ese flujo para funciones digitales hasta integrar Play Billing o verificar una excepción regional aplicable.

## Controles antes de enviar

- Ejecutar `node C:\Users\sergio\Desktop\QUANTUMHIVE FEDERADO\skills\quantumhive-play-store-readiness\scripts\auditar-play-store.mjs .`.
- Confirmar una cuenta de revisión y el recorrido real de inicio de sesión, ingesta, error, borrado de cuenta y cierre de sesión.
- Completar Data safety con email/cuenta, enlaces y MP4, transcripciones, conversaciones, diagnósticos y los procesadores Neon, Cloudflare, Alibaba y Stripe si corresponde.
- Construir el AAB de la TWA y comprobar `packageId`, `targetSdk`, permisos y la huella de firma contra el `assetlinks.json` publicado.
- No subir, enviar a revisión ni alterar cobros desde este proceso sin autorización explícita.

## Recurso federado

La skill reutilizable vive en `C:\Users\sergio\Desktop\QUANTUMHIVE FEDERADO\skills\quantumhive-play-store-readiness`. Usa el playbook de `mjmirza/app-store-compliance` como una segunda barrera; un resultado estático no garantiza aprobación.
