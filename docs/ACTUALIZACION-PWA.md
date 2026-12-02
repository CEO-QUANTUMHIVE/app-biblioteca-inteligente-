# Actualización de la PWA instalada

La app conserva `id: /`, `start_url: /` y `scope: /` en el manifest.
`registerSW` registra el Service Worker y el plugin usa `autoUpdate`;
`skipWaiting()` y `clientsClaim()` activan la revisión nueva. El cliente del
plugin recarga la app al activarse una actualización. No requiere otro botón
de instalación ni un cambio visual.

Al volver a primer plano o recuperar conexión, el proveedor PWA solicita
`registration.update()`, como máximo una vez por minuto. Una sesión visible
larga también comprueba una vez por hora. Estos controles sólo se ejecutan
en compilación de producción. Si falla la red, se conserva la versión
instalada y puede volver a comprobar después.

El fallback sin conexión usa `matchPrecache('/index.html')`, que resuelve la
clave revisionada de Workbox. `caches.match('/index.html')` no encontraba esa
clave y podía dejar una navegación interna sin pantalla al perder la red.
Sólo se precargan la pantalla pública y sus archivos; `/api/*` siempre usa
la red. El receptor `POST /share-target` tampoco pertenece al fallback SPA.

## Requisitos de publicación

- Publicar sobre el mismo origen desde el que se instaló la PWA: esquema,
  host y puerto. El alcance y el identificador del manifest deben conservarse.
- Servir `/sw.js` y el HTML con revalidación (`Cache-Control: no-cache`),
  sin una redirección hacia un host distinto. Los archivos con hash pueden
  usar caché larga e inmutable.
- Mantener las rutas de la SPA y atender `/api/*` y `/share-target` antes del
  fallback a `index.html`.
- Compilar para el backend accesible desde el teléfono. Un `localhost` en
  las variables públicas señala al propio teléfono, no a la PC de desarrollo.

Si `biblioteca.quantumhive.com.ar` redirigía a un host de
`trycloudflare.com` al instalar, el origen efectivo pudo ser el túnel.
Publicar en el dominio propio no puede reemplazar silenciosamente una PWA
instalada desde ese otro origen. Hay que mantener y actualizar el host
anterior, o abrir el dominio definitivo e instalar desde allí. El navegador
puede mostrar dos instalaciones porque son aplicaciones de orígenes distintos.

Después de publicar, cerrar y volver a abrir la app con conexión permite al
navegador buscar la nueva revisión. No se debe prometer un plazo exacto de
actualización: el sistema operativo y el navegador controlan ese proceso.

## Verificación ejecutada

El 2 de diciembre de 2026, `npm run lint` finalizó con código 0.
`node --import tsx scripts/probar-actualizacion-pwa.ts` aprobó **4/4**
comprobaciones en Chrome con una compilación de producción aislada:

1. Service Worker registrado, activado y controlando la página.
2. Una respuesta API privada no entró en caché y falló al quedar sin red.
3. La navegación a `/perfil` sin conexión devolvió el HTML revisionado.
4. Una segunda revisión de `/sw.js` se activó y recargó la app en el mismo
   origen, sin otra instalación.

La prueba no consulta datos reales ni crea cuentas. Conserva su compilación
en `.data`, excluido de Git, y no modifica `dist`. No prueba la actualización
de una instalación de Android físico ni una migración entre orígenes.

Referencias primarias: [actualización automática de Vite PWA](https://vite-pwa-org.netlify.app/guide/auto-update),
[actualizaciones periódicas](https://vite-pwa-org.netlify.app/guide/periodic-sw-updates)
y [precaché revisionada de Workbox](https://developer.chrome.com/docs/workbox/modules/workbox-precaching).
