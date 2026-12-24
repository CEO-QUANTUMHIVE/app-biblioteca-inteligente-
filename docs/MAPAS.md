# Mapas visuales

Pedido de Sergio (24/12/2026): que la IA conecte los reels, diga qué se
complementa con qué y para qué sirve, y que vaya conociendo a cada persona
**por los reels que manda**. Va en una pestaña nueva, "Mapas visuales".

## Qué muestra la pestaña (`/mapas`)

- **Van juntos**: reels que se complementan, en orden, con qué aporta cada uno.
- **Mapa**: árbol que se abre por ramas (tema, subtema, reel). Al tocar un
  reel se ven sus conexiones y el motivo.
- **Tus temas**: de qué guarda, herramientas que se repiten y en qué parece
  estar, siempre con los reels que lo muestran.

## Cómo se conectan

1. **Sin IA y sin costo** (`src/shared/mapa.ts`): usa lo que cada análisis ya
   guardó en `recursos.datos` (herramientas, etiquetas, tema y subtema). Lo
   que está en más de uno de cada ocho reels no conecta por sí solo. Cada reel
   tiene hasta 4 conexiones de este tipo.
2. **Con IA** (`backend/mapa.ts`): una sola consulta de texto por biblioteca,
   con hasta 80 fichas cortas. No vuelve a mirar videos. Devuelve
   combinaciones y proyectos; el código descarta reels inventados.

La consulta usa el mismo cupo que los videos (45 cada 24 h) y corre sólo con la
cola vacía, con 3 reels nuevos o más, como máximo una vez por día por persona y
si quedan más de 10 usos. Si falla, espera 6 horas y conserva el mapa anterior.

No hay temas ni intereses escritos en el código ni en el pedido. El pedido
prohíbe deducir salud, dinero, religión, política, familia o carácter.

También se completa `relacionados` en el detalle de un reel (el servidor
devolvía siempre una lista vacía) y el asistente recibe una línea con los temas
de la biblioteca.

## Para sumarlo a `quantumcore/biblioteca-unificada`

Esta rama sale de `b7a7e54`, lo último en GitHub común a todas. Lo publicado
(`47e0fbb` y las categorías que nacen con los videos) está sólo en la PC de
Sergio, así que falta unirla ahí:

1. Unir la rama. Choques probables: `servicios.ts`, `ejecutor.ts` y `dominio.ts`.
2. **Enganchar el analizador de la PC**: Neon no llega al router de la PC, así
   que `backend/trabajador.ts` tiene que llamar a `relacionarSiHaceFalta()`
   cuando una vuelta no encontró videos. Sin eso, el mapa anda pero "Van
   juntos" queda vacío. En Neon, sólo debe correr si el servidor tiene IA propia.
3. Aplicar `007_mapas.sql` (la 006 ya existe en la unificada). El código tolera
   que falte la tabla.
4. `npm run verificar:cambios`, que además actualiza Graphify.
5. Publicar sólo con el sí de Sergio.

## Qué se probó y qué no

Probado: 14 pruebas nuevas con Node; el SQL y la migración en un PostgreSQL 16
descartable con dos usuarios (separación, concurrencia, espera tras una falla,
cupo reservado, cuenta en eliminación); la pantalla con un simulador de React.

Sin probar: la consulta con un modelo real, la compilación con Vite, el conjunto
completo de pruebas (faltan las dependencias del proyecto), un navegador y un
teléfono. Graphify no está actualizado en esta rama.
