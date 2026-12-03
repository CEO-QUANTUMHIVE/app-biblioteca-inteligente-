# Incidente de acceso y recepción — 3 de diciembre de 2026

Sergio informó que no puede ingresar desde la PWA instalada en su teléfono
y que compartir un reel termina en una página inexistente. El fallo del
dispositivo sigue pendiente de reproducir: todavía falta la URL exacta que
abre el teléfono. Un origen o una versión anterior de la instalación es una
hipótesis, no una causa confirmada.

## Evidencia del despliegue actual

La revisión de sólo lectura se hizo contra
`https://biblioteca.quantumhive.com.ar`, publicado desde el commit
`0646df9`. La portada y `/bienvenida` entregaron el bundle
`/assets/index-Kq5PUj-K.js`, coincidente con el artefacto local. No hubo
redirección a un túnel temporal ni una dirección de API de localhost en
el bundle publicado.

| Comprobación anónima | Resultado |
| --- | --- |
| `/` y `/bienvenida` | 200, HTML de la PWA actual. |
| `/api/salud` | 200, JSON del backend. |
| `/api/neon-auth/get-session` | 200 con `null`, esperado sin sesión. |
| `/api/neon-auth/token` | 401 `UNAUTHORIZED`, esperado sin sesión. |
| `/api/auth/me` | 401 con indicación de ingresar, esperado sin sesión. |
| Service Worker en Chrome con vista móvil | Activo en el mismo dominio y alcance `/`; sin errores JavaScript al cargar el acceso. |

El proxy de autenticación se ejecuta antes de la autorización de la API.
Permite las rutas que usa el acceso por correo y contraseña: registro,
ingreso, sesión, JWT y cierre. Mantiene los atributos Secure, HttpOnly y
SameSite que devuelve Neon, elimina Domain y fija Path `/`. Esta revisión
no leyó cookies del teléfono ni utilizó la contraseña de Sergio.

La prueba del flujo de recepción en Chrome headless con el Service Worker
controlando la página obtuvo `POST /share-target` → **303** →
`GET /recibir` → **200**. La interfaz mostró **“Enlace recibido”** y
conservó el enlace en `sessionStorage` bajo `bi_pending_share_v1` antes
del ingreso. Esto demuestra la recepción en ese navegador y origen; no
demuestra el funcionamiento del menú Compartir de Android ni resuelve el
fallo informado en la instalación del teléfono.

Una consulta agregada de sólo lectura a `neon_auth.user` y
`biblioteca.perfiles` encontró únicamente cuentas con los dominios de
prueba reservados `example.com` y `example.invalid`; no encontró cuentas
fuera de esos dominios. No se consultaron ni imprimieron correos,
contraseñas, cookies o datos de recursos. Por tanto, no hay evidencia de
que el alta informada desde el teléfono haya llegado a este Neon. Esto
no identifica por sí solo el origen ni la causa del fallo del dispositivo.

## Corrección acotada preparada

El registro exigía ocho caracteres, pero el campo indicaba un mínimo de
seis. Chrome confirmó que una contraseña de seis caracteres resultaba
inválida y no enviaba el formulario. El texto ahora informa **“Mínimo 8
caracteres”** para registro. El ingreso conserva un mínimo de un carácter
para permitir las contraseñas existentes.

Además, un fallo al terminar el onboarding no tenía un aviso visible.
Ahora se muestra el mensaje mediante `role="alert"` en esa pantalla,
se conserva la cuenta y el estado del usuario, y se habilita nuevamente
el botón para reintentar. Un nuevo intento limpia el aviso anterior.
Esta corrección todavía requiere integración y publicación; no se
presenta como una modificación ya instalada en el teléfono.

No se crearon cuentas ni se hicieron inferencias durante este diagnóstico
y corrección. No se modificó la identidad de ningún usuario.

## Próxima comprobación

Registrar la URL exacta y el texto visible del error en el teléfono, tanto
al abrir la app como al compartir. Cotejar ese origen con el dominio
publicado y la instalación actual. Si el origen coincide, comprobar si
`/api/neon-auth/get-session` devuelve `null` o un objeto desde ese mismo
navegador, sin copiar sus datos personales ni sus credenciales. La
comprobación final sigue siendo el recorrido desde la PWA instalada en
un teléfono Android físico.
