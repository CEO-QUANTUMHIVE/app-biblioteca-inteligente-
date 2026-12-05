-- Cola durable reutilizando las ingestas existentes; sin borrar ni mover datos.
BEGIN;
ALTER TABLE biblioteca.ingestas ADD COLUMN IF NOT EXISTS intentos_procesamiento integer NOT NULL DEFAULT 0;
ALTER TABLE biblioteca.ingestas ADD COLUMN IF NOT EXISTS proximo_intento_en timestamptz NOT NULL DEFAULT now();
ALTER TABLE biblioteca.ingestas ADD COLUMN IF NOT EXISTS arrendamiento_vence_en timestamptz;
ALTER TABLE biblioteca.ingestas ADD COLUMN IF NOT EXISTS ultimo_codigo_error text;
CREATE INDEX IF NOT EXISTS ingestas_trabajos_pendientes
 ON biblioteca.ingestas(proximo_intento_en,created_at)
 WHERE estado IN ('pendiente','recibido','analizando');
COMMIT;
