import { randomUUID } from 'node:crypto';
import { obtenerBase, transaccion } from './base';
import { validarClaveVideo } from './servicios';
import type { ClasificacionIA } from '../src/shared/types';

export const INTENTOS_MAXIMOS_PROCESAMIENTO = 3;
const SEGUNDOS_ARRENDAMIENTO = 15 * 60;

export interface TrabajoProcesamiento {
  id: string;
  usuarioId: string;
  url: string;
  claveVideo: string | null;
  arrendamientoId: string;
  intentos: number;
}

export interface FalloProcesamiento {
  codigo: string;
  mensaje: string;
  proximoIntento: Date | null;
}

/** La implementación persistente debe aplicar fencing a TODAS las escrituras. */
export interface AlmacenProcesamiento {
  reclamar(): Promise<TrabajoProcesamiento | null>;
  vigente(trabajo: TrabajoProcesamiento): Promise<boolean>;
  conservarVideo(trabajo: TrabajoProcesamiento, clave: string): Promise<boolean>;
  conservarMetadatos(trabajo: TrabajoProcesamiento, datos: MetadatosOriginales): Promise<boolean>;
  registrarFallo(trabajo: TrabajoProcesamiento, fallo: FalloProcesamiento): Promise<boolean>;
}

export interface VideoAdquirido {
  bytes: Uint8Array;
  tipo: 'video/mp4';
  tamano: number;
}

export interface MetadatosOriginales { titulo_original?: string; descripcion_original?: string }

export interface DependenciasProcesamiento {
  almacen: AlmacenProcesamiento;
  adquirirVideo(url: string, opciones: { signal: AbortSignal; alObtenerMetadatos?: (datos: MetadatosOriginales) => Promise<void> }): Promise<VideoAdquirido>;
  almacenarVideo(usuarioId: string, video: VideoAdquirido, opciones: { signal: AbortSignal }): Promise<{ clave: string }>;
  prepararVideo(usuarioId: string, clave: string): Promise<unknown>;
  analizarVideo(usuarioId: string, clave: string): Promise<ClasificacionIA>;
  guardarAnalisis(usuarioId: string, id: string, analisis: ClasificacionIA, clave: string, arrendamientoId: string): Promise<unknown>;
  conCupoIA<T>(usuarioId: string, operacion: () => Promise<T>): Promise<T>;
  ahora?: () => number;
}

export interface ResultadoProcesamiento {
  reclamadas: number;
  guardadas: number;
  reprogramadas: number;
  fallidas: number;
  arrendamientosPerdidos: number;
}

/**
 * No abre puertos ni conserva una cola en memoria. Cada tick autenticado reclama
 * de PostgreSQL, por lo que cerrar la PWA o reiniciar Functions no pierde trabajo.
 * Requiere migración 003 y una invocación periódica independiente del navegador.
 */
export function crearAlmacenProcesamientoPg(filtro: { usuarioId?: string; ingestaId?: string } = {}): AlmacenProcesamiento {
  const dirigido = filtro.usuarioId !== undefined || filtro.ingestaId !== undefined;
  if (dirigido && (typeof filtro.usuarioId !== 'string' || !filtro.usuarioId || filtro.usuarioId.length > 256 ||
      typeof filtro.ingestaId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filtro.ingestaId))) {
    throw new Error('El despertar dirigido necesita usuario e ingesta válidos juntos.');
  }
  return {
    reclamar: () => transaccion(async (cliente) => {
      const seleccion = await cliente.query(`SELECT i.id,i.usuario_id,i.datos,i.clave_video,i.intentos_procesamiento
        FROM biblioteca.ingestas i
        WHERE (($1::text IS NULL AND $2::uuid IS NULL) OR (i.usuario_id=$1 AND i.id=$2::uuid)) AND (
          (i.estado IN ('pendiente','recibido') AND i.proximo_intento_en<=now()) OR
          (i.estado IN ('analizando','descargando','clasificando')
            AND coalesce(i.arrendamiento_vence_en,i.updated_at+interval '15 minutes')<=now())
        ) AND NOT EXISTS (SELECT 1 FROM biblioteca.eliminaciones_cuenta e WHERE e.usuario_id=i.usuario_id)
        AND NOT EXISTS (
          SELECT 1 FROM biblioteca.ingestas activa
          WHERE activa.usuario_id=i.usuario_id AND activa.id<>i.id
            AND activa.estado IN ('analizando','descargando','clasificando')
            AND coalesce(activa.arrendamiento_vence_en,activa.updated_at+interval '15 minutes')>now()
        )
        ORDER BY i.proximo_intento_en,i.created_at
        LIMIT 1 FOR UPDATE OF i SKIP LOCKED`, [filtro.usuarioId ?? null, filtro.ingestaId ?? null]);
      const fila = seleccion.rows[0];
      if (!fila) return null;
      // El mismo candado que usa el flujo manual, sin esperar con la fila tomada:
      // así no hay inversión de locks ni dos trabajos del mismo usuario.
      const bloqueo = await cliente.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS obtenido', [`biblioteca:${fila.usuario_id}`]);
      if (!bloqueo.rows[0]?.obtenido) return null;
      const activa = await cliente.query(`SELECT 1 FROM biblioteca.ingestas WHERE usuario_id=$1 AND id<>$2
        AND estado IN ('analizando','descargando','clasificando')
        AND coalesce(arrendamiento_vence_en,updated_at+interval '15 minutes')>now() LIMIT 1`, [fila.usuario_id, fila.id]);
      if (activa.rows.length) return null;
      const arrendamientoId = randomUUID();
      const intentos = Number(fila.intentos_procesamiento) + 1;
      await cliente.query(`UPDATE biblioteca.ingestas SET estado='analizando',progreso=10,error_publico=null,
        arrendamiento_id=$3,arrendamiento_vence_en=now()+make_interval(secs=>$4::int),
        intentos_procesamiento=$5,updated_at=now() WHERE usuario_id=$1 AND id=$2`,
      [fila.usuario_id, fila.id, arrendamientoId, SEGUNDOS_ARRENDAMIENTO, intentos]);
      await cliente.query(`UPDATE biblioteca.recursos SET datos=datos || '{"estado_analisis":"procesando","error_publico":null}'::jsonb,
        updated_at=now() WHERE usuario_id=$1 AND id=(SELECT recurso_id FROM biblioteca.ingestas WHERE usuario_id=$1 AND id=$2)`, [fila.usuario_id, fila.id]);
      return {
        id: fila.id, usuarioId: fila.usuario_id,
        url: typeof fila.datos?.url_original === 'string' ? fila.datos.url_original : '',
        claveVideo: fila.clave_video || null, arrendamientoId, intentos,
      };
    }),
    async vigente(trabajo) {
      const resultado = await obtenerBase().query(`SELECT 1 FROM biblioteca.ingestas
        WHERE usuario_id=$1 AND id=$2 AND estado='analizando' AND arrendamiento_id=$3
          AND arrendamiento_vence_en>now()`, [trabajo.usuarioId, trabajo.id, trabajo.arrendamientoId]);
      return resultado.rows.length > 0;
    },
    async conservarVideo(trabajo, clave) {
      validarClaveVideo(trabajo.usuarioId, clave);
      const resultado = await obtenerBase().query(`UPDATE biblioteca.ingestas SET clave_video=$4,progreso=45,updated_at=now()
        WHERE usuario_id=$1 AND id=$2 AND estado='analizando' AND arrendamiento_id=$3
          AND arrendamiento_vence_en>now() RETURNING id`, [trabajo.usuarioId, trabajo.id, trabajo.arrendamientoId, clave]);
      return resultado.rows.length > 0;
    },
    conservarMetadatos: (trabajo, datos) => transaccion(async (cliente) => {
      const vigente = await cliente.query(`SELECT recurso_id FROM biblioteca.ingestas
        WHERE usuario_id=$1 AND id=$2 AND estado='analizando' AND arrendamiento_id=$3
        AND arrendamiento_vence_en>now() FOR UPDATE`, [trabajo.usuarioId, trabajo.id, trabajo.arrendamientoId]);
      if (!vigente.rows[0]) return false;
      const metadatos = Object.fromEntries(Object.entries(datos).filter(([campo, valor]) =>
        ['titulo_original','descripcion_original'].includes(campo) && typeof valor === 'string' && valor.trim())
        .map(([campo, valor]) => [campo, valor!.slice(0, campo === 'titulo_original' ? 300 : 10000)]));
      await cliente.query(`UPDATE biblioteca.recursos SET datos=datos || $3::jsonb ||
        CASE WHEN datos->>'titulo'='Reel pendiente de análisis'
          AND coalesce($3::jsonb->>'titulo_original',$3::jsonb->>'descripcion_original','')<>''
          THEN jsonb_build_object('titulo',left(coalesce($3::jsonb->>'titulo_original',split_part($3::jsonb->>'descripcion_original',E'\n',1)),140))
          ELSE '{}'::jsonb END,updated_at=now()
        WHERE usuario_id=$1 AND id=$2 AND datos->>'estado_analisis'<>'guardado'`,
      [trabajo.usuarioId, vigente.rows[0].recurso_id, metadatos]);
      return true;
    }),
    registrarFallo: (trabajo, fallo) => transaccion(async (cliente) => {
      const reintentar = fallo.proximoIntento !== null;
      const resultado = await cliente.query(`UPDATE biblioteca.ingestas SET estado=$4,error_publico=$5,
        ultimo_codigo_error=$6,proximo_intento_en=coalesce($7::timestamptz,proximo_intento_en),
        arrendamiento_vence_en=null,arrendamiento_id=null,updated_at=now()
        WHERE usuario_id=$1 AND id=$2 AND estado='analizando' AND arrendamiento_id=$3
          AND arrendamiento_vence_en>now() RETURNING recurso_id`,
      [trabajo.usuarioId, trabajo.id, trabajo.arrendamientoId, reintentar ? 'pendiente' : 'fallido', fallo.mensaje, fallo.codigo, fallo.proximoIntento]);
      if (!resultado.rows[0]) return false;
      await cliente.query('UPDATE biblioteca.recursos SET datos=datos || $3::jsonb,updated_at=now() WHERE usuario_id=$1 AND id=$2',
        [trabajo.usuarioId, resultado.rows[0].recurso_id, { estado_analisis: reintentar ? 'recibido' : 'fallido', error_publico: fallo.mensaje }]);
      return true;
    }),
  };
}

/** Nunca publica error.message: puede contener URLs firmadas o datos del proveedor. */
export function clasificarFalloProcesamiento(error: unknown, intentos: number, ahora: number): FalloProcesamiento {
  const detalles = error && typeof error === 'object' ? error as { codigo?: unknown; estado?: unknown; reintentarEnSegundos?: unknown } : {};
  const codigo = typeof detalles.codigo === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(detalles.codigo)
    ? detalles.codigo : 'PROCESAMIENTO_NO_COMPLETADO';
  const estado = typeof detalles.estado === 'number' ? detalles.estado : 503;
  const configuracion = /CONFIGURA|CREDENCIAL|CUOTA_NO_VERIFICADA|CUOTA_VENCIDA|CUOTA_AGOTADA|ENDPOINT_INVALIDO|MODELO_NO_DISPONIBLE|SIN_ACCESO/.test(codigo);
  const temporal = !configuracion && (estado === 408 || estado === 429 || estado >= 500);
  const reintentar = temporal && intentos < INTENTOS_MAXIMOS_PROCESAMIENTO;
  const indicado = typeof detalles.reintentarEnSegundos === 'number' && Number.isFinite(detalles.reintentarEnSegundos)
    ? Math.max(0, detalles.reintentarEnSegundos) : 0;
  const segundos = Math.min(86400, Math.max(60 * 2 ** Math.max(0, intentos - 1), indicado));
  return {
    codigo,
    mensaje: codigo === 'VIDEO_TAMANO_OMNI'
      ? 'Este video supera el tamaño admitido por el análisis automático. Conservamos tu enlace; probá un video de hasta 7 MB.'
      : codigo === 'IA_CUPO_DIARIO' && reintentar
        ? `El cupo gratuito compartido está agotado. Conservamos tu video y lo reintentaremos en aproximadamente ${Math.ceil(segundos / 60)} minutos.`
      : codigo === 'INSTAGRAM_REQUIERE_ACCESO'
        ? 'Instagram no permitió obtener este video públicamente. Conservamos tu enlace para que puedas reintentarlo.'
        : configuracion
      ? 'El análisis necesita revisar la configuración o la cuota gratuita del proveedor.'
      : reintentar
        ? 'El análisis quedó pendiente y se volverá a intentar automáticamente.'
        : 'No se pudo completar el análisis. Podés volver a intentarlo desde el reel.',
    proximoIntento: reintentar ? new Date(ahora + segundos * 1000) : null,
  };
}

export async function ejecutarLoteIngestas(
  dependencias: DependenciasProcesamiento,
  opciones: { limite?: number; duracionMaximaMs?: number; signal?: AbortSignal } = {},
): Promise<ResultadoProcesamiento> {
  const limite = opciones.limite ?? 1;
  const duracionMaximaMs = opciones.duracionMaximaMs ?? 240_000;
  if (!Number.isInteger(limite) || limite < 1 || limite > 3 || !Number.isFinite(duracionMaximaMs) ||
      duracionMaximaMs < 1000 || duracionMaximaMs > 600_000) {
    throw new Error('El lote admite de uno a tres trabajos y una ventana de 1 a 600 segundos.');
  }
  const ahora = dependencias.ahora ?? Date.now;
  const inicio = ahora();
  const resultado: ResultadoProcesamiento = { reclamadas: 0, guardadas: 0, reprogramadas: 0, fallidas: 0, arrendamientosPerdidos: 0 };
  for (let posicion = 0; posicion < limite && ahora() - inicio < duracionMaximaMs; posicion++) {
    if (opciones.signal?.aborted) break;
    const trabajo = await dependencias.almacen.reclamar();
    if (!trabajo) break;
    resultado.reclamadas++;
    try {
      if (trabajo.intentos > INTENTOS_MAXIMOS_PROCESAMIENTO) {
        const registrado = await dependencias.almacen.registrarFallo(trabajo, {
          codigo: 'PROCESAMIENTO_INTENTOS_AGOTADOS',
          mensaje: 'El análisis alcanzó el límite de reintentos. Podés volver a intentarlo desde el reel.',
          proximoIntento: null,
        });
        if (registrado) resultado.fallidas++; else resultado.arrendamientosPerdidos++;
        continue;
      }
      const signal = opciones.signal
        ? AbortSignal.any([opciones.signal, AbortSignal.timeout(180_000)])
        : AbortSignal.timeout(180_000);
      let clave = trabajo.claveVideo;
      if (clave) validarClaveVideo(trabajo.usuarioId, clave);
      else {
        const video = await dependencias.adquirirVideo(trabajo.url, { signal,
          alObtenerMetadatos: async (datos) => {
            if (!await dependencias.almacen.conservarMetadatos(trabajo, datos)) throw new Error('Arrendamiento perdido al conservar metadatos.');
          },
        });
        if (!await dependencias.almacen.vigente(trabajo)) { resultado.arrendamientosPerdidos++; continue; }
        const guardado = await dependencias.almacenarVideo(trabajo.usuarioId, video, { signal });
        clave = validarClaveVideo(trabajo.usuarioId, guardado.clave);
        if (!await dependencias.almacen.conservarVideo(trabajo, clave)) { resultado.arrendamientosPerdidos++; continue; }
      }
      if (!await dependencias.almacen.vigente(trabajo)) { resultado.arrendamientosPerdidos++; continue; }
      // No reservar inferencia para un archivo que el modelo no puede recibir.
      await dependencias.prepararVideo(trabajo.usuarioId, clave!);
      if (!await dependencias.almacen.vigente(trabajo)) { resultado.arrendamientosPerdidos++; continue; }
      // El cupo global sólo se toma durante inferencia, nunca durante descarga.
      const analisis = await dependencias.conCupoIA(trabajo.usuarioId, () => dependencias.analizarVideo(trabajo.usuarioId, clave!));
      if (!await dependencias.almacen.vigente(trabajo)) { resultado.arrendamientosPerdidos++; continue; }
      await dependencias.guardarAnalisis(trabajo.usuarioId, trabajo.id, analisis, clave, trabajo.arrendamientoId);
      resultado.guardadas++;
    } catch (error) {
      const fallo = clasificarFalloProcesamiento(error, trabajo.intentos, ahora());
      const registrado = await dependencias.almacen.registrarFallo(trabajo, fallo);
      if (!registrado) resultado.arrendamientosPerdidos++;
      else if (fallo.proximoIntento) resultado.reprogramadas++;
      else resultado.fallidas++;
    }
  }
  return resultado;
}
