# Preparación para Google Play

Estado inicial: **BLOQUEADO**. Este documento separa evidencia local de la evidencia que sólo puede obtenerse con el AAB final, Play Console y producción.

## Estado actualizado — 5 de diciembre de 2026

1. Sergio confirmó que todavía no tiene cuenta de Play Console. No se abrió ninguna cuenta ni se realizaron pagos. Alta, verificación, firma de distribución y envío requieren esa cuenta.
2. Se implementó solicitud de eliminación con contraseña, bloqueo de acceso y limpieza durable. La ruta `delete-user` del Neon Auth real devuelve404; por eso la identidad requiere atención administrativa con `scripts/atender-eliminacion.ts`, que usa la CLI oficial sólo para una solicitud autenticada existente. La prueba sintética confirmó aceptación202, bloqueo403 y eliminación administrativa real de la identidad. El cierre de limpieza debe comprobarse después de su espera de15min; el seguimiento de cargas tardías dura24h. No llamar automático al paso administrativo.
3. Los pagos están deshabilitados: la API activa no llama a Stripe. Los borradores de suscripciones se conservan fuera del artefacto; ya no son un bloqueo de la versión gratuita.
4. Falta AAB firmado, SDK/JDK y prueba Android real. Véase `ANDROID-PLAY.md`. El backend sólo publica Asset Links Android cuando recibe `ANDROID_CERTIFICADOS_SHA256` válido; no se inventa una firma.

La cuota gratuita tiene un corte configurado para16/12/2026 y la capacidad de45 inferencias globales/24h es de piloto. Videos grandes: compresión local probada pero empaquetado Linux ARM64 pendiente. Ver `OPERACION-PRODUCCION.md` y `VIDEO-GRANDE.md`.

## Controles antes de enviar

- Ejecutar `node C:\Users\sergio\Desktop\QUANTUMHIVE FEDERADO\skills\quantumhive-play-store-readiness\scripts\auditar-play-store.mjs .`.
- Confirmar una cuenta de revisión y el recorrido real de inicio de sesión, ingesta, error, borrado de cuenta y cierre de sesión.
- Completar Data safety con email/cuenta, enlaces y MP4, transcripciones, conversaciones, diagnósticos y los procesadores Neon, Cloudflare, Alibaba y Stripe si corresponde.
- Construir el AAB de la TWA y comprobar `packageId`, `targetSdk`, permisos y la huella de firma contra el `assetlinks.json` publicado.
- No subir, enviar a revisión ni alterar cobros desde este proceso sin autorización explícita.

## Recurso federado

La skill reutilizable vive en `C:\Users\sergio\Desktop\QUANTUMHIVE FEDERADO\skills\quantumhive-play-store-readiness`. Usa el playbook de `mjmirza/app-store-compliance` como una segunda barrera; un resultado estático no garantiza aprobación.
