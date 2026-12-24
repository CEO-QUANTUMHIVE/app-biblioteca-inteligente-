-- La 006 (presencia del analizador) ya existe en quantumcore/biblioteca-unificada.
BEGIN;
CREATE TABLE IF NOT EXISTS biblioteca.mapas (
  usuario_id text PRIMARY KEY,
  datos jsonb NOT NULL DEFAULT '{"combinaciones":[],"proyectos":[]}'::jsonb,
  analizados integer NOT NULL DEFAULT 0,
  relacionado_en timestamptz,
  proximo_en timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER proteger_cuenta_eliminada BEFORE INSERT OR UPDATE ON biblioteca.mapas
  FOR EACH ROW EXECUTE FUNCTION biblioteca.bloquear_escritura_cuenta_eliminada();
COMMIT;
