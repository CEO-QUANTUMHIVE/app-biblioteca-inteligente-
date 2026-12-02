-- Aplicar mediante migraciones/aplicar.ts y conexión directa de Neon.
BEGIN;
CREATE SCHEMA IF NOT EXISTS biblioteca;
CREATE TABLE IF NOT EXISTS biblioteca.perfiles (
  usuario_id text PRIMARY KEY,
  nombre text NOT NULL,
  onboarding_completado boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS biblioteca.recursos (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  url_normalizada text NOT NULL,
  datos jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, id),
  UNIQUE (usuario_id, url_normalizada)
);
CREATE TABLE IF NOT EXISTS biblioteca.ingestas (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  idempotencia text NOT NULL,
  url_normalizada text NOT NULL,
  recurso_id uuid NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente',
  progreso integer NOT NULL DEFAULT 5 CHECK (progreso BETWEEN 0 AND 100),
  error_publico text,
  clave_video text,
  arrendamiento_id uuid,
  datos jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, id),
  UNIQUE (usuario_id, idempotencia),
  FOREIGN KEY (usuario_id, recurso_id) REFERENCES biblioteca.recursos(usuario_id, id)
);
CREATE INDEX IF NOT EXISTS ingestas_usuario_fecha ON biblioteca.ingestas(usuario_id, updated_at DESC);
-- Permite volver a aplicar la migración si una primera provisión creó la tabla sin lease.
ALTER TABLE biblioteca.ingestas ADD COLUMN IF NOT EXISTS arrendamiento_id uuid;
CREATE INDEX IF NOT EXISTS recursos_usuario_fecha ON biblioteca.recursos(usuario_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS recursos_texto ON biblioteca.recursos USING gin (to_tsvector('spanish', (datos->>'titulo') || ' ' || (datos->>'resumen_completo') || ' ' || (datos->>'transcripcion')));
CREATE TABLE IF NOT EXISTS biblioteca.categorias (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 120),
  categoria_padre_id uuid,
  UNIQUE (usuario_id, id),
  FOREIGN KEY (usuario_id, categoria_padre_id) REFERENCES biblioteca.categorias(usuario_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS categorias_nombre_unico ON biblioteca.categorias(usuario_id, lower(nombre), coalesce(categoria_padre_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE TABLE IF NOT EXISTS biblioteca.colecciones (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  nombre text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 120),
  descripcion text,
  UNIQUE (usuario_id, id)
);
CREATE TABLE IF NOT EXISTS biblioteca.recurso_categorias (
  usuario_id text NOT NULL,
  recurso_id uuid NOT NULL,
  categoria_id uuid NOT NULL,
  PRIMARY KEY (usuario_id, recurso_id, categoria_id),
  FOREIGN KEY (usuario_id, recurso_id) REFERENCES biblioteca.recursos(usuario_id, id),
  FOREIGN KEY (usuario_id, categoria_id) REFERENCES biblioteca.categorias(usuario_id, id)
);
CREATE TABLE IF NOT EXISTS biblioteca.recurso_colecciones (
  usuario_id text NOT NULL,
  recurso_id uuid NOT NULL,
  coleccion_id uuid NOT NULL,
  PRIMARY KEY (usuario_id, recurso_id, coleccion_id),
  FOREIGN KEY (usuario_id, recurso_id) REFERENCES biblioteca.recursos(usuario_id, id),
  FOREIGN KEY (usuario_id, coleccion_id) REFERENCES biblioteca.colecciones(usuario_id, id)
);
CREATE TABLE IF NOT EXISTS biblioteca.conversaciones (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  titulo text NOT NULL,
  recurso_contexto_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, id),
  FOREIGN KEY (usuario_id, recurso_contexto_id) REFERENCES biblioteca.recursos(usuario_id, id)
);
CREATE TABLE IF NOT EXISTS biblioteca.mensajes (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  conversacion_id uuid NOT NULL,
  idempotencia text NOT NULL,
  rol text NOT NULL CHECK (rol IN ('user', 'assistant')),
  datos jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, conversacion_id, idempotencia, rol),
  FOREIGN KEY (usuario_id, conversacion_id) REFERENCES biblioteca.conversaciones(usuario_id, id)
);
CREATE INDEX IF NOT EXISTS mensajes_conversacion ON biblioteca.mensajes(usuario_id, conversacion_id, created_at);
CREATE TABLE IF NOT EXISTS biblioteca.preferencias (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  clave text NOT NULL,
  valor text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, clave)
);
CREATE TABLE IF NOT EXISTS biblioteca.acciones (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  conversacion_id uuid NOT NULL,
  datos jsonb NOT NULL,
  estado text NOT NULL DEFAULT 'propuesta',
  anterior jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (usuario_id, conversacion_id) REFERENCES biblioteca.conversaciones(usuario_id, id)
);
COMMIT;
