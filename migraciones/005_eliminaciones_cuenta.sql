BEGIN;
CREATE TABLE IF NOT EXISTS biblioteca.eliminaciones_cuenta (
  usuario_id text PRIMARY KEY,
  estado text NOT NULL DEFAULT 'solicitada' CHECK (estado IN ('solicitada','identidad_eliminada','completada')),
  solicitada_en timestamptz NOT NULL DEFAULT now(),
  limpiar_desde timestamptz NOT NULL DEFAULT now() + interval '15 minutes',
  completada_en timestamptz,
  ultimo_error text
);
ALTER TABLE biblioteca.eliminaciones_cuenta ADD COLUMN IF NOT EXISTS verificar_hasta timestamptz NOT NULL DEFAULT now() + interval '24 hours';
ALTER TABLE biblioteca.eliminaciones_cuenta ADD COLUMN IF NOT EXISTS ultimo_barrido_en timestamptz;
ALTER TABLE biblioteca.eliminaciones_cuenta ADD COLUMN IF NOT EXISTS intentos integer NOT NULL DEFAULT 0;
ALTER TABLE biblioteca.eliminaciones_cuenta ADD COLUMN IF NOT EXISTS proximo_intento_en timestamptz NOT NULL DEFAULT now();

-- El candado y la marca se comprueban dentro de la escritura, no sólo en HTTP.
-- Una transacción que empezó antes de eliminar la cuenta no puede recrear filas.
CREATE OR REPLACE FUNCTION biblioteca.bloquear_escritura_cuenta_eliminada() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog,biblioteca AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('biblioteca:' || NEW.usuario_id,0));
  IF EXISTS(SELECT 1 FROM biblioteca.eliminaciones_cuenta WHERE usuario_id=NEW.usuario_id) THEN
    RAISE EXCEPTION 'CUENTA_EN_ELIMINACION' USING ERRCODE='55000';
  END IF;
  IF TG_OP='UPDATE' AND OLD.usuario_id IS DISTINCT FROM NEW.usuario_id THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('biblioteca:' || OLD.usuario_id,0));
    IF EXISTS(SELECT 1 FROM biblioteca.eliminaciones_cuenta WHERE usuario_id=OLD.usuario_id) THEN
      RAISE EXCEPTION 'CUENTA_EN_ELIMINACION' USING ERRCODE='55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DO $$
DECLARE nombre text;
BEGIN
  FOREACH nombre IN ARRAY ARRAY['perfiles','recursos','ingestas','categorias','colecciones','recurso_categorias','recurso_colecciones','conversaciones','mensajes','preferencias','acciones','solicitudes_ia','uso_diario'] LOOP
    IF to_regclass('biblioteca.' || nombre) IS NOT NULL THEN
      EXECUTE format('CREATE OR REPLACE TRIGGER proteger_cuenta_eliminada BEFORE INSERT OR UPDATE ON biblioteca.%I FOR EACH ROW EXECUTE FUNCTION biblioteca.bloquear_escritura_cuenta_eliminada()',nombre);
    END IF;
  END LOOP;
END;
$$;
COMMIT;
