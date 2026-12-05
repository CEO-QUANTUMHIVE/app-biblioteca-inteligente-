# Android / Google Play — preparación del 5 de diciembre de 2026

La app se empaqueta como TWA para `ar.com.quantumhive.biblioteca`, con origen `https://biblioteca.quantumhive.com.ar`. La configuración de preparación vive en `android/preparacion.json`. Los borradores históricos `twa/` y `TWA-SETUP.md` no son evidencia de un AAB generado y contienen una referencia obsoleta a API 34.

## Estado comprobado en esta PC

No se localizaron `java`, `adb`, `bubblewrap` ni `gradle` en PATH. Tampoco se encontró un SDK en `%LOCALAPPDATA%/Android` ni Java en `Program Files/Java`. No hay AAB ni firma comprobados. No se instalaron herramientas ni se creó una clave de firma.

Google exige actualmente API objetivo 36 para nuevas apps móviles y actualizaciones. Bubblewrap 1.25.0 incluye plantilla con `compileSdkVersion 36` y `targetSdkVersion 36`. El manifiesto dentro del AAB real manda: no basta un valor en la configuración de preparación.

Fuentes consultadas:

- [Google Play: target API](https://support.google.com/googleplay/android-developer/answer/11926878)
- [Bubblewrap CLI: init/build y nombre de artefactos](https://github.com/GoogleChromeLabs/bubblewrap/blob/main/packages/cli/README.md)
- [Plantilla Android oficial de Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap/blob/main/packages/core/template_project/app/build.gradle)
- [Chrome: TWA, firma y Digital Asset Links](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)

## Generación cuando el SDK esté disponible

1. Instalar/preparar JDK, Android SDK y Bubblewrap 1.25.0 o posterior comprobando la plantilla objetivo. Aceptar licencias de Android conscientemente. La instalación puede descargar herramientas; este documento no las instala automáticamente.
2. Ejecutar Bubblewrap desde una carpeta de compilación privada dentro de `.data/`, no encima de `twa/` ni de código existente:

```powershell
bubblewrap init --manifest="https://biblioteca.quantumhive.com.ar/manifest.webmanifest" --directory=".data/android-biblioteca"
```

3. Confirmar paquete `ar.com.quantumhive.biblioteca`, host, nombre y compartir antes de generar. Conservar la clave de subida fuera de Git. No pasar contraseñas en argumentos, documentos ni logs; usar el prompt interactivo seguro.
4. Dentro de la carpeta generada ejecutar `bubblewrap build`. Verificar `app-release-bundle.aab` y `app-release-signed.apk`. No usar `play publish` todavía: el envío a Play Console es una acción independiente.
5. Conservar la huella pública SHA-256 de **App signing** mostrada por Play Console. La firma que distribuye Google puede diferir de la clave local de subida: la huella del keystore local por sí sola no acredita el AAB instalado desde Play.

## Digital Asset Links

El archivo web debe declarar `namespace: android_app`, `package_name` y huella de firma real. Un target `web` por sí solo no acredita una app Android.

```powershell
node scripts/android-assetlinks.mjs --paquete ar.com.quantumhive.biblioteca --huella <SHA256_REAL_DE_APP_SIGNING>
```

El comando imprime JSON, no cambia el sitio ni crea firmas. Permite repetir `--huella` cuando sea necesario acreditar más de un certificado real. Publicar su salida en `https://biblioteca.quantumhive.com.ar/.well-known/assetlinks.json` requiere ajustar la ruta que sirve el backend/proxy y comprobar la respuesta HTTPS final; añadir un archivo estático que el proxy no sirve no alcanza.

## Puerta de verificación del AAB

Con Java/JDK y el JAR oficial de bundletool disponibles:

```powershell
node scripts/android-verificar.mjs --aab .data/android-biblioteca/app-release-bundle.aab --bundletool <RUTA_BUNDLETOOL_JAR> --assetlinks <RUTA_JSON_VALIDO> --huella-play <SHA256_REAL_DE_APP_SIGNING>
```

El script falla si faltan AAB, huella o herramientas; inspecciona paquete, SDK y permisos del AAB mediante bundletool y comprueba que jarsigner reconozca una firma. Las huellas son públicas; nunca necesita leer una contraseña ni el keystore. Un resultado local favorable no certifica aprobación de Play ni una prueba en teléfono.

## Evidencia todavía necesaria

- Play Console: cuenta de desarrollador verificada, paquete disponible/registrado, firma de app, Data safety, privacidad, eliminación de cuenta, clasificación, ficha, capturas y credenciales de revisión vigentes. Usar una cuenta sintética sin recursos personales.
- Revisar el manifiesto y permisos del artefacto: explicar los que efectivamente se incluyan; no declarar ausencia sólo porque la PWA no pide cámara o ubicación.
- Probar en Android físico instalación, login, compartir desde Instagram, cerrar mientras procesa, resultado persistido, error con fuente original y actualización sin perder sesión.
- Instalar desde un canal interno de Play para comprobar la firma distribuida y el comportamiento TWA sin barra del navegador. Una instalación local sólo prueba su certificado local.
- Mantener los pagos deshabilitados para la primera versión gratuita.

No se marcó ninguno de estos puntos como completado ni se envió un paquete a Play.
