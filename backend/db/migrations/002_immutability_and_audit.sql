-- ============================================================================
-- Migración 002: Inmutabilidad, Auditoría de Transiciones, Control de Capacidad
--                e Idempotencia de Sincronización Offline (SDD Sección 5)
-- ============================================================================

BEGIN;

-- Tabla técnica append-only de auditoría de transiciones de estado
CREATE TABLE auditoria_transicion_estado (
  id               BIGSERIAL PRIMARY KEY,
  entidad          VARCHAR(40) NOT NULL,
  entidad_id       VARCHAR(40) NOT NULL,
  estado_anterior  VARCHAR(40) NULL,
  estado_nuevo     VARCHAR(40) NOT NULL,
  operario_id      VARCHAR(120) NOT NULL DEFAULT 'SISTEMA',
  detalle          TEXT NOT NULL DEFAULT '',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_auditoria_entidad ON auditoria_transicion_estado(entidad, entidad_id);
CREATE INDEX idx_auditoria_fecha ON auditoria_transicion_estado(created_at DESC);

-- Tabla técnica de idempotencia para cola de sincronización Offline-First
CREATE TABLE sync_operacion_procesada (
  client_op_id      VARCHAR(80) PRIMARY KEY,
  tipo              VARCHAR(40) NOT NULL,
  entidad_id        VARCHAR(40) NOT NULL,
  client_timestamp  TIMESTAMPTZ NOT NULL,
  server_timestamp  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resultado         VARCHAR(32) NOT NULL,
  detalle           TEXT NOT NULL DEFAULT ''
);

-- ----------------------------------------------------------------------------
-- 1. Prohibición absoluta de borrado físico en tablas auditables
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_prohibir_borrado_fisico()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Operación prohibida: la tabla % es inmutable y no admite DELETE físico.', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_no_delete_registro_inmersion
  BEFORE DELETE ON registro_inmersion
  FOR EACH ROW EXECUTE FUNCTION fn_prohibir_borrado_fisico();

CREATE TRIGGER trg_no_delete_auditoria
  BEFORE DELETE OR UPDATE ON auditoria_transicion_estado
  FOR EACH ROW EXECUTE FUNCTION fn_prohibir_borrado_fisico();

-- ----------------------------------------------------------------------------
-- 2. Validación de capacidad de rack al insertar en registro_inmersion
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_validar_capacidad_y_estado_rack()
RETURNS TRIGGER AS $$
DECLARE
  v_rack_estado     estado_rack_submarino;
  v_rack_capacidad  INTEGER;
  v_unidad_botellas INTEGER;
  v_unidad_estado   estado_unidad_stock;
  v_ocupado_actual  INTEGER;
BEGIN
  -- Bloquear fila del rack para evitar condiciones de carrera concurrentes
  SELECT estado, capacidad_maxima
    INTO v_rack_estado, v_rack_capacidad
    FROM rack_submarino
   WHERE id = NEW.rack_id
     FOR UPDATE;

  IF v_rack_estado = 'EN_MANTENIMIENTO' THEN
    RAISE EXCEPTION 'El rack % está EN_MANTENIMIENTO y no admite carga.', NEW.rack_id
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT cantidad_botellas, estado
    INTO v_unidad_botellas, v_unidad_estado
    FROM unidad_stock
   WHERE id = NEW.unidad_id;

  -- Si el rack ya está SUMERGIDO, solo se permite carga inicial en seed/migración si la unidad ya está SUMERGIDO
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

CREATE TRIGGER trg_validar_capacidad_rack
  BEFORE INSERT ON registro_inmersion
  FOR EACH ROW EXECUTE FUNCTION fn_validar_capacidad_y_estado_rack();

-- ----------------------------------------------------------------------------
-- 3. Protección de inmutabilidad en registro_inmersion sellados
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_proteger_registro_sellado()
RETURNS TRIGGER AS $$
DECLARE
  v_rack_estado estado_rack_submarino;
BEGIN
  SELECT estado INTO v_rack_estado FROM rack_submarino WHERE id = OLD.rack_id;

  -- Si se intenta anular un registro cuyo rack ya fue SUMERGIDO, bloquear
  IF NEW.anulado_en IS NOT NULL AND OLD.anulado_en IS NULL AND v_rack_estado = 'SUMERGIDO' THEN
    RAISE EXCEPTION 'No se puede anular un registro de inmersión perteneciente a un rack SUMERGIDO (%).', OLD.rack_id
      USING ERRCODE = 'check_violation';
  END IF;

  -- No permitir cambiar rack_id ni unidad_id una vez creado
  IF NEW.rack_id <> OLD.rack_id OR NEW.unidad_id <> OLD.unidad_id THEN
    RAISE EXCEPTION 'Los campos rack_id y unidad_id de registro_inmersion son inmutables.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_proteger_registro_sellado
  BEFORE UPDATE ON registro_inmersion
  FOR EACH ROW EXECUTE FUNCTION fn_proteger_registro_sellado();

-- ----------------------------------------------------------------------------
-- 4. Auditoría automática de cambios de estado en unidad_stock y rack_submarino
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_auditar_cambio_estado()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auditoria_transicion_estado (entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle)
    VALUES (
      TG_TABLE_NAME,
      NEW.id,
      NULL,
      NEW.estado::TEXT,
      COALESCE(current_setting('app.operario_id', true), 'SISTEMA'),
      'Alta de entidad'
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.estado IS DISTINCT FROM OLD.estado THEN
    NEW.updated_at := NOW();
    INSERT INTO auditoria_transicion_estado (entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle)
    VALUES (
      TG_TABLE_NAME,
      NEW.id,
      OLD.estado::TEXT,
      NEW.estado::TEXT,
      COALESCE(current_setting('app.operario_id', true), 'SISTEMA'),
      'Transición de estado'
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_auditar_unidad_stock
  BEFORE INSERT OR UPDATE ON unidad_stock
  FOR EACH ROW EXECUTE FUNCTION fn_auditar_cambio_estado();

CREATE TRIGGER trg_auditar_rack_submarino
  BEFORE INSERT OR UPDATE ON rack_submarino
  FOR EACH ROW EXECUTE FUNCTION fn_auditar_cambio_estado();

COMMIT;
