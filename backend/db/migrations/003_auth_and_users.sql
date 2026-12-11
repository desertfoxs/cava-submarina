-- ============================================================================
-- Migración 003: Tabla Técnica de Usuarios, Roles RBAC y Preparación OIDC/Keycloak
-- Reglas estrictas SDD v1.1:
--   - Estructura técnica auxiliar de seguridad/identidad (no altera las 6 entidades de negocio).
--   - Prohibición absoluta de DELETE físico (solo baja lógica activo = FALSE).
--   - Auditoría automática en auditoria_transicion_estado.
-- ============================================================================

BEGIN;

CREATE TYPE rol_usuario_sistema AS ENUM (
  'ADMIN',
  'OPERARIO',
  'LECTURA'
);

CREATE TABLE usuario_sistema (
  id                     VARCHAR(32) PRIMARY KEY,
  codigo_operario        VARCHAR(32) NOT NULL UNIQUE,
  username               VARCHAR(80) NOT NULL UNIQUE,
  external_subject_id    VARCHAR(120) NULL UNIQUE,
  nombre_completo        VARCHAR(160) NOT NULL,
  rol                    rol_usuario_sistema NOT NULL DEFAULT 'OPERARIO',
  password_hash          TEXT NOT NULL,
  activo                 BOOLEAN NOT NULL DEFAULT TRUE,
  debe_cambiar_password  BOOLEAN NOT NULL DEFAULT FALSE,
  ultimo_acceso          TIMESTAMPTZ NULL,
  desactivado_en         TIMESTAMPTZ NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_username_formato CHECK (username = LOWER(TRIM(username)) AND LENGTH(username) >= 3)
);

CREATE INDEX idx_usuario_sistema_rol ON usuario_sistema(rol);
CREATE INDEX idx_usuario_sistema_activo ON usuario_sistema(activo);

-- Prohibir borrado físico en usuario_sistema para preservar trazabilidad histórica
CREATE TRIGGER trg_no_delete_usuario_sistema
  BEFORE DELETE ON usuario_sistema
  FOR EACH ROW EXECUTE FUNCTION fn_prohibir_borrado_fisico();

-- Auditoría automática de altas, cambios de rol y activación/desactivación
CREATE OR REPLACE FUNCTION fn_auditar_usuario_sistema()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auditoria_transicion_estado (entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle)
    VALUES (
      'usuario_sistema',
      NEW.id,
      NULL,
      NEW.rol::TEXT || ':ACTIVO',
      COALESCE(current_setting('app.operario_id', true), 'SISTEMA'),
      'Alta de usuario ' || NEW.username || ' (' || NEW.codigo_operario || ')'
    );
  ELSIF TG_OP = 'UPDATE' AND (NEW.rol IS DISTINCT FROM OLD.rol OR NEW.activo IS DISTINCT FROM OLD.activo) THEN
    NEW.updated_at := NOW();
    INSERT INTO auditoria_transicion_estado (entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle)
    VALUES (
      'usuario_sistema',
      NEW.id,
      OLD.rol::TEXT || ':' || CASE WHEN OLD.activo THEN 'ACTIVO' ELSE 'INACTIVO' END,
      NEW.rol::TEXT || ':' || CASE WHEN NEW.activo THEN 'ACTIVO' ELSE 'INACTIVO' END,
      COALESCE(current_setting('app.operario_id', true), 'SISTEMA'),
      'Actualización de usuario ' || NEW.username
    );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_auditar_usuario_sistema
  BEFORE INSERT OR UPDATE ON usuario_sistema
  FOR EACH ROW EXECUTE FUNCTION fn_auditar_usuario_sistema();

COMMIT;
