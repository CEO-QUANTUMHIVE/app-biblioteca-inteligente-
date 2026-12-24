import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { streamSSE } from 'hono/streaming';
import type { PoolClient } from 'pg';
import { obtenerBase, transaccion } from './base';
import { idsRelacionados, leerMapa, perfilParaAsistente } from './mapa';
import { buildIdempotencyKey, parseSharePayload } from '../src/shared/shareParser';
import type { Categoria, ClasificacionIA, Ingesta, MensajeAsistente, PreferenciaAsistente, Recurso, ReferenciaBiblioteca, UserProfile } from '../src/shared/types';

export interface UsuarioAutenticado { id: string; email: string; name?: string; nombre?: string }
export type VariablesDominio = { usuario: UsuarioAutenticado };
export interface OpcionesDominio {
  alEncolar?: (usuarioId: string, ingestaId: string) => void;
  responderAsistente?: (entrada: { texto: string; recursos: Recurso[]; perfil?: string; historial: Array<{ rol: 'user' | 'assistant'; texto: string }> }, usuarioId: string) => Promise<{ texto: string; referencias: ReferenciaBiblioteca[]; acciones_propuestas: never[] }>;
  verificarLimiteAsistente?: (usuarioId: string) => Promise<void>;
}

const patronId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function objeto(valor: unknown): Record<string, any> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw new HTTPException(400, { message: 'Se esperaba un objeto JSON.' });
  return valor;
}
export function validarId(valor: unknown): string {
  if (typeof valor !== 'string' || !patronId.test(valor)) throw new HTTPException(400, { message: 'Identificador inválido.' });
  return valor;
}
function textoLimitado(valor: unknown, maximo: number, obligatorio = false): string {
  if (typeof valor !== 'string' || valor.trim().length > maximo || (obligatorio && !valor.trim())) throw new HTTPException(400, { message: 'El texto enviado no es válido o excede el límite.' });
  return valor.trim();
}
export function validarIds(valor: unknown): string[] {
  if (!Array.isArray(valor) || valor.length > 50) throw new HTTPException(400, { message: 'La selección admite hasta 50 elementos.' });
  return [...new Set(valor.map(validarId))];
}
function fecha(valor: Date | string): string { return valor instanceof Date ? valor.toISOString() : valor; }
const columnasRecurso = `r.id,r.usuario_id,r.datos,r.created_at,r.updated_at,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'nombre',c.nombre,'categoria_padre_id',c.categoria_padre_id) ORDER BY c.nombre)
    FROM biblioteca.recurso_categorias rc JOIN biblioteca.categorias c ON c.usuario_id=rc.usuario_id AND c.id=rc.categoria_id WHERE rc.usuario_id=r.usuario_id AND rc.recurso_id=r.id),'[]'::jsonb) AS categorias,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'nombre',c.nombre,'descripcion',c.descripcion) ORDER BY c.nombre)
    FROM biblioteca.recurso_colecciones rc JOIN biblioteca.colecciones c ON c.usuario_id=rc.usuario_id AND c.id=rc.coleccion_id WHERE rc.usuario_id=r.usuario_id AND rc.recurso_id=r.id),'[]'::jsonb) AS colecciones`;
const expresionBusqueda = `to_tsvector('spanish', (r.datos->>'titulo') || ' ' || (r.datos->>'resumen_completo') || ' ' || (r.datos->>'transcripcion'))`;
function recursoDeFila(fila: Record<string, any>): Recurso {
  return { ...fila.datos, id: fila.id, user_id: fila.usuario_id, workspace_id: fila.usuario_id, categorias: fila.categorias || [], colecciones: fila.colecciones || [], created_at: fecha(fila.created_at), updated_at: fecha(fila.updated_at) };
}
async function recursoPrivado(usuarioId: string, id: string, cliente: Pick<PoolClient, 'query'> = obtenerBase()): Promise<Recurso> {
  const { rows } = await cliente.query(`SELECT ${columnasRecurso} FROM biblioteca.recursos r WHERE r.usuario_id=$1 AND r.id=$2`, [usuarioId, validarId(id)]);
  if (!rows[0]) throw new HTTPException(404, { message: 'Recurso no encontrado.' });
  return recursoDeFila(rows[0]);
}
function ingestaDeFila(fila: Record<string, any>): Ingesta {
  return { ...fila.datos, id: fila.id, user_id: fila.usuario_id, workspace_id: fila.usuario_id, idempotency_key: fila.idempotencia, estado: fila.estado, progreso: fila.progreso, recurso_id: fila.recurso_id, error_publico: fila.error_publico, created_at: fecha(fila.created_at), updated_at: fecha(fila.updated_at) };
}
export async function obtenerIngesta(usuarioId: string, id: string): Promise<Ingesta> {
  const { rows } = await obtenerBase().query('SELECT * FROM biblioteca.ingestas WHERE usuario_id=$1 AND id=$2', [usuarioId, validarId(id)]);
  if (!rows[0]) throw new HTTPException(404, { message: 'Ingesta no encontrada.' });
  const ingesta = ingestaDeFila(rows[0]);
  ingesta.recurso = await recursoPrivado(usuarioId, ingesta.recurso_id!);
  return ingesta;
}
export async function asegurarPerfil(usuario: UsuarioAutenticado): Promise<UserProfile> {
  const nombre = (usuario.nombre || usuario.name || usuario.email.split('@')[0] || 'Mi biblioteca').slice(0, 120);
  const { rows } = await obtenerBase().query(`INSERT INTO biblioteca.perfiles(usuario_id,nombre) VALUES($1,$2)
    ON CONFLICT(usuario_id) DO UPDATE SET usuario_id=excluded.usuario_id RETURNING *`, [usuario.id, nombre]);
  return { id: usuario.id, email: usuario.email, nombre: rows[0].nombre, workspace_id: usuario.id, workspace_nombre: 'Mi biblioteca', onboarding_completado: rows[0].onboarding_completado, es_demo: false, created_at: fecha(rows[0].created_at) };
}
export async function marcarOnboarding(usuarioId: string): Promise<void> {
  await obtenerBase().query('UPDATE biblioteca.perfiles SET onboarding_completado=true WHERE usuario_id=$1', [usuarioId]);
}

export async function crearIngesta(usuarioId: string, entrada: { url?: string; title?: string; text?: string; origen?: string; idempotency_key?: string }): Promise<Ingesta> {
  objeto(entrada);
  if (JSON.stringify(entrada).length > 12000) throw new HTTPException(413, { message: 'El enlace compartido excede el tamaño permitido.' });
  for (const campo of ['url', 'title', 'text', 'origen', 'idempotency_key'] as const) if (entrada[campo] !== undefined && typeof entrada[campo] !== 'string') throw new HTTPException(400, { message: 'El contenido compartido debe contener texto.' });
  const enlace = parseSharePayload(entrada);
  if (!enlace.ok) throw new HTTPException(400, { message: enlace.message });
  const idempotencia = buildIdempotencyKey(usuarioId, enlace.urlNormalizada, entrada.idempotency_key);
  const ingestaId = await transaccion(async (cliente) => {
    // Serializa la deduplicación y los cupos de una biblioteca, incluso entre instancias.
    await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`biblioteca:${usuarioId}`]);
    const eliminacion = await cliente.query('SELECT 1 FROM biblioteca.eliminaciones_cuenta WHERE usuario_id=$1',[usuarioId]);
    if (eliminacion.rowCount) throw new HTTPException(403,{message:'La cuenta está en eliminación.'});
    const repetida = await cliente.query('SELECT id FROM biblioteca.ingestas WHERE usuario_id=$1 AND idempotencia=$2', [usuarioId, idempotencia]);
    if (repetida.rows[0]) return repetida.rows[0].id as string;
    const { rows: cuota } = await cliente.query("SELECT count(*)::int AS cantidad FROM biblioteca.ingestas WHERE usuario_id=$1 AND created_at >= date_trunc('day',now())", [usuarioId]);
    if (cuota[0].cantidad >= 50) throw new HTTPException(429, { message: 'Llegaste al límite diario de 50 enlaces de este plan.' });
    const existente = await cliente.query('SELECT id,datos FROM biblioteca.recursos WHERE usuario_id=$1 AND url_normalizada=$2', [usuarioId, enlace.urlNormalizada]);
    const recursoId = existente.rows[0]?.id || randomUUID();
    const ahora = new Date().toISOString();
    if (!existente.rows[0]) {
      const datos: Omit<Recurso, 'id' | 'created_at' | 'updated_at'> = {
        user_id: usuarioId, workspace_id: usuarioId, url_original: enlace.urlOriginal, url_normalizada: enlace.urlNormalizada,
        plataforma: enlace.plataforma, external_id: enlace.externalId, content_hash: null, creador: enlace.creadorInferido,
        thumbnail_url: null, video_url: null, titulo: entrada.title?.trim().slice(0, 140) || entrada.text?.trim().split('\n')[0].slice(0, 140) || 'Reel pendiente de análisis',
        titulo_original: entrada.title?.trim().slice(0, 300) || '',
        descripcion_original: entrada.text?.trim().slice(0, 10000) || '',
        resumen_breve: '', resumen_completo: '', idea_principal: '', puntos_importantes: [], tema: '', subtema: '', etiquetas: [],
        herramientas_mencionadas: [], personas_mencionadas: [], aplicaciones_practicas: [], idioma: '', transcripcion: '', nivel_relevancia: 0,
        fecha_contenido: null, es_favorito: false, archivado: false, estado_analisis: 'recibido', error_publico: null, es_demo: false, ultimo_acceso_at: ahora,
      };
      await cliente.query('INSERT INTO biblioteca.recursos(id,usuario_id,url_normalizada,datos) VALUES($1,$2,$3,$4)', [recursoId, usuarioId, enlace.urlNormalizada, datos]);
    }
    const id = randomUUID();
    const estado = existente.rows[0] ? 'duplicado' : 'pendiente';
    const datos = { url_original: enlace.urlOriginal, url_normalizada: enlace.urlNormalizada, plataforma: enlace.plataforma, external_id: enlace.externalId, origen: entrada.origen?.slice(0, 60) || 'pwa' };
    await cliente.query(`INSERT INTO biblioteca.ingestas(id,usuario_id,idempotencia,url_normalizada,recurso_id,estado,progreso,datos) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [id, usuarioId, idempotencia, enlace.urlNormalizada, recursoId, estado, estado === 'duplicado' ? 100 : 5, datos]);
    return id;
  });
  return obtenerIngesta(usuarioId, ingestaId);
}

/** Reclama un análisis de forma durable; no hay trabajo confiado a setImmediate. */
export async function reclamarIngesta(usuarioId: string, id: string): Promise<Ingesta & { arrendamiento_id: string }> {
  const arrendamientoId = randomUUID();
  await transaccion(async (cliente) => {
    await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`biblioteca:${usuarioId}`]);
    const actual = await cliente.query('SELECT estado,updated_at FROM biblioteca.ingestas WHERE usuario_id=$1 AND id=$2 FOR UPDATE', [usuarioId, validarId(id)]);
    if (!actual.rows[0]) throw new HTTPException(404, { message: 'Ingesta no encontrada.' });
    if (['guardado', 'duplicado'].includes(actual.rows[0].estado)) throw new HTTPException(409, { message: 'Esta ingesta ya terminó.' });
    const activas = await cliente.query("SELECT count(*)::int AS cantidad FROM biblioteca.ingestas WHERE usuario_id=$1 AND estado IN ('analizando','descargando','clasificando') AND coalesce(arrendamiento_vence_en,updated_at+interval '15 minutes')>now()", [usuarioId]);
    if (activas.rows[0].cantidad > 0) throw new HTTPException(429, { message: 'Ya hay un video analizándose en tu biblioteca.' });
    await cliente.query("UPDATE biblioteca.ingestas SET estado='analizando',progreso=50,error_publico=null,arrendamiento_id=$3,arrendamiento_vence_en=now()+interval '15 minutes',updated_at=now() WHERE usuario_id=$1 AND id=$2", [usuarioId, id, arrendamientoId]);
    await cliente.query("UPDATE biblioteca.recursos r SET datos=datos || '{\"estado_analisis\":\"procesando\",\"error_publico\":null}'::jsonb,updated_at=now() WHERE usuario_id=$1 AND id=(SELECT recurso_id FROM biblioteca.ingestas WHERE usuario_id=$1 AND id=$2)", [usuarioId, id]);
  });
  return { ...await obtenerIngesta(usuarioId, id), arrendamiento_id: arrendamientoId };
}

async function asegurarCategoria(cliente: PoolClient, usuarioId: string, nombre: string, padre: string | null): Promise<string> {
  const existente = await cliente.query('SELECT id FROM biblioteca.categorias WHERE usuario_id=$1 AND lower(nombre)=lower($2) AND categoria_padre_id IS NOT DISTINCT FROM $3::uuid', [usuarioId, nombre, padre]);
  if (existente.rows[0]) return existente.rows[0].id;
  const id = randomUUID();
  await cliente.query('INSERT INTO biblioteca.categorias(id,usuario_id,nombre,categoria_padre_id) VALUES($1,$2,$3,$4)', [id, usuarioId, nombre, padre]);
  return id;
}
export async function guardarAnalisisIngesta(usuarioId: string, id: string, clasificacion: ClasificacionIA, claveVideo: string, arrendamientoId: string): Promise<Ingesta> {
  await transaccion(async (cliente) => {
    await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`biblioteca:${usuarioId}`]);
    const actual = await cliente.query('SELECT recurso_id,estado,arrendamiento_id,arrendamiento_vence_en>now() AS vigente FROM biblioteca.ingestas WHERE usuario_id=$1 AND id=$2 FOR UPDATE', [usuarioId, validarId(id)]);
    if (!actual.rows[0] || actual.rows[0].estado !== 'analizando' || actual.rows[0].arrendamiento_id !== arrendamientoId || !actual.rows[0].vigente) throw new HTTPException(409, { message: 'El análisis ya no está activo.' });
    const datos = { ...clasificacion, estado_analisis: 'guardado', error_publico: null };
    await cliente.query('UPDATE biblioteca.recursos SET datos=datos || $3::jsonb,updated_at=now() WHERE usuario_id=$1 AND id=$2', [usuarioId, actual.rows[0].recurso_id, datos]);
    let padre: string | null = null;
    for (const nombre of [clasificacion.tema, clasificacion.subtema].filter(Boolean)) {
      padre = await asegurarCategoria(cliente, usuarioId, textoLimitado(nombre, 120, true), padre);
      await cliente.query('INSERT INTO biblioteca.recurso_categorias(usuario_id,recurso_id,categoria_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [usuarioId, actual.rows[0].recurso_id, padre]);
    }
    await cliente.query("UPDATE biblioteca.ingestas SET estado='guardado',progreso=100,error_publico=null,clave_video=$3,arrendamiento_vence_en=null,ultimo_codigo_error=null,updated_at=now() WHERE usuario_id=$1 AND id=$2", [usuarioId, id, claveVideo]);
  });
  return obtenerIngesta(usuarioId, id);
}
export async function fallarIngesta(usuarioId: string, id: string, mensaje: string, arrendamientoId: string): Promise<void> {
  await transaccion(async (cliente) => {
    const filas = await cliente.query("UPDATE biblioteca.ingestas SET estado='fallido',error_publico=$3,arrendamiento_vence_en=null,updated_at=now() WHERE usuario_id=$1 AND id=$2 AND estado='analizando' AND arrendamiento_id=$4 AND arrendamiento_vence_en>now() RETURNING recurso_id", [usuarioId, validarId(id), mensaje.slice(0, 300), validarId(arrendamientoId)]);
    if (filas.rows[0]) await cliente.query('UPDATE biblioteca.recursos SET datos=datos || $3::jsonb,updated_at=now() WHERE usuario_id=$1 AND id=$2', [usuarioId, filas.rows[0].recurso_id, { estado_analisis: 'fallido', error_publico: mensaje.slice(0, 300) }]);
  });
}

export function crearRutasDominio(opciones: OpcionesDominio = {}): Hono<{ Variables: VariablesDominio }> {
  const rutas = new Hono<{ Variables: VariablesDominio }>();
  rutas.post('/api/auth/onboarding', async (c) => { await marcarOnboarding(c.get('usuario').id); return c.json({ ok: true }); });
  rutas.post('/api/ingestas', async (c) => {
    const usuarioId = c.get('usuario').id;
    const ingesta = await crearIngesta(usuarioId, await c.req.json());
    if (ingesta.estado === 'pendiente' || ingesta.estado === 'recibido') opciones.alEncolar?.(usuarioId, ingesta.id);
    return c.json(ingesta, 201);
  });
  rutas.get('/api/ingestas/:id', async (c) => c.json(await obtenerIngesta(c.get('usuario').id, c.req.param('id'))));
  rutas.get('/api/ingestas/:id/events', async (c) => {
    const usuarioId = c.get('usuario').id;
    const id = validarId(c.req.param('id'));
    await obtenerIngesta(usuarioId, id);
    return streamSSE(c, async (flujo) => {
      // Ventana acotada: EventSource reconecta. No guarda estado sólo en memoria.
      for (let intento = 0; intento < 30 && !flujo.aborted; intento++) {
        const ingesta = await obtenerIngesta(usuarioId, id);
        await flujo.writeSSE({ data: JSON.stringify(ingesta) });
        if (['guardado', 'fallido', 'duplicado'].includes(ingesta.estado)) break;
        await flujo.sleep(2000);
      }
    });
  });
  rutas.post('/api/ingestas/:id/reintentar', async (c) => {
    const usuarioId = c.get('usuario').id;
    const actual = await obtenerIngesta(usuarioId, c.req.param('id'));
    if (!['fallido', 'pendiente', 'recibido'].includes(actual.estado)) throw new HTTPException(409, { message: 'El análisis no admite un reintento en su estado actual.' });
    const cambio = await obtenerBase().query("UPDATE biblioteca.ingestas SET estado='pendiente',progreso=5,error_publico=null,intentos_procesamiento=0,proximo_intento_en=now(),ultimo_codigo_error=null,arrendamiento_vence_en=null,updated_at=now() WHERE usuario_id=$1 AND id=$2 AND estado IN ('fallido','pendiente','recibido') RETURNING id", [usuarioId, actual.id]);
    if (!cambio.rowCount) throw new HTTPException(409, {message:'El análisis ya comenzó. Esperá a que termine antes de reintentar.'});
    opciones.alEncolar?.(usuarioId, actual.id);
    return c.json(await obtenerIngesta(usuarioId, actual.id));
  });
  rutas.get('/api/recursos', async (c) => {
    const usuarioId = c.get('usuario').id;
    const parametros: unknown[] = [usuarioId, c.req.query('archivados') === '1'];
    const condiciones = ["r.usuario_id=$1", "coalesce((r.datos->>'archivado')::boolean,false)=$2"];
    if (c.req.query('filtro') === 'favoritos') condiciones.push("(r.datos->>'es_favorito')::boolean=true");
    if (c.req.query('tema')) { parametros.push(c.req.query('tema')); condiciones.push(`r.datos->>'tema'=$${parametros.length}`); }
    for (const [campo, tabla, columna] of [['categoria_id', 'recurso_categorias', 'categoria_id'], ['coleccion_id', 'recurso_colecciones', 'coleccion_id']]) {
      if (c.req.query(campo)) {
        parametros.push(validarId(c.req.query(campo)));
        condiciones.push(`EXISTS(SELECT 1 FROM biblioteca.${tabla} x WHERE x.usuario_id=r.usuario_id AND x.recurso_id=r.id AND x.${columna}=$${parametros.length})`);
      }
    }
    const desde = Math.max(0, Math.min(Number(c.req.query('desde')) || 0, 100000));
    const filtro = condiciones.join(' AND ');
    const [recursos, conteo, categorias, colecciones, temas] = await Promise.all([
      obtenerBase().query(`SELECT ${columnasRecurso} FROM biblioteca.recursos r WHERE ${filtro} ORDER BY r.updated_at DESC LIMIT 100 OFFSET $${parametros.length + 1}`, [...parametros, desde]),
      obtenerBase().query(`SELECT count(*)::int AS total FROM biblioteca.recursos r WHERE ${filtro}`, parametros),
      obtenerBase().query('SELECT id,nombre,categoria_padre_id FROM biblioteca.categorias WHERE usuario_id=$1 ORDER BY nombre', [usuarioId]),
      obtenerBase().query('SELECT id,nombre,descripcion FROM biblioteca.colecciones WHERE usuario_id=$1 ORDER BY nombre', [usuarioId]),
      obtenerBase().query("SELECT datos->>'tema' AS nombre,count(*)::int AS cantidad FROM biblioteca.recursos WHERE usuario_id=$1 AND coalesce(datos->>'tema','')<>'' GROUP BY datos->>'tema' ORDER BY cantidad DESC LIMIT 100", [usuarioId]),
    ]);
    return c.json({ recursos: recursos.rows.map(recursoDeFila), total: conteo.rows[0].total, categorias: categorias.rows, colecciones: colecciones.rows, temas: temas.rows });
  });
  rutas.get('/api/mapa', async (c) => c.json({ mapa: await leerMapa(c.get('usuario').id) }));
  rutas.get('/api/recursos/:id', async (c) => {
    const usuarioId = c.get('usuario').id;
    const recurso = await recursoPrivado(usuarioId, c.req.param('id'));
    const ingestas = await obtenerBase().query('SELECT id FROM biblioteca.ingestas WHERE usuario_id=$1 AND recurso_id=$2 ORDER BY created_at DESC LIMIT 1', [usuarioId, recurso.id]);
    const ids = await idsRelacionados(usuarioId, recurso.id);
    const relacionados = ids.length ? (await obtenerBase().query(`SELECT ${columnasRecurso} FROM biblioteca.recursos r WHERE r.usuario_id=$1 AND r.id=ANY($2::uuid[]) ORDER BY array_position($2::uuid[],r.id)`, [usuarioId, ids])).rows.map(recursoDeFila) : [];
    return c.json({ recurso, relacionados, ingesta_id: ingestas.rows[0]?.id || null });
  });
  rutas.patch('/api/recursos/:id', async (c) => {
    const usuarioId = c.get('usuario').id;
    const id = validarId(c.req.param('id'));
    const entrada = objeto(await c.req.json());
    const cambios = validarCambioRecurso(entrada);
    await transaccion(async (cliente) => {
      await recursoPrivado(usuarioId, id, cliente);
      for (const [campo, tabla, columna, destino] of [['categoria_ids', 'recurso_categorias', 'categoria_id', 'categorias'], ['coleccion_ids', 'recurso_colecciones', 'coleccion_id', 'colecciones']]) {
        if (entrada[campo] !== undefined) {
          const ids = validarIds(entrada[campo]);
          const validos = await cliente.query(`SELECT id FROM biblioteca.${destino} WHERE usuario_id=$1 AND id=ANY($2::uuid[])`, [usuarioId, ids]);
          if (validos.rowCount !== ids.length) throw new HTTPException(404, { message: 'Alguna clasificación o colección no pertenece a tu biblioteca.' });
          await cliente.query(`DELETE FROM biblioteca.${tabla} WHERE usuario_id=$1 AND recurso_id=$2`, [usuarioId, id]);
          for (const seleccionado of ids) await cliente.query(`INSERT INTO biblioteca.${tabla}(usuario_id,recurso_id,${columna}) VALUES($1,$2,$3)`, [usuarioId, id, seleccionado]);
        }
      }
      await cliente.query('UPDATE biblioteca.recursos SET datos=datos || $3::jsonb,updated_at=now() WHERE usuario_id=$1 AND id=$2', [usuarioId, id, cambios]);
    });
    return c.json({ recurso: await recursoPrivado(usuarioId, id) });
  });
  rutas.post('/api/recursos/:id/reintentar', async (c) => {
    const usuarioId = c.get('usuario').id;
    const recurso = await recursoPrivado(usuarioId, c.req.param('id'));
    const { rows } = await obtenerBase().query('SELECT id FROM biblioteca.ingestas WHERE usuario_id=$1 AND recurso_id=$2 ORDER BY created_at ASC LIMIT 1', [usuarioId, recurso.id]);
    if (!rows[0]) throw new HTTPException(404, { message: 'Ingesta no encontrada.' });
    const actual = await obtenerIngesta(usuarioId, rows[0].id);
    if (!['fallido', 'pendiente', 'recibido'].includes(actual.estado)) throw new HTTPException(409, { message: 'Este recurso no admite reintento en su estado actual.' });
    const cambio = await obtenerBase().query("UPDATE biblioteca.ingestas SET estado='pendiente',error_publico=null,progreso=5,intentos_procesamiento=0,proximo_intento_en=now(),ultimo_codigo_error=null,arrendamiento_vence_en=null,updated_at=now() WHERE usuario_id=$1 AND id=$2 AND estado IN ('fallido','pendiente','recibido') RETURNING id", [usuarioId, actual.id]);
    if (!cambio.rowCount) throw new HTTPException(409, {message:'El análisis ya comenzó. Esperá a que termine antes de reintentar.'});
    opciones.alEncolar?.(usuarioId, actual.id);
    return c.json({ ingesta_id: actual.id });
  });
  rutas.get('/api/buscar', async (c) => {
    const consulta = textoLimitado(c.req.query('q') || '', 500);
    const { rows } = await obtenerBase().query(`SELECT ${columnasRecurso},ts_rank(${expresionBusqueda},plainto_tsquery('spanish',$2)) AS puntaje FROM biblioteca.recursos r WHERE r.usuario_id=$1 AND ${expresionBusqueda} @@ plainto_tsquery('spanish',$2) ORDER BY puntaje DESC LIMIT 50`, [c.get('usuario').id, consulta]);
    return c.json({ query: consulta, results: rows.map((fila) => ({ recurso: recursoDeFila(fila), score: fila.puntaje, motivo_coincidencia: 'Coincidencia de texto en título, resumen o transcripción.' })) });
  });
  rutas.get('/api/categorias', async (c) => c.json({ categorias: (await obtenerBase().query('SELECT id,nombre,categoria_padre_id FROM biblioteca.categorias WHERE usuario_id=$1 ORDER BY nombre', [c.get('usuario').id])).rows }));
  rutas.get('/api/colecciones', async (c) => c.json({ colecciones: (await obtenerBase().query('SELECT id,nombre,descripcion FROM biblioteca.colecciones WHERE usuario_id=$1 ORDER BY nombre', [c.get('usuario').id])).rows }));
  rutas.post('/api/colecciones', async (c) => {
    const entrada = objeto(await c.req.json());
    const { rows } = await obtenerBase().query('INSERT INTO biblioteca.colecciones(id,usuario_id,nombre,descripcion) VALUES($1,$2,$3,$4) RETURNING id,nombre,descripcion', [randomUUID(), c.get('usuario').id, textoLimitado(entrada.nombre, 120, true), entrada.descripcion == null ? null : textoLimitado(entrada.descripcion, 1000)]);
    return c.json({ coleccion: rows[0] }, 201);
  });
  rutas.patch('/api/colecciones/:id', async (c) => {
    const entrada = objeto(await c.req.json());
    const nombre = entrada.nombre === undefined ? null : textoLimitado(entrada.nombre, 120, true);
    const descripcion = entrada.descripcion === undefined ? undefined : textoLimitado(entrada.descripcion, 1000);
    const { rows } = await obtenerBase().query('UPDATE biblioteca.colecciones SET nombre=coalesce($3,nombre),descripcion=CASE WHEN $4 THEN $5 ELSE descripcion END WHERE usuario_id=$1 AND id=$2 RETURNING id,nombre,descripcion', [c.get('usuario').id, validarId(c.req.param('id')), nombre, descripcion !== undefined, descripcion ?? null]);
    if (!rows[0]) throw new HTTPException(404, { message: 'Colección no encontrada.' });
    return c.json({ coleccion: rows[0] });
  });
  instalarConversaciones(rutas, opciones);
  return rutas;
}

/** Lista permitida: el cliente no puede marcar un reel como analizado ni cambiar dueño/URL. */
export function validarCambioRecurso(entrada: Record<string, unknown>): Record<string, unknown> {
  objeto(entrada);
  const cambios: Record<string, unknown> = {};
  for (const campo of ['titulo', 'tema', 'subtema']) if (entrada[campo] !== undefined) cambios[campo] = textoLimitado(entrada[campo], campo === 'titulo' ? 200 : 120, campo === 'titulo');
  for (const campo of ['es_favorito', 'archivado']) if (entrada[campo] !== undefined) {
    if (typeof entrada[campo] !== 'boolean') throw new HTTPException(400, { message: 'El valor debe ser verdadero o falso.' });
    cambios[campo] = entrada[campo];
  }
  if (entrada.etiquetas !== undefined) {
    if (!Array.isArray(entrada.etiquetas) || entrada.etiquetas.length > 30) throw new HTTPException(400, { message: 'Se admiten hasta 30 etiquetas.' });
    cambios.etiquetas = [...new Set(entrada.etiquetas.map((valor) => textoLimitado(valor, 80, true)))];
  }
  return cambios;
}

function mensajeDeFila(fila: Record<string, any>): MensajeAsistente { return { ...fila.datos, id: fila.id, conversacion_id: fila.conversacion_id, rol: fila.rol, created_at: fecha(fila.created_at) }; }
function instalarConversaciones(rutas: Hono<{ Variables: VariablesDominio }>, opciones: OpcionesDominio): void {
  rutas.get('/api/conversaciones', async (c) => c.json({ conversaciones: (await obtenerBase().query('SELECT id,titulo,recurso_contexto_id,created_at,updated_at FROM biblioteca.conversaciones WHERE usuario_id=$1 ORDER BY updated_at DESC LIMIT 100', [c.get('usuario').id])).rows }));
  rutas.post('/api/conversaciones', async (c) => {
    const usuarioId = c.get('usuario').id;
    const entrada = objeto(await c.req.json());
    const contexto = entrada.recurso_contexto_id == null ? null : (await recursoPrivado(usuarioId, validarId(entrada.recurso_contexto_id))).id;
    const { rows } = await obtenerBase().query("INSERT INTO biblioteca.conversaciones(id,usuario_id,titulo,recurso_contexto_id) VALUES($1,$2,'Nueva conversación',$3) RETURNING id,titulo,recurso_contexto_id,created_at,updated_at", [randomUUID(), usuarioId, contexto]);
    return c.json({ conversacion: rows[0] }, 201);
  });
  rutas.get('/api/conversaciones/:id/mensajes', async (c) => {
    const usuarioId = c.get('usuario').id;
    const id = validarId(c.req.param('id'));
    await comprobarConversacion(usuarioId, id);
    const { rows } = await obtenerBase().query('SELECT id,conversacion_id,rol,datos,created_at FROM biblioteca.mensajes WHERE usuario_id=$1 AND conversacion_id=$2 ORDER BY created_at,id LIMIT 200', [usuarioId, id]);
    return c.json({ mensajes: rows.map(mensajeDeFila) });
  });
  rutas.post('/api/conversaciones/:id/mensajes', async (c) => {
    const usuarioId = c.get('usuario').id;
    const conversacionId = validarId(c.req.param('id'));
    await comprobarConversacion(usuarioId, conversacionId);
    const entrada = objeto(await c.req.json());
    const texto = textoLimitado(entrada.texto, 4000, true);
    const idempotencia = textoLimitado(entrada.idempotency_key, 128, true);
    const contexto = entrada.recurso_contexto_id == null ? null : await recursoPrivado(usuarioId, validarId(entrada.recurso_contexto_id));
    const respuestaAnterior = await obtenerBase().query("SELECT id,datos FROM biblioteca.mensajes WHERE usuario_id=$1 AND conversacion_id=$2 AND idempotencia=$3 AND rol='assistant'", [usuarioId, conversacionId, idempotencia]);
    if (respuestaAnterior.rows[0]) return c.json({ mensaje_id: respuestaAnterior.rows[0].id, ...respuestaAnterior.rows[0].datos });
    if (!opciones.responderAsistente) throw new HTTPException(503, { message: 'El proveedor de IA todavía no está configurado.' });
    if (opciones.verificarLimiteAsistente) await opciones.verificarLimiteAsistente(usuarioId);
    // Reserva persistente: una misma clave no vuelve a consumir una llamada aunque haya un reintento concurrente.
    await transaccion(async (cliente) => {
      await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`chat:${usuarioId}`]);
      const creado = await cliente.query("INSERT INTO biblioteca.mensajes(id,usuario_id,conversacion_id,idempotencia,rol,datos) VALUES($1,$2,$3,$4,'user',$5) ON CONFLICT DO NOTHING RETURNING id", [randomUUID(), usuarioId, conversacionId, idempotencia, { texto, recurso_contexto_id: contexto?.id || null, referencias: [], acciones_propuestas: [] }]);
      if (!creado.rows[0]) throw new HTTPException(409, { message: 'Esta consulta ya se envió. Consultá el historial antes de reintentar.' });
    });
    // Las coincidencias van primero; una consulta general también necesita
    // conocer recursos analizados recientes para poder recomendarlos.
    const candidatos = await obtenerBase().query(`SELECT ${columnasRecurso} FROM biblioteca.recursos r
      WHERE r.usuario_id=$1 AND r.datos->>'estado_analisis'='guardado'
      ORDER BY (${expresionBusqueda} @@ plainto_tsquery('spanish',$2)) DESC,
        ts_rank(${expresionBusqueda},plainto_tsquery('spanish',$2)) DESC,r.updated_at DESC LIMIT 12`, [usuarioId, texto]);
    const recursos = candidatos.rows.map(recursoDeFila);
    if (contexto && !recursos.some((recurso) => recurso.id === contexto.id)) recursos.unshift(contexto);
    const historial = await obtenerBase().query('SELECT rol,datos FROM biblioteca.mensajes WHERE usuario_id=$1 AND conversacion_id=$2 ORDER BY created_at DESC LIMIT 20', [usuarioId, conversacionId]);
    const respuesta = await opciones.responderAsistente({ texto, recursos, perfil: await perfilParaAsistente(usuarioId), historial: historial.rows.reverse().map((fila) => ({ rol: fila.rol, texto: fila.datos.texto })) }, usuarioId);
    const permitidos = new Map(recursos.map((recurso) => [recurso.id, recurso]));
    const referencias = respuesta.referencias.filter((referencia) => permitidos.has(referencia.recurso_id)).map((referencia) => {
      const recurso = permitidos.get(referencia.recurso_id)!;
      return { ...referencia, titulo: recurso.titulo, url_original: recurso.url_original, estado_analisis: recurso.estado_analisis, marca_tiempo_segundos: null };
    });
    const datos = { texto: respuesta.texto, recurso_contexto_id: contexto?.id || null, referencias, acciones_propuestas: [] };
    const id = randomUUID();
    await transaccion(async (cliente) => {
      await cliente.query("INSERT INTO biblioteca.mensajes(id,usuario_id,conversacion_id,idempotencia,rol,datos) VALUES($1,$2,$3,$4,'assistant',$5)", [id, usuarioId, conversacionId, idempotencia, datos]);
      await cliente.query("UPDATE biblioteca.conversaciones SET titulo=CASE WHEN titulo='Nueva conversación' THEN $3 ELSE titulo END,recurso_contexto_id=$4,updated_at=now() WHERE usuario_id=$1 AND id=$2", [usuarioId, conversacionId, texto.slice(0, 80), contexto?.id || null]);
    });
    return c.json({ mensaje_id: id, ...datos });
  });
  rutas.get('/api/asistente/preferencias', async (c) => c.json({ preferencias: (await obtenerBase().query('SELECT id,clave,valor,updated_at FROM biblioteca.preferencias WHERE usuario_id=$1 ORDER BY clave', [c.get('usuario').id])).rows }));
  rutas.patch('/api/asistente/preferencias/:id', async (c) => {
    const { valor } = objeto(await c.req.json());
    const { rows } = await obtenerBase().query('UPDATE biblioteca.preferencias SET valor=$3,updated_at=now() WHERE usuario_id=$1 AND id=$2 RETURNING id,clave,valor,updated_at', [c.get('usuario').id, validarId(c.req.param('id')), textoLimitado(valor, 1000, true)]);
    if (!rows[0]) throw new HTTPException(404, { message: 'Preferencia no encontrada.' });
    return c.json(rows[0]);
  });
  rutas.delete('/api/asistente/preferencias/:id', async (c) => {
    const resultado = await obtenerBase().query('DELETE FROM biblioteca.preferencias WHERE usuario_id=$1 AND id=$2 RETURNING id', [c.get('usuario').id, validarId(c.req.param('id'))]);
    if (!resultado.rowCount) throw new HTTPException(404, { message: 'Preferencia no encontrada.' });
    return c.body(null, 204);
  });
  for (const operacion of ['aplicar', 'deshacer']) rutas.post(`/api/conversaciones/:id/acciones/:accionId/${operacion}`, async (c) => {
    await comprobarConversacion(c.get('usuario').id, validarId(c.req.param('id')));
    // Ninguna acción inventada/sin registro puede escribir en la biblioteca.
    throw new HTTPException(404, { message: 'Acción no encontrada. El asistente actual sólo recomienda; no propone cambios automáticos.' });
  });
}
async function comprobarConversacion(usuarioId: string, id: string): Promise<void> {
  const resultado = await obtenerBase().query('SELECT id FROM biblioteca.conversaciones WHERE usuario_id=$1 AND id=$2', [usuarioId, id]);
  if (!resultado.rowCount) throw new HTTPException(404, { message: 'Conversación no encontrada.' });
}
