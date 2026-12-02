import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { db, mapIngestaRow, mapRecursoRow, recordAnalyticsEvent } from './db';
import { extractReelMetadata } from './extractor';
import { classifyReelWithAI } from './ai';
import {
  DEFAULT_CANONICAL_CATEGORIES,
  findDuplicateRecurso,
  type CanonicalCategory,
} from '../src/shared/taxonomy';
import type { Ingesta, IngestaEstado, Recurso } from '../src/shared/types';

export const ingestaEvents = new EventEmitter();
ingestaEvents.setMaxListeners(100);

const activeJobs = new Set<string>();

function updateIngestaState(
  ingestaId: string,
  estado: IngestaEstado,
  progreso: number,
  recursoId: string | null = null,
  errorPublico: string | null = null
): Ingesta | null {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE ingestas
     SET estado = ?, progreso = ?, recurso_id = COALESCE(?, recurso_id), error_publico = ?, updated_at = ?
     WHERE id = ?`
  ).run(estado, progreso, recursoId, errorPublico, now, ingestaId);

  const ingRow = db
    .prepare('SELECT * FROM ingestas WHERE id = ?')
    .get(ingestaId) as Record<string, unknown> | undefined;
  if (!ingRow) return null;

  let recurso: Recurso | null = null;
  if (ingRow.recurso_id) {
    const recRow = db
      .prepare('SELECT * FROM recursos WHERE id = ?')
      .get(String(ingRow.recurso_id)) as Record<string, unknown> | undefined;
    if (recRow) recurso = mapRecursoRow(recRow);
  }

  const mapped = mapIngestaRow(ingRow, recurso);
  ingestaEvents.emit(`ingesta:${ingestaId}`, mapped);
  return mapped;
}

function getWorkspaceCategories(workspaceId: string): CanonicalCategory[] {
  const rows = db
    .prepare('SELECT nombre_canonico, subtemas_json, aliases_json FROM categorias WHERE workspace_id = ?')
    .all(workspaceId) as Array<Record<string, unknown>>;

  if (rows.length === 0) return DEFAULT_CANONICAL_CATEGORIES;

  return rows.map((r) => ({
    nombre_canonico: String(r.nombre_canonico),
    subtemas: JSON.parse(String(r.subtemas_json || '[]')),
    aliases: JSON.parse(String(r.aliases_json || '[]')),
  }));
}

function upsertWorkspaceCategory(workspaceId: string, tema: string, subtema: string): void {
  const existing = db
    .prepare('SELECT id, subtemas_json FROM categorias WHERE workspace_id = ? AND nombre_canonico = ?')
    .get(workspaceId, tema) as { id: string; subtemas_json: string } | undefined;

  if (!existing) {
    db.prepare(
      `INSERT INTO categorias (id, workspace_id, nombre_canonico, subtemas_json, aliases_json, created_at)
       VALUES (?, ?, ?, ?, '[]', ?)`
    ).run(crypto.randomUUID(), workspaceId, tema, JSON.stringify([subtema]), new Date().toISOString());
    return;
  }

  const subtemas: string[] = JSON.parse(existing.subtemas_json || '[]');
  if (subtema && !subtemas.includes(subtema)) {
    subtemas.push(subtema);
    db.prepare('UPDATE categorias SET subtemas_json = ? WHERE id = ?').run(
      JSON.stringify(subtemas),
      existing.id
    );
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function enqueueIngestaJob(ingestaId: string): void {
  if (activeJobs.has(ingestaId)) return;
  activeJobs.add(ingestaId);

  setImmediate(async () => {
    try {
      const ingRow = db
        .prepare('SELECT * FROM ingestas WHERE id = ?')
        .get(ingestaId) as Record<string, unknown> | undefined;
      if (!ingRow) return;

      const userId = String(ingRow.user_id);
      const workspaceId = String(ingRow.workspace_id);
      const urlOriginal = String(ingRow.url_original);
      const urlNormalizada = String(ingRow.url_normalizada);
      const plataforma = String(ingRow.plataforma) as Recurso['plataforma'];
      const externalId = ingRow.external_id ? String(ingRow.external_id) : null;
      const contextoCompartido = ingRow.contexto_compartido
        ? String(ingRow.contexto_compartido)
        : null;

      // Step 1: Check duplicates before downloading/analyzing
      const existingRows = db
        .prepare('SELECT * FROM recursos WHERE workspace_id = ? AND user_id = ?')
        .all(workspaceId, userId) as Array<Record<string, unknown>>;
      const existingRecursos = existingRows.map(mapRecursoRow);

      const dup = findDuplicateRecurso(existingRecursos, {
        url_normalizada: urlNormalizada,
        plataforma,
        external_id: externalId,
      });

      if (dup && dup.recurso.estado_analisis === 'guardado') {
        const now = new Date().toISOString();
        db.prepare(
          'UPDATE recursos SET ultimo_acceso_at = ?, updated_at = ? WHERE id = ?'
        ).run(now, now, dup.recurso.id);
        updateIngestaState(ingestaId, 'duplicado', 100, dup.recurso.id, null);
        recordAnalyticsEvent('ingesta_duplicado', workspaceId, { motivo: dup.motivo });
        return;
      }

      // Ensure placeholder or existing failed resource exists so user never loses original link
      let targetRecursoId = dup?.recurso.id ?? (ingRow.recurso_id ? String(ingRow.recurso_id) : null);
      const nowInit = new Date().toISOString();
      if (!targetRecursoId) {
        targetRecursoId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO recursos (
            id, user_id, workspace_id, url_original, url_normalizada, plataforma, external_id,
            creador, titulo, resumen_breve, resumen_completo, idea_principal,
            puntos_importantes_json, tema, subtema, etiquetas_json,
            herramientas_mencionadas_json, personas_mencionadas_json, aplicaciones_practicas_json,
            idioma, transcripcion, nivel_relevancia, es_favorito, archivado,
            estado_analisis, error_publico, es_demo, ultimo_acceso_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, '[]', '[]', '[]', '[]', 'es', '', 5, 0, 0, 'procesando', NULL, 0, ?, ?, ?)`
        ).run(
          targetRecursoId,
          userId,
          workspaceId,
          urlOriginal,
          urlNormalizada,
          plataforma,
          externalId,
          null,
          'Procesando reel compartido...',
          'Obteniendo contenido y generando ficha de conocimiento.',
          '',
          '',
          'General',
          'En proceso',
          nowInit,
          nowInit,
          nowInit
        );
      } else {
        db.prepare(
          `UPDATE recursos SET estado_analisis = 'procesando', error_publico = NULL, updated_at = ? WHERE id = ?`
        ).run(nowInit, targetRecursoId);
      }

      // Step 2: Acquiring metadata
      updateIngestaState(ingestaId, 'descargando', 35, targetRecursoId, null);
      await sleep(350);

      const metadata = await extractReelMetadata({
        urlNormalizada,
        plataforma,
        creadorInferido: null,
        contextoCompartido,
      });

      if (!metadata.ok) {
        const failNow = new Date().toISOString();
        const errMsg =
          metadata.errorReason ||
          'No pudimos analizar el contenido de este enlace. Conservamos tu enlace original para que puedas reintentar.';
        db.prepare(
          `UPDATE recursos
           SET titulo = ?, resumen_breve = ?, estado_analisis = 'fallido', error_publico = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          `Enlace guardado de ${plataforma}`,
          'No se pudo extraer la información automáticamente.',
          errMsg,
          failNow,
          targetRecursoId
        );
        updateIngestaState(ingestaId, 'fallido', 100, targetRecursoId, errMsg);
        recordAnalyticsEvent('ingesta_fallida', workspaceId, { plataforma });
        return;
      }

      // Step 3: Analyzing with Gemini AI
      updateIngestaState(ingestaId, 'analizando', 65, targetRecursoId, null);
      const categories = getWorkspaceCategories(workspaceId);
      const aiData = await classifyReelWithAI({
        plataforma,
        urlNormalizada,
        metadata,
        contextoCompartido,
        existingCategories: categories,
      });

      // Step 4: Organizing & deduplicating semantically
      updateIngestaState(ingestaId, 'clasificando', 85, targetRecursoId, null);
      await sleep(250);

      const contentHash = crypto
        .createHash('sha256')
        .update(`${aiData.titulo}|${aiData.idea_principal}`)
        .digest('hex')
        .slice(0, 24);

      const semanticDup = findDuplicateRecurso(
        existingRecursos.filter((r) => r.id !== targetRecursoId && r.estado_analisis === 'guardado'),
        {
          url_normalizada: urlNormalizada,
          plataforma,
          external_id: externalId,
          content_hash: contentHash,
          titulo: aiData.titulo,
          idea_principal: aiData.idea_principal,
        }
      );

      if (semanticDup) {
        // Remove temporary placeholder and link to canonical existing resource
        db.prepare('DELETE FROM recursos WHERE id = ?').run(targetRecursoId);
        const now = new Date().toISOString();
        db.prepare(
          'UPDATE recursos SET ultimo_acceso_at = ?, updated_at = ? WHERE id = ?'
        ).run(now, now, semanticDup.recurso.id);
        db.prepare('UPDATE ingestas SET recurso_id = ? WHERE id = ?').run(
          semanticDup.recurso.id,
          ingestaId
        );
        updateIngestaState(ingestaId, 'duplicado', 100, semanticDup.recurso.id, null);
        return;
      }

      upsertWorkspaceCategory(workspaceId, aiData.tema, aiData.subtema);

      const doneAt = new Date().toISOString();
      db.prepare(
        `UPDATE recursos SET
          content_hash = ?,
          creador = ?,
          thumbnail_url = ?,
          video_url = ?,
          titulo = ?,
          resumen_breve = ?,
          resumen_completo = ?,
          idea_principal = ?,
          puntos_importantes_json = ?,
          tema = ?,
          subtema = ?,
          etiquetas_json = ?,
          herramientas_mencionadas_json = ?,
          personas_mencionadas_json = ?,
          aplicaciones_practicas_json = ?,
          idioma = ?,
          transcripcion = ?,
          nivel_relevancia = ?,
          fecha_contenido = ?,
          estado_analisis = 'guardado',
          error_publico = NULL,
          ultimo_acceso_at = ?,
          updated_at = ?
        WHERE id = ?`
      ).run(
        contentHash,
        metadata.creador,
        metadata.thumbnailUrl,
        metadata.videoUrl,
        aiData.titulo,
        aiData.resumen_breve,
        aiData.resumen_completo,
        aiData.idea_principal,
        JSON.stringify(aiData.puntos_importantes),
        aiData.tema,
        aiData.subtema,
        JSON.stringify(aiData.etiquetas),
        JSON.stringify(aiData.herramientas_mencionadas),
        JSON.stringify(aiData.personas_mencionadas),
        JSON.stringify(aiData.aplicaciones_practicas),
        aiData.idioma,
        aiData.transcripcion,
        aiData.nivel_relevancia,
        metadata.fechaContenido,
        doneAt,
        doneAt,
        targetRecursoId
      );

      updateIngestaState(ingestaId, 'guardado', 100, targetRecursoId, null);
      recordAnalyticsEvent('ingesta_guardada', workspaceId, {
        plataforma,
        tema: aiData.tema,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Ocurrió un error inesperado al procesar el reel.';
      updateIngestaState(ingestaId, 'fallido', 100, null, msg);
    } finally {
      activeJobs.delete(ingestaId);
    }
  });
}

export function resumePendingIngestasOnBoot(): void {
  const pending = db
    .prepare(
      `SELECT id FROM ingestas WHERE estado IN ('recibido', 'descargando', 'analizando', 'clasificando')`
    )
    .all() as Array<{ id: string }>;

  for (const row of pending) {
    enqueueIngestaJob(row.id);
  }
}
