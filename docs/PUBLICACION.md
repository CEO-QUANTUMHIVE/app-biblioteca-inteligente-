# Publicación de la PWA

Dominio: `https://biblioteca.quantumhive.com.ar`.
Worker: `biblioteca-inteligente`, cuenta Cloudflare de QuantumHive.

La compilación pública usa la API del mismo origen y la identidad de Neon.
`/api/*` y `POST /share-target` se reenvían a la función `biblioteca` de Neon;
las rutas SPA se sirven como archivos estáticos. El HTML, manifest, versión
y Service Worker se revalidan. Las respuestas privadas usan `no-store`.
La autenticación también pasa por `/api/neon-auth/*`: el backend conserva
Neon Managed Auth y adapta el alcance de sus cookies al dominio de la PWA.
El registro exige ocho caracteres y avisa si una cuenta ya existe para
que el usuario ingrese con su contraseña.

```powershell
npm run lint
npm test
npm run build:publicacion
npm run deploy
```

`build:publicacion` conserva la configuración local, sobrescribe las variables
públicas sólo durante la compilación y comprueba que el artefacto no contenga
direcciones de la API local ni secretos presentes en el entorno privado.
La CLI está fijada en la dependencia de desarrollo `cf`; se usa Build Output
precompilado para conservar Vite y el Service Worker existentes.

La publicación anterior redirigía el dominio a un túnel temporal fuera de
servicio. Se conservó el registro DNS y se actualizó su destino al Worker;
se agregó la ruta exclusiva del subdominio y se desactivó únicamente su regla
de redirección. Las reglas de los otros servicios se conservaron. La copia
previa está en `.data/retroceso-dominio.json`, ignorada por Git.

## Actualizar la instalación del teléfono

Si la PWA instalada pertenece a este dominio, al abrirla con conexión busca
el Service Worker nuevo y se recarga después de activarlo. Si queda la pantalla
anterior, cerrar todas las ventanas de la PWA y abrirla de nuevo permite
completar la activación. La instalación de una dirección temporal de otro
origen necesita instalarse desde el dominio definitivo.

La evidencia del recorrido Android físico debe aportarla un teléfono real;
las pruebas de navegador no la sustituyen. `/version.json` identifica el
commit del artefacto publicado.

La prueba de acceso usa los formularios reales, consulta el perfil y la
biblioteca privados y recarga la página para comprobar la sesión. No usa
el modo demostración. Sus credenciales de prueba permanecen en memoria.

```powershell
$env:NEON_PRUEBA_UI_ORIGENES='https://biblioteca.quantumhive.com.ar,http://127.0.0.1:3000'
node --import tsx scripts/probar-acceso.ts --crear-cuenta
```

Ese comando crea una cuenta de prueba; no invoca modelos ni borra datos.

## Retroceso

Restaurar una versión anterior del Worker conserva el dominio y los datos
de Neon. No borrar tablas, usuarios ni recursos. No reactivar el túnel
temporal caído como supuesto servicio operativo. Si el backend falla, su
respuesta de error no se sustituye con datos de demostración.

## Servicios y presupuesto

La base, identidad, almacenamiento y progreso usan Neon. Alibaba Model Studio
se configura como proveedor del asistente en la nube. Su clave es un secreto
de la función, y las inferencias se bloquean hasta comprobar la cuota y el
ajuste remoto `Free Quota Only` del modelo elegido. Esto no equivale a una
garantía de modelos gratuitos permanentes. La validación completa de video y
audio y la adquisición de reels desde enlaces siguen pendientes.
