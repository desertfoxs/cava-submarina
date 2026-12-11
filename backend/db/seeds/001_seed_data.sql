-- ============================================================================
-- Seed 001: Datos iniciales realistas alineados 1-a-1 con el prototipo Frontend
-- ============================================================================

BEGIN;

SELECT set_config('app.operario_id', 'SEED_INICIAL', true);

INSERT INTO bodega (id, nombre, region, contacto) VALUES
  ('BOD-01', 'Catena Zapata', 'Luján de Cuyo, Mendoza', 'logistica@catena.example'),
  ('BOD-02', 'Zuccardi Valle de Uco', 'Paraje Altamira, Mendoza', 'cava@zuccardi.example'),
  ('BOD-03', 'Luigi Bosca', 'Maipú, Mendoza', 'export@luigibosca.example'),
  ('BOD-04', 'Bodega Salentein', 'Tunuyán, Valle de Uco', 'operaciones@salentein.example')
ON CONFLICT (id) DO NOTHING;

INSERT INTO catalogo_vino (id, bodega_id, etiqueta, varietal, anada, volumen_ml) VALUES
  ('VIN-01', 'BOD-01', 'Angélica Zapata Malbec Alta', 'Malbec', 2022, 750),
  ('VIN-02', 'BOD-01', 'DV Catena Cabernet-Malbec', 'Blend Tinto', 2021, 750),
  ('VIN-03', 'BOD-02', 'Polígonos San Pablo Cab. Franc', 'Cabernet Franc', 2022, 750),
  ('VIN-04', 'BOD-03', 'De Sangre Malbec DOC', 'Malbec', 2021, 750),
  ('VIN-05', 'BOD-03', 'Luigi Bosca Chardonnay Reserva', 'Chardonnay', 2023, 750),
  ('VIN-06', 'BOD-04', 'Primus Pinot Noir Edición Cava', 'Pinot Noir', 2022, 750)
ON CONFLICT (id) DO NOTHING;

INSERT INTO lote_ingreso (id, vino_id, fecha_ingreso, remito, observaciones) VALUES
  ('LOT-2026-01', 'VIN-01', '2026-11-28T09:15:00-03:00', 'REM-00412', 'Lacrado marino doble en cápsula'),
  ('LOT-2026-02', 'VIN-02', '2026-11-28T11:30:00-03:00', 'REM-00415', 'Cajas plásticas caladas aptas inmersión'),
  ('LOT-2026-03', 'VIN-03', '2026-11-29T14:20:00-03:00', 'REM-00428', 'Control de corcho natural flor aprobado'),
  ('LOT-2026-04', 'VIN-04', '2026-11-30T08:45:00-03:00', 'REM-00433', 'Estiba prioritaria muelle norte'),
  ('LOT-2026-05', 'VIN-05', '2026-12-01T10:05:00-03:00', 'REM-00441', 'Botellas individuales con etiqueta QR láser'),
  ('LOT-2026-06', 'VIN-06', '2026-12-01T16:10:00-03:00', 'REM-00449', 'Lote experimental crianza 6 meses')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rack_submarino (id, codigo_rack, nombre, capacidad_maxima, estado) VALUES
  ('RCK-01', 'RACK-A01', 'Jaula Inox A01 — Estiba Principal', 36, 'DISPONIBLE'),
  ('RCK-02', 'RACK-A02', 'Jaula Inox A02 — Estiba Reserva', 48, 'DISPONIBLE'),
  ('RCK-03', 'RACK-B01', 'Jaula Modular B01 — Alta Capacidad', 60, 'DISPONIBLE'),
  ('RCK-04', 'RACK-B02', 'Jaula Inox B02 — Lote Piloto', 24, 'SUMERGIDO')
ON CONFLICT (id) DO NOTHING;

INSERT INTO unidad_stock (id, lote_id, codigo_qr, tipo, cantidad_botellas, estado) VALUES
  ('UNI-01', 'LOT-2026-01', 'QR-CAT-22-C12-001', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-02', 'LOT-2026-01', 'QR-CAT-22-C12-002', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-03', 'LOT-2026-01', 'QR-CAT-22-C06-003', 'CAJA', 6, 'LISTO_INMERSION'),
  ('UNI-04', 'LOT-2026-02', 'QR-CAT-21-C06-004', 'CAJA', 6, 'LISTO_INMERSION'),
  ('UNI-05', 'LOT-2026-02', 'QR-CAT-21-B01-005', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-06', 'LOT-2026-03', 'QR-ZUC-22-C12-006', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-07', 'LOT-2026-03', 'QR-ZUC-22-C06-007', 'CAJA', 6, 'LISTO_INMERSION'),
  ('UNI-08', 'LOT-2026-03', 'QR-ZUC-22-B01-008', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-09', 'LOT-2026-03', 'QR-ZUC-22-B01-009', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-10', 'LOT-2026-04', 'QR-LUI-21-C12-010', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-11', 'LOT-2026-04', 'QR-LUI-21-C12-011', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-12', 'LOT-2026-04', 'QR-LUI-21-C12-012', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-13', 'LOT-2026-05', 'QR-LUI-23-C12-013', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-14', 'LOT-2026-05', 'QR-LUI-23-B01-014', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-15', 'LOT-2026-05', 'QR-LUI-23-B01-015', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-16', 'LOT-2026-05', 'QR-LUI-23-C06-016', 'CAJA', 6, 'LISTO_INMERSION'),
  ('UNI-17', 'LOT-2026-06', 'QR-SAL-22-C12-017', 'CAJA', 12, 'LISTO_INMERSION'),
  ('UNI-18', 'LOT-2026-06', 'QR-SAL-22-C06-018', 'CAJA', 6, 'LISTO_INMERSION'),
  ('UNI-19', 'LOT-2026-06', 'QR-SAL-22-B01-019', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-20', 'LOT-2026-06', 'QR-SAL-22-B01-020', 'BOTELLA', 1, 'LISTO_INMERSION'),
  ('UNI-21', 'LOT-2026-01', 'QR-CAT-22-C12-021', 'CAJA', 12, 'SUMERGIDO'),
  ('UNI-22', 'LOT-2026-04', 'QR-LUI-21-C12-022', 'CAJA', 12, 'SUMERGIDO')
ON CONFLICT (id) DO NOTHING;

INSERT INTO registro_inmersion (
  id, unidad_id, rack_id, fecha_inmersion, fecha_extraccion_estimada, fecha_extraccion_real, operario_id
) VALUES
  ('REG-01', 'UNI-01', 'RCK-01', '2026-12-02T06:50:00-03:00', '2027-06-02T06:50:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-02', 'UNI-02', 'RCK-01', '2026-12-02T06:52:00-03:00', '2027-06-02T06:52:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-03', 'UNI-10', 'RCK-03', '2026-12-02T06:10:00-03:00', '2027-06-02T06:10:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-04', 'UNI-11', 'RCK-03', '2026-12-02T06:12:00-03:00', '2027-06-02T06:12:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-05', 'UNI-12', 'RCK-03', '2026-12-02T06:14:00-03:00', '2027-06-02T06:14:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-06', 'UNI-13', 'RCK-03', '2026-12-02T06:18:00-03:00', '2027-06-02T06:18:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-07', 'UNI-14', 'RCK-03', '2026-12-02T06:20:00-03:00', '2027-06-02T06:20:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-08', 'UNI-15', 'RCK-03', '2026-12-02T06:21:00-03:00', '2027-06-02T06:21:00-03:00', NULL, 'OP-MUE-04 (M. Salgado)'),
  ('REG-09', 'UNI-21', 'RCK-04', '2026-12-01T09:40:00-03:00', '2027-06-01T09:40:00-03:00', NULL, 'OP-MUE-02 (R. Pereyra)'),
  ('REG-10', 'UNI-22', 'RCK-04', '2026-12-01T09:40:00-03:00', '2027-06-01T09:40:00-03:00', NULL, 'OP-MUE-02 (R. Pereyra)')
ON CONFLICT (id) DO NOTHING;

-- Usuarios iniciales de desarrollo/demo (claves: admin123 / operario123 / lectura123)
INSERT INTO usuario_sistema (
  id, codigo_operario, username, nombre_completo, rol, password_hash, activo
) VALUES
  ('USR-01', 'ADM-01', 'admin', 'Administrador Cava', 'ADMIN', 'scrypt$a1b2c3d4e5f60718293a4b5c6d7e8f90$9c9d16f8cfec9f28bc7d734c85cce874d8ee0705eaceb23f5f4092a8eda8fd800906f2c286754b387d7dbb1eb3280ff1bb5a00fa8ed9317abd9fa4bd4b230289', TRUE),
  ('USR-02', 'OP-MUE-04', 'msalgado', 'Martín Salgado', 'OPERARIO', 'scrypt$1029384756abcdef0123456789fedcba$e0a0d0f6d20e17cacfd2bb5fd1a1638376df080916ecba8bf6cc81460734093a13e1d3c7b5be0df579cdcfdcdef31906b63063647f4fbc9f3937e52395db22ae', TRUE),
  ('USR-03', 'AUD-01', 'auditor', 'Auditoría Bodegas', 'LECTURA', 'scrypt$99887766554433221100aabbccddeeff$e295dcd2f82c6153b32fed6c5debc0899f634ad4769070281854684f1f70a41f9774e6ff36007ce7ff6d533d3fd34b2f34f3a258661b3acf1e7f7309205f026e', TRUE)
ON CONFLICT (id) DO NOTHING;

COMMIT;
