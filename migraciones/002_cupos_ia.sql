BEGIN;
CREATE TABLE IF NOT EXISTS biblioteca.solicitudes_ia (
  id uuid PRIMARY KEY,
  usuario_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  vence_en timestamptz NOT NULL DEFAULT now() + interval '3 minutes',
  finalizada_en timestamptz
);
CREATE INDEX IF NOT EXISTS solicitudes_ia_fecha ON biblioteca.solicitudes_ia(created_at DESC);
COMMIT;
