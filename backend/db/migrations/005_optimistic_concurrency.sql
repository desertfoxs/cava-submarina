-- ============================================================================
-- Migración 005: Control de Concurrencia Optimista (OCC) — SDD v1.1
--   - Agrega columna version (INTEGER NOT NULL DEFAULT 1) a rack_submarino y unidad_stock.
--   - Elimina bloqueo pesimista FOR UPDATE del trigger de capacidad para operar
--     bajo modelo optimista (Compare-And-Swap sobre version en capa transaccional).
--   - Preserva todos los triggers de inmutabilidad, auditoría y ON DELETE RESTRICT.
-- ============================================================================

BEGIN;

ALTER TABLE rack_submarino
  ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);

ALTER TABLE unidad_stock
  ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);

-- Reemplazar función del trigger trg_validar_capacidad_rack sin bloqueo pesimista FOR UPDATE
CREATE OR REPLACE FUNCTION fn_validar_capacidad_y_estado_rack()
RETURNS TRIGGER AS $$
DECLARE
  v_rack_estado     estado_rack_submarino;
  v_rack_capacidad  INTEGER;
  v_rack_activo     BOOLEAN;
  v_unidad_botellas INTEGER;
  v_unidad_estado   estado_unidad_stock;
  v_ocupado_actual  INTEGER;
BEGIN
  SELECT estado, capacidad_maxima, activo
    INTO v_rack_estado, v_rack_capacidad, v_rack_activo
    FROM rack_submarino
   WHERE id = NEW.rack_id;

  IF v_rack_activo IS FALSE THEN
    RAISE EXCEPTION 'El rack % está dado de baja y no admite carga.', NEW.rack_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_rack_estado = 'EN_MANTENIMIENTO' THEN
    RAISE EXCEPTION 'El rack % está EN_MANTENIMIENTO y no admite carga.', NEW.rack_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT cantidad_botellas, estado
    INTO v_unidad_botellas, v_unidad_estado
    FROM unidad_stock
   WHERE id = NEW.unidad_id;

  IF v_rack_estado = 'SUMERGIDO' AND v_unidad_estado <> 'SUMERGIDO' THEN
    RAISE EXCEPTION 'El rack % está SUMERGIDO y bloqueado contra nuevas asignaciones.', NEW.rack_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT COALESCE(SUM(u.cantidad_botellas), 0)
    INTO v_ocupado_actual
    FROM registro_inmersion ri
    JOIN unidad_stock u ON u.id = ri.unidad_id
   WHERE ri.rack_id = NEW.rack_id
     AND ri.anulado_en IS NULL
     AND ri.fecha_extraccion_real IS NULL;

  IF (v_ocupado_actual + v_unidad_botellas) > v_rack_capacidad THEN
    RAISE EXCEPTION 'Capacidad excedida en rack %: ocupado % + unidad % > máximo %.',
      NEW.rack_id, v_ocupado_actual, v_unidad_botellas, v_rack_capacidad
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
