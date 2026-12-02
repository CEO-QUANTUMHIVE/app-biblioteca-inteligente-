# Esquema privado de Biblioteca

`aplicar.ts` aplica, en orden, los archivos SQL numéricos de esta carpeta,
excluyendo `*.retroceso.sql`. Usa `DATABASE_URL_UNPOOLED` y rechaza un host
`-pooler` para las migraciones. No imprime la conexión ni las claves.

```sh
npx tsx migraciones/aplicar.ts
```

El esquema `biblioteca` es independiente de `neon_auth`. La identidad la
verifica el servidor con Neon Auth. Todas las consultas del dominio llevan
`usuario_id` derivado de esa identidad; el navegador no elige el dueño. Las
relaciones entre recursos, categorías, colecciones y conversaciones tienen
claves foráneas compuestas para impedir asociaciones entre usuarios.

Los recursos conservan datos flexibles en JSONB; identidad, URL normalizada,
fechas, estado de ingesta y relaciones tienen columnas e índices. La
deduplicación y los cupos por usuario usan transacciones y bloqueos de
PostgreSQL para funcionar también con varias instancias. Los análisis tienen
un identificador de arrendamiento: una ejecución vencida no puede sobrescribir
el resultado de una ejecución posterior. El arrendamiento no reemplaza a un
procesador durable de tareas.

La búsqueda implementada utiliza texto completo en español de PostgreSQL
sobre título, resumen y transcripción. Todavía no genera embeddings ni promete
búsqueda semántica. El asistente conserva sus mensajes y sólo acepta
referencias a los recursos seleccionados de la biblioteca autenticada. Por
ahora no genera acciones automáticas ni aprende preferencias: los listados
vacíos son reales. Los endpoints de acciones devuelven 404.

Cada SQL es aditivo e idempotente. El retroceso conserva datos y restaura el
artefacto anterior de la aplicación; no elimina tablas. Antes de aplicar en
producción, verificar la migración en una rama de Neon. El runner usa un
bloqueo de sesión para impedir dos migraciones simultáneas.
