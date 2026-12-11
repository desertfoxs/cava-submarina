-- ============================================================================
-- Migración 004: Baja Lógica y Auditoría ABM para RackSubmarino
-- Reglas estrictas SDD v1.1:
--   - Preserva ON DELETE RESTRICT e integridad histórica de registro_inmersion.
--   - Prohíbe DELETE físico en rack_submarino (solo baja lógica activo = FALSE).
--   - Sin atributos de geolocalización ni profundidad.
-- ============================================================================

BEGIN;

ALTER TABLE rack_submarino
  ADD COLUMN activo BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN desactivado_en TIMESTAMPTZ NULL;

CREATE INDEX idx_rack_submarino_activo ON rack_submarino(activo);

-- Prohibir borrado físico en rack_submarino para mantener trazabilidad histórica
CREATE TRIGGER trg_no_delete_rack_submarino
  BEFORE DELETE ON rack_submarino
  FOR EACH ROW EXECUTE FUNCTION fn_prohibir_borrado_fisico();

-- Auditar cambios de capacidad, código o baja lógica/reactivación en rack_submarino
CREATE OR REPLACE FUNCTION fn_auditar_abm_rack()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.activo IS DISTINCT FROM OLD.activo
    OR NEW.capacidad_maxima IS DISTINCT FROM OLD.capacidad_maxima
    OR NEW.codigo_rack IS DISTINCT FROM OLD.codigo_rack
    OR NEW.nombre IS DISTINCT FROM OLD.nombre
  ) THEN
    NEW.updated_at := NOW();
    INSERT INTO auditoria_transicion_estado (entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle)
    VALUES (
      'rack_submarino',
      NEW.id,
      OLD.estado::TEXT || ':' || CASE WHEN OLD.activo THEN 'ACTIVO' ELSE 'BAJA' END,
      NEW.estado::TEXT || ':' || CASE WHEN NEW.activo THEN 'ACTIVO' ELSE 'BAJA' END,
      COALESCE(current_setting('app.operario_id', true), 'SISTEMA'),
      'ABM Rack ' || NEW.codigo_rack || ' (cap. ' || NEW.capacidad_maxima || ' bot.)'
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_auditar_abm_rack
  BEFORE UPDATE ON rack_submarino
  FOR EACH ROW EXECUTE FUNCTION fn_auditar_abm_rack();

COMMIT;
