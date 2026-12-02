import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import {
  db,
  mapIngestaRow,
  mapRecursoRow,
  recordAnalyticsEvent,
  seedDemoResourcesForWorkspace,
} from './server/db';
import {
  clearSessionCookie,
  getOrCreateDemoSession,
  loginUser,
  registerUser,
  requireAuth,
  resolveAuthenticatedUser,
  revokeSession,
  setSessionCookie,
  type AuthenticatedRequest,
} from './server/auth';
import { buildIdempotencyKey, parseSharePayload } from './src/shared/shareParser';
import { canonicalizeTema, DEFAULT_CANONICAL_CATEGORIES } from './src/shared/taxonomy';
import { enqueueIngestaJob, ingestaEvents, resumePendingIngestasOnBoot } from './server/worker';
import { semanticSearchResources } from './server/ai';
import type { Ingesta, Recurso } from './src/shared/types';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

app.set('trust proxy', true);
app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '256kb' }));

// Security headers (never set X-Frame-Options so AI Studio preview iframe works)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (IS_PROD) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

function createOrReuseIngesta(params: {
  userId: string;
  workspaceId: string;
  urlOriginal: string;
  urlNormalizada: string;
  plataforma: Recurso['plataforma'];
  externalId: string | null;
  contextoCompartido: string | null;
  origen: string;
  idempotencyKeyInput?: string | null;
}): { ingesta: Ingesta; created: boolean } {
  const idempotencyKey = buildIdempotencyKey(
    params.workspaceId,
    params.urlNormalizada,
    params.idempotencyKeyInput
  );

  const existingRow = db
    .prepare('SELECT * FROM ingestas WHERE workspace_id = ? AND idempotency_key = ? LIMIT 1')
    .get(params.workspaceId, idempotencyKey) as Record<string, unknown> | undefined;

  if (existingRow) {
    let recurso: Recurso | null = null;
    if (existingRow.recurso_id) {
      const recRow = db
        .prepare('SELECT * FROM recursos WHERE id = ? AND workspace_id = ?')
        .get(String(existingRow.recurso_id), params.workspaceId) as Record<string, unknown> | undefined;
      if (recRow) recurso = mapRecursoRow(recRow);
    }
    const existingIng = mapIngestaRow(existingRow, recurso);
    if (!params.idempotencyKeyInput && (existingIng.estado === 'guardado' || existingIng.estado === 'duplicado') && recurso) {
      const now = new Date().toISOString();
      db.prepare('UPDATE recursos SET ultimo_acceso_at = ?, updated_at = ? WHERE id = ?').run(
        now,
        now,
        recurso.id
      );
      db.prepare("UPDATE ingestas SET estado = 'duplicado', updated_at = ? WHERE id = ?").run(
        now,
        existingIng.id
      );
      return {
        ingesta: { ...existingIng, estado: 'duplicado', recurso: { ...recurso, ultimo_acceso_at: now } },
        created: false,
      };
    }
    return { ingesta: existingIng, created: false };
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO ingestas (
      id, user_id, workspace_id, idempotency_key, url_original, url_normalizada,
      plataforma, external_id, contexto_compartido, origen, estado, progreso,
      recurso_id, error_publico, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recibido', 10, NULL, NULL, ?, ?)`
  ).run(
    id,
    params.userId,
    params.workspaceId,
    idempotencyKey,
    params.urlOriginal,
    params.urlNormalizada,
    params.plataforma,
    params.externalId,
    params.contextoCompartido,
    params.origen,
    now,
    now
  );

  const row = db
    .prepare('SELECT * FROM ingestas WHERE id = ?')
    .get(id) as Record<string, unknown>;

  enqueueIngestaJob(id);
  return { ingesta: mapIngestaRow(row, null), created: true };
}

// ---------- AUTH ROUTES ----------

app.post('/api/auth/register', (req, res) => {
  const { email, password, nombre } = req.body as {
    email?: string;
    password?: string;
    nombre?: string;
  };

  if (!email || !email.includes('@') || !password || password.length < 6) {
    res.status(400).json({
      error: 'Ingresá un correo electrónico válido y una contraseña de al menos 6 caracteres.',
    });
    return;
  }

  try {
    const { user, token } = registerUser(email, password, nombre || '');
    setSessionCookie(res, token);
    recordAnalyticsEvent('user_registered', user.workspace_id);
    res.status(201).json({ user, token });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
      return;
    }
    res.status(500).json({ error: 'No pudimos crear la cuenta en este momento.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Ingresá tu correo y contraseña.' });
    return;
  }

  const result = loginUser(email, password);
  if (!result) {
    res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    return;
  }

  setSessionCookie(res, result.token);
  res.json({ user: result.user, token: result.token });
});

app.post('/api/auth/demo', (_req, res) => {
  const { user, token } = getOrCreateDemoSession();
  setSessionCookie(res, token);
  res.json({ user, token });
});

app.post('/api/auth/logout', (req, res) => {
  revokeSession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = resolveAuthenticatedUser(req);
  if (!user) {
    res.json({ user: null });
    return;
  }
  res.json({ user });
});

app.post('/api/auth/onboarding', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  db.prepare('UPDATE users SET onboarding_completado = 1 WHERE id = ?').run(user.id);
  res.json({ ok: true, onboarding_completado: true });
});

app.post('/api/auth/demo-reset', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  if (!user.es_demo) {
    res.status(403).json({ error: 'Esta acción solo aplica a la biblioteca de demostración.' });
    return;
  }
  db.prepare('DELETE FROM ingestas WHERE workspace_id = ?').run(user.workspace_id);
  db.prepare('DELETE FROM recursos WHERE workspace_id = ?').run(user.workspace_id);
  seedDemoResourcesForWorkspace(user.id, user.workspace_id);
  res.json({ ok: true });
});

app.delete('/api/auth/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM ingestas WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM recursos WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM categorias WHERE workspace_id = ?').run(user.workspace_id);
  db.prepare('DELETE FROM workspaces WHERE owner_user_id = ?').run(user.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------- WEB SHARE TARGET RECEIVER ----------

app.post('/share-target', (req, res) => {
  const { title, text, url } = (req.body || {}) as {
    title?: string;
    text?: string;
    url?: string;
  };

  const parsed = parseSharePayload({ title, text, url });
  if (!parsed.ok) {
    const rawPreview = (url || text || title || '').slice(0, 300);
    res.redirect(
      303,
      `/recibir?error=${encodeURIComponent(parsed.message)}&raw=${encodeURIComponent(rawPreview)}`
    );
    return;
  }

  const user = resolveAuthenticatedUser(req);
  const contexto = [title, text].filter(Boolean).join(' ').trim() || null;

  if (!user) {
    res.redirect(
      303,
      `/recibir?pendingUrl=${encodeURIComponent(parsed.urlNormalizada)}&rawUrl=${encodeURIComponent(parsed.urlOriginal)}&contexto=${encodeURIComponent(contexto || '')}`
    );
    return;
  }

  const { ingesta } = createOrReuseIngesta({
    userId: user.id,
    workspaceId: user.workspace_id,
    urlOriginal: parsed.urlOriginal,
    urlNormalizada: parsed.urlNormalizada,
    plataforma: parsed.plataforma,
    externalId: parsed.externalId,
    contextoCompartido: contexto,
    origen: 'share_target',
  });

  res.redirect(303, `/recibir?ingestaId=${encodeURIComponent(ingesta.id)}`);
});

// ---------- INGESTAS API ----------

app.post('/api/ingestas', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const { url, title, text, origen, idempotency_key } = (req.body || {}) as {
    url?: string;
    title?: string;
    text?: string;
    origen?: string;
    idempotency_key?: string;
  };

  const parsed = parseSharePayload({ title, text, url });
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.message, code: parsed.code });
    return;
  }

  const contexto = [title, text].filter(Boolean).join(' ').trim() || null;
  const { ingesta, created } = createOrReuseIngesta({
    userId: user.id,
    workspaceId: user.workspace_id,
    urlOriginal: parsed.urlOriginal,
    urlNormalizada: parsed.urlNormalizada,
    plataforma: parsed.plataforma,
    externalId: parsed.externalId,
    contextoCompartido: contexto,
    origen: origen || 'share_target',
    idempotencyKeyInput: idempotency_key,
  });

  res.status(created ? 201 : 200).json(ingesta);
});

app.get('/api/ingestas/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const ingRow = db
    .prepare('SELECT * FROM ingestas WHERE id = ? AND workspace_id = ? AND user_id = ? LIMIT 1')
    .get(req.params.id, user.workspace_id, user.id) as Record<string, unknown> | undefined;

  if (!ingRow) {
    res.status(404).json({ error: 'Ingesta no encontrada.' });
    return;
  }

  let recurso: Recurso | null = null;
  if (ingRow.recurso_id) {
    const recRow = db
      .prepare('SELECT * FROM recursos WHERE id = ? AND workspace_id = ?')
      .get(String(ingRow.recurso_id), user.workspace_id) as Record<string, unknown> | undefined;
    if (recRow) recurso = mapRecursoRow(recRow);
  }

  res.json(mapIngestaRow(ingRow, recurso));
});

app.get('/api/ingestas/:id/events', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const ingestaId = String(req.params.id);

  const ingRow = db
    .prepare('SELECT * FROM ingestas WHERE id = ? AND workspace_id = ? AND user_id = ? LIMIT 1')
    .get(ingestaId, user.workspace_id, user.id) as Record<string, unknown> | undefined;

  if (!ingRow) {
    res.status(404).json({ error: 'Ingesta no encontrada.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendPayload = (payload: Ingesta) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  let initialRecurso: Recurso | null = null;
  if (ingRow.recurso_id) {
    const recRow = db
      .prepare('SELECT * FROM recursos WHERE id = ? AND workspace_id = ?')
      .get(String(ingRow.recurso_id), user.workspace_id) as Record<string, unknown> | undefined;
    if (recRow) initialRecurso = mapRecursoRow(recRow);
  }

  const initial = mapIngestaRow(ingRow, initialRecurso);
  sendPayload(initial);

  if (['guardado', 'fallido', 'duplicado'].includes(initial.estado)) {
    res.end();
    return;
  }

  const listener = (updated: Ingesta) => {
    sendPayload(updated);
    if (['guardado', 'fallido', 'duplicado'].includes(updated.estado)) {
      cleanup();
      res.end();
    }
  };

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  const cleanup = () => {
    clearInterval(heartbeat);
    ingestaEvents.off(`ingesta:${ingestaId}`, listener);
  };

  ingestaEvents.on(`ingesta:${ingestaId}`, listener);
  req.on('close', cleanup);
});

app.post('/api/ingestas/:id/reintentar', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const ingestaId = String(req.params.id);
  const { contexto } = (req.body || {}) as { contexto?: string };

  const ingRow = db
    .prepare('SELECT * FROM ingestas WHERE id = ? AND workspace_id = ? AND user_id = ? LIMIT 1')
    .get(ingestaId, user.workspace_id, user.id) as Record<string, unknown> | undefined;

  if (!ingRow) {
    res.status(404).json({ error: 'Ingesta no encontrada.' });
    return;
  }

  const now = new Date().toISOString();
  const nextContexto =
    typeof contexto === 'string' && contexto.trim()
      ? contexto.trim()
      : ingRow.contexto_compartido
        ? String(ingRow.contexto_compartido)
        : null;

  db.prepare(
    `UPDATE ingestas
     SET estado = 'recibido', progreso = 10, error_publico = NULL, contexto_compartido = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextContexto, now, ingestaId);

  if (ingRow.recurso_id) {
    db.prepare(
      `UPDATE recursos SET estado_analisis = 'procesando', error_publico = NULL, updated_at = ? WHERE id = ?`
    ).run(now, String(ingRow.recurso_id));
  }

  enqueueIngestaJob(ingestaId);
  const refreshed = db
    .prepare('SELECT * FROM ingestas WHERE id = ?')
    .get(ingestaId) as Record<string, unknown>;
  res.json(mapIngestaRow(refreshed, null));
});

// ---------- RECURSOS & BUSQUEDA API ----------

app.get('/api/recursos', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const filtro = String(req.query.filtro || 'todos');
  const temaFilter = typeof req.query.tema === 'string' ? req.query.tema.trim() : '';
  const includeArchived = req.query.archivados === '1';

  const rows = db
    .prepare(
      `SELECT * FROM recursos
       WHERE workspace_id = ? AND user_id = ?
       ORDER BY datetime(ultimo_acceso_at) DESC, datetime(created_at) DESC`
    )
    .all(user.workspace_id, user.id) as Array<Record<string, unknown>>;

  const allRecursos = rows.map(mapRecursoRow);
  const activeRecursos = includeArchived ? allRecursos : allRecursos.filter((r) => !r.archivado);

  const temaCounts = new Map<string, number>();
  for (const r of activeRecursos) {
    if (r.estado_analisis === 'guardado') {
      temaCounts.set(r.tema, (temaCounts.get(r.tema) || 0) + 1);
    }
  }

  let filtered = activeRecursos;
  if (filtro === 'favoritos') {
    filtered = activeRecursos.filter((r) => r.es_favorito);
  } else if (filtro === 'recientes') {
    const sevenDaysAgo = Date.now() - 7 * 86400 * 1000;
    filtered = activeRecursos.filter((r) => new Date(r.created_at).getTime() >= sevenDaysAgo);
  } else if (filtro === 'temas' && temaFilter) {
    filtered = activeRecursos.filter((r) => r.tema === temaFilter);
  } else if (temaFilter) {
    filtered = activeRecursos.filter((r) => r.tema === temaFilter);
  }

  const temas = Array.from(temaCounts.entries())
    .map(([nombre, cantidad]) => ({ nombre, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad);

  res.json({ recursos: filtered, temas, total: activeRecursos.length });
});

app.get('/api/recursos/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const row = db
    .prepare('SELECT * FROM recursos WHERE id = ? AND workspace_id = ? AND user_id = ? LIMIT 1')
    .get(req.params.id, user.workspace_id, user.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Recurso no encontrado.' });
    return;
  }

  const recurso = mapRecursoRow(row);
  const ingRow = db
    .prepare('SELECT id FROM ingestas WHERE recurso_id = ? AND workspace_id = ? ORDER BY datetime(created_at) DESC LIMIT 1')
    .get(recurso.id, user.workspace_id) as { id: string } | undefined;

  const otherRows = db
    .prepare(
      `SELECT * FROM recursos
       WHERE workspace_id = ? AND user_id = ? AND id != ? AND archivado = 0 AND estado_analisis = 'guardado'
       ORDER BY datetime(created_at) DESC LIMIT 30`
    )
    .all(user.workspace_id, user.id, recurso.id) as Array<Record<string, unknown>>;

  const relacionados = otherRows
    .map(mapRecursoRow)
    .map((candidate) => {
      let overlap = 0;
      if (candidate.tema === recurso.tema) overlap += 3;
      if (candidate.subtema === recurso.subtema) overlap += 2;
      for (const tag of candidate.etiquetas) {
        if (recurso.etiquetas.includes(tag)) overlap += 1;
      }
      return { candidate, overlap };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 3)
    .map((x) => x.candidate);

  res.json({
    recurso,
    relacionados,
    ingesta_id: ingRow?.id ?? null,
  });
});

app.patch('/api/recursos/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const existingRow = db
    .prepare('SELECT * FROM recursos WHERE id = ? AND workspace_id = ? AND user_id = ? LIMIT 1')
    .get(req.params.id, user.workspace_id, user.id) as Record<string, unknown> | undefined;

  if (!existingRow) {
    res.status(404).json({ error: 'Recurso no encontrado.' });
    return;
  }

  const existing = mapRecursoRow(existingRow);
  const body = (req.body || {}) as {
    titulo?: string;
    tema?: string;
    subtema?: string;
    etiquetas?: string[];
    es_favorito?: boolean;
    archivado?: boolean;
  };

  const nextTitulo = typeof body.titulo === 'string' && body.titulo.trim() ? body.titulo.trim() : existing.titulo;
  const nextTema =
    typeof body.tema === 'string' && body.tema.trim()
      ? canonicalizeTema(body.tema.trim(), DEFAULT_CANONICAL_CATEGORIES)
      : existing.tema;
  const nextSubtema =
    typeof body.subtema === 'string' && body.subtema.trim() ? body.subtema.trim() : existing.subtema;
  const nextEtiquetas = Array.isArray(body.etiquetas)
    ? body.etiquetas.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : existing.etiquetas;
  const nextFav = typeof body.es_favorito === 'boolean' ? (body.es_favorito ? 1 : 0) : existing.es_favorito ? 1 : 0;
  const nextArchivado =
    typeof body.archivado === 'boolean' ? (body.archivado ? 1 : 0) : existing.archivado ? 1 : 0;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE recursos
     SET titulo = ?, tema = ?, subtema = ?, etiquetas_json = ?, es_favorito = ?, archivado = ?, updated_at = ?
     WHERE id = ? AND workspace_id = ?`
  ).run(
    nextTitulo,
    nextTema,
    nextSubtema,
    JSON.stringify(nextEtiquetas),
    nextFav,
    nextArchivado,
    now,
    existing.id,
    user.workspace_id
  );

  const updatedRow = db
    .prepare('SELECT * FROM recursos WHERE id = ?')
    .get(existing.id) as Record<string, unknown>;
  res.json({ recurso: mapRecursoRow(updatedRow) });
});

app.post('/api/recursos/:id/reintentar', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const recRow = db
    .prepare('SELECT * FROM recursos WHERE id = ? AND workspace_id = ? AND user_id = ? LIMIT 1')
    .get(req.params.id, user.workspace_id, user.id) as Record<string, unknown> | undefined;

  if (!recRow) {
    res.status(404).json({ error: 'Recurso no encontrado.' });
    return;
  }

  const recurso = mapRecursoRow(recRow);
  const { contexto } = (req.body || {}) as { contexto?: string };
  const existingIng = db
    .prepare('SELECT id FROM ingestas WHERE recurso_id = ? AND workspace_id = ? ORDER BY datetime(created_at) DESC LIMIT 1')
    .get(recurso.id, user.workspace_id) as { id: string } | undefined;

  const now = new Date().toISOString();
  let ingestaId = existingIng?.id;

  if (!ingestaId) {
    ingestaId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO ingestas (
        id, user_id, workspace_id, idempotency_key, url_original, url_normalizada,
        plataforma, external_id, contexto_compartido, origen, estado, progreso,
        recurso_id, error_publico, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'retry', 'recibido', 10, ?, NULL, ?, ?)`
    ).run(
      ingestaId,
      user.id,
      user.workspace_id,
      `retry:${recurso.id}:${Date.now()}`,
      recurso.url_original,
      recurso.url_normalizada,
      recurso.plataforma,
      recurso.external_id,
      contexto?.trim() || null,
      recurso.id,
      now,
      now
    );
  } else {
    db.prepare(
      `UPDATE ingestas SET estado = 'recibido', progreso = 10, error_publico = NULL, contexto_compartido = COALESCE(?, contexto_compartido), updated_at = ? WHERE id = ?`
    ).run(contexto?.trim() || null, now, ingestaId);
  }

  db.prepare(
    `UPDATE recursos SET estado_analisis = 'procesando', error_publico = NULL, updated_at = ? WHERE id = ?`
  ).run(now, recurso.id);

  enqueueIngestaJob(ingestaId);
  res.json({ ingesta_id: ingestaId, estado: 'recibido' });
});

app.get('/api/buscar', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.json({ query: '', results: [] });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM recursos WHERE workspace_id = ? AND user_id = ? AND archivado = 0')
    .all(user.workspace_id, user.id) as Array<Record<string, unknown>>;

  const recursos = rows.map(mapRecursoRow);
  const results = await semanticSearchResources(recursos, q);
  recordAnalyticsEvent('busqueda_conceptual', user.workspace_id, { resultados: results.length });
  res.json({ query: q, results });
});

app.post('/api/analytics', (req, res) => {
  const { event_name, metadata } = (req.body || {}) as {
    event_name?: string;
    metadata?: Record<string, unknown>;
  };
  if (typeof event_name === 'string' && event_name.trim()) {
    const user = resolveAuthenticatedUser(req);
    recordAnalyticsEvent(event_name.trim().slice(0, 64), user?.workspace_id ?? null, metadata || {});
  }
  res.status(204).end();
});

async function startServer() {
  resumePendingIngestasOnBoot();

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Biblioteca Inteligente server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
