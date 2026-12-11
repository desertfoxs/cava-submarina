-- ============================================================================
-- Migración 001: Esquema Relacional SDD v1.1 — Cava Submarina
-- Reglas estrictas:
--   - Exclusivamente las 6 entidades de negocio definidas en SDD v1.1:
--     bodega, catalogo_vino, lote_ingreso, unidad_stock, rack_submarino, registro_inmersion.
--   - Integridad referencial estricta (ON DELETE RESTRICT).
--   - SIN geolocalización (sin columnas espaciales ni de profundidad).
-- ============================================================================

BEGIN;

-- Tipos enumerados de dominio
CREATE TYPE tipo_unidad_stock AS ENUM ('BOTELLA', 'CAJA');

CREATE TYPE estado_unidad_stock AS ENUM (
  'EN_DEPOSITO',
  'LISTO_INMERSION',
  'SUMERGIDO',
  'EXTRAIDO',
  'MERMA'
);

CREATE TYPE estado_rack_submarino AS ENUM (
  'DISPONIBLE',
  'LLENO',
  'SUMERGIDO',
  'EN_MANTENIMIENTO'
);

-- 1. Bodega
CREATE TABLE bodega (
  id          VARCHAR(32) PRIMARY KEY,
  nombre      VARCHAR(160) NOT NULL UNIQUE,
  region      VARCHAR(160) NOT NULL,
  contacto    VARCHAR(180) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. CatalogoVino
CREATE TABLE catalogo_vino (
  id          VARCHAR(32) PRIMARY KEY,
  bodega_id   VARCHAR(32) NOT NULL REFERENCES bodega(id) ON DELETE RESTRICT,
  etiqueta    VARCHAR(200) NOT NULL,
  varietal    VARCHAR(100) NOT NULL,
  anada       SMALLINT NOT NULL CHECK (anada BETWEEN 1900 AND 2100),
  volumen_ml  INTEGER NOT NULL CHECK (volumen_ml > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_catalogo_vino_ficha UNIQUE (bodega_id, etiqueta, anada, volumen_ml)
);

CREATE INDEX idx_catalogo_vino_bodega ON catalogo_vino(bodega_id);

-- 3. LoteIngreso
CREATE TABLE lote_ingreso (
  id             VARCHAR(32) PRIMARY KEY,
  vino_id        VARCHAR(32) NOT NULL REFERENCES catalogo_vino(id) ON DELETE RESTRICT,
  fecha_ingreso  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  remito         VARCHAR(80) NOT NULL,
  observaciones  TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lote_ingreso_vino ON lote_ingreso(vino_id);

-- 4. UnidadStock
CREATE TABLE unidad_stock (
  id                 VARCHAR(32) PRIMARY KEY,
  lote_id            VARCHAR(32) NOT NULL REFERENCES lote_ingreso(id) ON DELETE RESTRICT,
  codigo_qr          VARCHAR(120) NOT NULL UNIQUE,
  tipo               tipo_unidad_stock NOT NULL,
  cantidad_botellas  INTEGER NOT NULL CHECK (cantidad_botellas > 0),
  estado             estado_unidad_stock NOT NULL DEFAULT 'EN_DEPOSITO',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tipo_cantidad_botellas CHECK (
    (tipo = 'BOTELLA' AND cantidad_botellas = 1)
    OR (tipo = 'CAJA' AND cantidad_botellas >= 2)
  )
);

CREATE INDEX idx_unidad_stock_lote ON unidad_stock(lote_id);
CREATE INDEX idx_unidad_stock_estado ON unidad_stock(estado);

-- 5. RackSubmarino (100% logístico por capacidad y estado)
CREATE TABLE rack_submarino (
  id                VARCHAR(32) PRIMARY KEY,
  codigo_rack       VARCHAR(40) NOT NULL UNIQUE,
  nombre            VARCHAR(180) NOT NULL,
  capacidad_maxima  INTEGER NOT NULL CHECK (capacidad_maxima > 0),
  estado            estado_rack_submarino NOT NULL DEFAULT 'DISPONIBLE',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rack_submarino_estado ON rack_submarino(estado);

-- 6. RegistroInmersion
CREATE TABLE registro_inmersion (
  id                         VARCHAR(40) PRIMARY KEY,
  unidad_id                  VARCHAR(32) NOT NULL REFERENCES unidad_stock(id) ON DELETE RESTRICT,
  rack_id                    VARCHAR(32) NOT NULL REFERENCES rack_submarino(id) ON DELETE RESTRICT,
  fecha_inmersion            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_extraccion_estimada  TIMESTAMPTZ NOT NULL,
  fecha_extraccion_real      TIMESTAMPTZ NULL,
  operario_id                VARCHAR(120) NOT NULL,
  -- Baja lógica exclusiva antes de sellar (evita DELETE físico para preservar trazabilidad)
  anulado_en                 TIMESTAMPTZ NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_fechas_extraccion CHECK (fecha_extraccion_estimada >= fecha_inmersion)
);

-- Una unidad solo puede tener UN registro de inmersión activo (no anulado y no extraído) a la vez
CREATE UNIQUE INDEX uq_registro_inmersion_unidad_activa
  ON registro_inmersion(unidad_id)
  WHERE anulado_en IS NULL AND fecha_extraccion_real IS NULL;

CREATE INDEX idx_registro_inmersion_rack_activo
  ON registro_inmersion(rack_id)
  WHERE anulado_en IS NULL AND fecha_extraccion_real IS NULL;

COMMIT;
