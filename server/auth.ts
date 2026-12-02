import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import {
  db,
  getUserProfileById,
  seedDemoResourcesForWorkspace,
  seedWorkspaceCategories,
} from './db';
import type { UserProfile } from '../src/shared/types';

export const SESSION_COOKIE_NAME = 'bi_session';
const SESSION_TTL_DAYS = 30;

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || RUNTIME_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(rawToken)
    .digest('hex');
}

export function createSession(userId: string, workspaceId: string): string {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, workspace_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, userId, workspaceId, expiresAt.toISOString(), now.toISOString());

  return rawToken;
}

export function setSessionCookie(res: Response, rawToken: string): void {
  const maxAge = SESSION_TTL_DAYS * 86400;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function extractCookieToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractRequestToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookieToken = extractCookieToken(req);
  if (cookieToken) return { token: cookieToken, viaCookie: true };
  return { token: null, viaCookie: false };
}

export function resolveAuthenticatedUser(req: Request): UserProfile | null {
  const { token } = extractRequestToken(req);
  if (!token) return null;

  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT user_id, expires_at FROM sessions WHERE token_hash = ? LIMIT 1`
    )
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return getUserProfileById(row.user_id);
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

function isSameOriginMutation(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
  const host = forwardedHost || req.headers.host;
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { viaCookie } = extractRequestToken(req);
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (!isSameOriginMutation(req) && !req.headers['x-requested-with']) {
      res.status(403).json({ error: 'Origen de solicitud no autorizado.' });
      return;
    }
  }

  const user = resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Necesitás iniciar sesión para acceder a tu biblioteca.' });
    return;
  }

  req.user = user;
  next();
}

export function registerUser(email: string, password: string, nombre: string): {
  user: UserProfile;
  token: string;
} {
  const cleanEmail = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    throw new Error('EMAIL_EXISTS');
  }

  const userId = crypto.randomUUID();
  const workspaceId = crypto.randomUUID();
  const now = new Date().toISOString();
  const pwHash = hashPassword(password);
  const cleanName = nombre.trim() || cleanEmail.split('@')[0];

  db.prepare(
    `INSERT INTO users (id, email, nombre, password_hash, onboarding_completado, es_demo, created_at)
     VALUES (?, ?, ?, ?, 0, 0, ?)`
  ).run(userId, cleanEmail, cleanName, pwHash, now);

  db.prepare(
    `INSERT INTO workspaces (id, owner_user_id, nombre, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(workspaceId, userId, `Biblioteca de ${cleanName}`, now);

  seedWorkspaceCategories(workspaceId);

  const user = getUserProfileById(userId)!;
  const token = createSession(userId, workspaceId);
  return { user, token };
}

export function loginUser(email: string, password: string): {
  user: UserProfile;
  token: string;
} | null {
  const cleanEmail = email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT u.id, u.password_hash, w.id as workspace_id
       FROM users u
       JOIN workspaces w ON w.owner_user_id = u.id
       WHERE u.email = ?
       LIMIT 1`
    )
    .get(cleanEmail) as { id: string; password_hash: string; workspace_id: string } | undefined;

  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;

  const user = getUserProfileById(row.id);
  if (!user) return null;
  const token = createSession(user.id, user.workspace_id);
  return { user, token };
}

export function getOrCreateDemoSession(): {
  user: UserProfile;
  token: string;
} {
  const demoEmail = 'demo@bibliotecainteligente.app';
  let row = db
    .prepare(
      `SELECT u.id, w.id as workspace_id
       FROM users u
       JOIN workspaces w ON w.owner_user_id = u.id
       WHERE u.email = ?
       LIMIT 1`
    )
    .get(demoEmail) as { id: string; workspace_id: string } | undefined;

  if (!row) {
    const userId = crypto.randomUUID();
    const workspaceId = crypto.randomUUID();
    const now = new Date().toISOString();
    const demoPass = hashPassword(crypto.randomBytes(24).toString('hex'));

    db.prepare(
      `INSERT INTO users (id, email, nombre, password_hash, onboarding_completado, es_demo, created_at)
       VALUES (?, ?, ?, ?, 0, 1, ?)`
    ).run(userId, demoEmail, 'Modo Demostración', demoPass, now);

    db.prepare(
      `INSERT INTO workspaces (id, owner_user_id, nombre, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(workspaceId, userId, 'Biblioteca de Demostración', now);

    seedWorkspaceCategories(workspaceId);
    seedDemoResourcesForWorkspace(userId, workspaceId);
    row = { id: userId, workspace_id: workspaceId };
  } else {
    seedDemoResourcesForWorkspace(row.id, row.workspace_id);
  }

  const user = getUserProfileById(row.id)!;
  const token = createSession(user.id, user.workspace_id);
  return { user, token };
}

export function revokeSession(req: Request): void {
  const { token } = extractRequestToken(req);
  if (!token) return;
  const tokenHash = hashToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}
