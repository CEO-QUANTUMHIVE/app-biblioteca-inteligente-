# Federación de la app Biblioteca Inteligente

Estado revisado el 3 de diciembre de 2026. La integración propuesta conserva
**un solo departamento: `biblioteca-inteligente`**. La PWA es un componente
de ese departamento, con repositorio y grafo propios. No se crea otro CEO ni
se reemplaza el repositorio anterior.

## Actualización del 23 de diciembre de 2026

Lo que se agregó, todavía sin aplicar en ninguna base:

- **QuantumCore**, rama `quantumcore/vincular-app-neon-al-departamento-biblio`:
  migración `20261223010000_repositorios_por_componente` con su retroceso.
  Agrega `vincular_repositorio_a_departamento`, que suma la app como
  componente `app-pwa` del departamento existente sin tocar su CEO, su
  nombre ni la conexión del repositorio anterior, y rechaza un repositorio
  de otro departamento. `contexto_de_departamento` agrega la lista
  `repositorios`. Herramienta: `herramientas/vincular_repositorio.py`.
  `equipar_departamento.py` elige el repositorio por `--repositorio` o por
  el remoto de git y corta si no está vinculado, y el grafo semántico ya
  excluye `.data` y `.cloudflare`.
- **Esta app**, rama `quantumcore/federar-con-quantumcore`:
  `.quantumhive/componente.json`, `CLAUDE.md` y
  `npm run metricas:federacion`, que imprime conteos de ingestas por estado
  y el total de recursos para que el CEO los publique como hito. Sólo lee.

Pasos que faltan, en orden, y que requieren autorización de Sergio:

1. Aplicar la migración en Supabase (`python herramientas/aplicar_migracion.py
   20261223010000_repositorios_por_componente`).
2. Vincular:
   `python herramientas/vincular_repositorio.py biblioteca-inteligente app-pwa CEO-QUANTUMHIVE/app-biblioteca-inteligente-`.
   La GitHub App tiene que tener acceso a este repositorio; si lo tiene,
   cada push queda reflejado en la memoria del departamento.
3. Generar `MEMORIA.md` desde esta carpeta:
   `python "$RutaQuantumCore\herramientas\equipar_departamento.py" biblioteca-inteligente . --solo-memoria`.
4. Publicar el primer hito con un trabajo real del CEO.

Límite conocido: los trabajos que delega Dominus siguen yendo al
repositorio conectado más antiguo (el anterior). Elegir el componente al
delegar requiere otra migración en QuantumCore.

## Qué existe y qué falta

| Pieza | Evidencia actual |
| --- | --- |
| Departamento existente | El manifiesto del repositorio anterior declara `biblioteca-inteligente`, su CEO y la separación entre memoria detallada y resúmenes promovidos. No se revalidó su registro remoto en esta revisión. |
| Repositorio anterior | `CEO-QUANTUMHIVE/BIBLIOTECA-INTELIGENTE`; conserva `.quantumhive/departamento.json`, contrato y adaptador departamental. |
| Repositorio de esta app | `CEO-QUANTUMHIVE/app-biblioteca-inteligente-`, verificado con su remoto Git. |
| Grafo de esta app | Existe `graphify-out/graph.json`; se mantiene separado del grafo de QuantumCore y del repositorio anterior. |
| Contrato portable de la app | En esta revisión no existían `.quantumhive/departamento.json` ni `MEMORIA.md` en la app. No se copió la memoria generada del repositorio anterior. |
| Registro y comunicación central | Pendientes de asociar explícitamente el nuevo repositorio al departamento existente y validar la publicación de un hito autorizado. Las tablas de Neon y el despliegue de la PWA no demuestran esa integración. |

La identidad del repositorio anterior todavía describe su catálogo de
Supabase y su adaptador JavaScript. No representa automáticamente el
backend Neon de esta PWA. Esa diferencia debe quedar declarada como dos
componentes; no se debe presentar el adaptador anterior como conexión ya
implementada de la app.

## Información que puede compartir

QuantumCore recibe referencias del componente, contratos, versión Git,
despliegues comprobados, incidencias, bloqueos, decisiones que afecten a
otros departamentos y métricas agregadas. Cada hito debe incluir evidencia
y distinguir pruebas de navegador de pruebas en Android físico.

Los reels, archivos, conversaciones, categorías, preferencias, identidades
y bibliotecas personales permanecen en el backend de la app. Esta
integración no publica sus contenidos, sus enlaces privados ni sus
credenciales. No replica tablas de Neon en QuantumCore ni conecta la app
directamente a la base de otro departamento.

## Herramientas existentes de QuantumCore

Las rutas de esta sección son relativas a la raíz de
`C:\Users\sergio\Desktop\QUANTUMHIVE FEDERADO\quantumcore-limpio`.

- `herramientas/registrar_departamento.py`: llama a
  `quantumcore.registrar_departamento`. La función usa el código del
  departamento para actualizarlo sin duplicarlo y permite asociarle varios
  repositorios. **No es una operación de alta de componente aislada**:
  también actualiza nombre, descripción, estado, CEO y conexión.
- `supabase/migrations/20260811120000_fase_5a_alta_de_departamentos.sql`:
  implementación inspeccionada de ese registro. La conexión usa un código
  único `<departamento>-repositorio`; su `ON CONFLICT` sólo cambia estado y
  fecha, no `destino_id`. Repetir el alta con el repositorio nuevo no crea
  una conexión específica de la app ni demuestra que el enrutamiento la use.
- `herramientas/equipar_departamento.py`: genera contexto, contrato,
  manifiesto, reglas y memoria proyectada del departamento. Actualmente
  recibe un repositorio singular del contexto y no ofrece un argumento
  para seleccionar el componente. Ejecutarlo sin resolver esa selección
  puede equipar la app con el identificador del repositorio anterior.
- `herramientas/federacion.py`: coteja remotos Git con
  `quantumcore.repositorios`. Descubre sólo carpetas inmediatamente debajo
  de la raíz federada; la ubicación actual `.worktrees/app-neon` no se
  descubre como un repositorio hermano independiente.
- `herramientas/equipar_federacion.py`: reescribe `AGENTS.md` y `CLAUDE.md`
  de la raíz federada. No registra por sí mismo un componente ni transporta
  sus eventos. No hace falta ejecutarlo para actualizar el grafo de la app.

No se ejecutaron estas operaciones de registro o equipamiento durante la
revisión. Tampoco se hicieron escrituras en QuantumCore o en su base.

## Alta mínima pendiente en el plano central

La operación central debe comprobar que `biblioteca-inteligente` ya existe
y asociar a su mismo ID el repositorio de la PWA, conservando el repositorio
anterior, su conexión y su CEO. La app necesita una referencia propia de
componente/servicio y una conexión con identidad distinta de la conexión
principal anterior, si va a recibir trabajos por esa vía.

El esquema ya contempla `repositorios`, `servicios`, `contratos` y
`referencias_grafo`. Esta última guarda departamento, repositorio, ruta del
grafo, commit y fecha de sincronización; **no almacena un grafo fusionado**.
Las definiciones inspeccionadas están en
`supabase/migrations/20260810160000_fase_5a_piloto_fabrica_web.sql`.

Falta una operación de componente que preserve esos límites y permita
seleccionar el repositorio correcto al generar su contexto. No se inventa
un comando `registrar_componente` ni un argumento `--repositorio`: no
existen en las herramientas revisadas. La corrección de ese registro y
selector corresponde a QuantumCore y queda pendiente de su integración y
verificación, fuera de esta app.

La corrección tiene trabajo oficial dirigido a **QuantumCore**:

- ID: `f0b04792-1e9c-4f06-9393-00e9f7a4de1d`.
- Rama prevista: `quantumcore/vincular-app-neon-al-departamento-biblio`.
- Estado: **ENCOLADO / PENDIENTE DE EJECUCIÓN**.
- Alcance: registro de varios repositorios y adaptación de equipamiento,
  referencias e hitos con protección de datos privados, y comprobaciones
  de idempotencia y autorización sin duplicar el departamento.

Crear ese trabajo no demuestra que se haya ejecutado ni que la federación
de la app esté completa. No se inició un CEO remoto ni una llamada a modelos
como parte de esta revisión.

## Actualizar Graphify localmente

La herramienta canónica es `herramientas/actualizar_grafo_local.py` de
QuantumCore. Reconstruye la estructura con Graphify y genera la capa
semántica local sin APIs de modelos. El parámetro `--raiz` limita la
operación al repositorio seleccionado.

Desde la raíz de esta app, el recorrido instalado y verificado es:

```powershell
npm run grafo:actualizar
graphify query "actualización de la app y flujo de recepción" --budget 1000
```

El alias npm reconstruye la capa AST de Graphify sin APIs. No ejecuta
todavía el generador semántico de QuantumCore: ese generador recorre todos
los Markdown y su lista actual de exclusiones no incluye `.data` ni
`.cloudflare`. Antes de reutilizarlo hay que limitarlo a entradas públicas
para evitar incorporar artefactos privados al mapa. No se ejecutó sobre
esta app ni se afirma que la capa semántica esté sincronizada.

El comando actualiza sólo el grafo de la app. No publica contenido en
QuantumCore. Después de cambiar código o documentación se ejecutan las
comprobaciones adecuadas, se regenera el grafo y se comprueba que la consulta
incluya los archivos recientes. Los grafos de otros repositorios se
consultan como referencias; no se fusionan.

La generación se hace en el clon principal del repositorio, no como entrega
de un worker que sólo regenere artefactos. Deben excluirse secretos,
archivos privados de ejecución y catálogos de usuarios de la entrada al
grafo. La referencia central puede apuntar al grafo local y a su commit,
sin subir su contenido completo. El alias AST no depende de la ubicación
de QuantumCore; requiere el ejecutable local de Graphify y falla si falta.

La app dispone de `npm run grafo:actualizar` para esa actualización y de
`npm run verificar:cambios` para su recorrido de verificación. Estos comandos
mantienen la evidencia local; no ejecutan el trabajo central encolado ni
publican automáticamente bibliotecas personales.

## Comunicar un hito y comprobar que quedó escrito

Hay dos mecanismos existentes; ninguno consiste en editar `MEMORIA.md`:

1. Para un trabajo realmente delegado y con reserva activa,
   `herramientas/ceo_departamental.py`, método `publicar_resultado`, llama a
   `quantumcore.promover_resumen_de_trabajo` y a `completar_trabajo` dentro
   de una misma transacción. Sin reserva válida no se debe simular esa
   entrega ni fabricar un trabajo completado.
2. Para una promoción autorizada por usuario, existe
   `POST /v1/resumenes/promover`, implementado en
   `interfaz/app/v1/resumenes/promover/route.ts`. Requiere una identidad
   autorizada de QuantumCore; una sesión Neon de la PWA no la sustituye.
   Exige `departamento_id`, `repositorio_id`, título, contenido,
   `origen_tipo`, `origen_id`, evidencia y clasificaciones. Para un hito de
   código se puede declarar `origen_tipo=commit`, su SHA completo,
   `clasificacion_confianza=validada_departamento`,
   `clasificacion_sensibilidad=interna` y `ambito_lectura=ecosistema`.
   La evidencia debe referenciar el commit y las comprobaciones reales,
   sin datos de usuarios.

La publicación se considera verificada cuando devuelve un ID de resumen y
éste se vuelve a leer mediante `quantumcore.contexto_de_departamento` o una
consulta autorizada desde otra conexión, cotejando departamento,
repositorio, origen y evidencia. Un mensaje de consola, un archivo local o
la existencia del manifiesto no sustituyen esa lectura durable.

Para renovar una memoria proyectada, una vez resuelto el registro y el
contexto del componente, el comando existente es:

```powershell
python "$RutaQuantumCore\herramientas\equipar_departamento.py" biblioteca-inteligente . --solo-memoria
```

Este comando sólo descarga la proyección del contexto central; no promueve
novedades de la app. No se debe ejecutar todavía como si la asociación
central del componente ya estuviera comprobada.
