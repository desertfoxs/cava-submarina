import type {
  Bodega,
  CatalogoVino,
  LoteIngreso,
  PersistedImmersionState,
  RackSubmarino,
  RegistroInmersion,
  UnidadStock,
} from "@/types/domain";

export const OPERARIO_ACTUAL = "OP-MUE-04 (M. Salgado)";

export function createSeedState(): PersistedImmersionState {
  const bodegas: Bodega[] = [
    {
      id: "BOD-01",
      nombre: "Catena Zapata",
      region: "Luján de Cuyo, Mendoza",
      contacto: "logistica@catena.example",
    },
    {
      id: "BOD-02",
      nombre: "Zuccardi Valle de Uco",
      region: "Paraje Altamira, Mendoza",
      contacto: "cava@zuccardi.example",
    },
    {
      id: "BOD-03",
      nombre: "Luigi Bosca",
      region: "Maipú, Mendoza",
      contacto: "export@luigibosca.example",
    },
    {
      id: "BOD-04",
      nombre: "Bodega Salentein",
      region: "Tunuyán, Valle de Uco",
      contacto: "operaciones@salentein.example",
    },
  ];

  const catalogoVinos: CatalogoVino[] = [
    {
      id: "VIN-01",
      bodega_id: "BOD-01",
      etiqueta: "Angélica Zapata Malbec Alta",
      varietal: "Malbec",
      añada: 2022,
      volumen_ml: 750,
    },
    {
      id: "VIN-02",
      bodega_id: "BOD-01",
      etiqueta: "DV Catena Cabernet-Malbec",
      varietal: "Blend Tinto",
      añada: 2021,
      volumen_ml: 750,
    },
    {
      id: "VIN-03",
      bodega_id: "BOD-02",
      etiqueta: "Polígonos San Pablo Cab. Franc",
      varietal: "Cabernet Franc",
      añada: 2022,
      volumen_ml: 750,
    },
    {
      id: "VIN-04",
      bodega_id: "BOD-03",
      etiqueta: "De Sangre Malbec DOC",
      varietal: "Malbec",
      añada: 2021,
      volumen_ml: 750,
    },
    {
      id: "VIN-05",
      bodega_id: "BOD-03",
      etiqueta: "Luigi Bosca Chardonnay Reserva",
      varietal: "Chardonnay",
      añada: 2023,
      volumen_ml: 750,
    },
    {
      id: "VIN-06",
      bodega_id: "BOD-04",
      etiqueta: "Primus Pinot Noir Edición Cava",
      varietal: "Pinot Noir",
      añada: 2022,
      volumen_ml: 750,
    },
  ];

  const lotesIngreso: LoteIngreso[] = [
    {
      id: "LOT-2026-01",
      vino_id: "VIN-01",
      fecha_ingreso: "28/11/2026 09:15",
      remito: "REM-00412",
      observaciones: "Lacrado marino doble en cápsula",
    },
    {
      id: "LOT-2026-02",
      vino_id: "VIN-02",
      fecha_ingreso: "28/11/2026 11:30",
      remito: "REM-00415",
      observaciones: "Cajas plásticas caladas aptas inmersión",
    },
    {
      id: "LOT-2026-03",
      vino_id: "VIN-03",
      fecha_ingreso: "29/11/2026 14:20",
      remito: "REM-00428",
      observaciones: "Control de corcho natural flor aprobado",
    },
    {
      id: "LOT-2026-04",
      vino_id: "VIN-04",
      fecha_ingreso: "30/11/2026 08:45",
      remito: "REM-00433",
      observaciones: "Estiba prioritaria muelle norte",
    },
    {
      id: "LOT-2026-05",
      vino_id: "VIN-05",
      fecha_ingreso: "01/12/2026 10:05",
      remito: "REM-00441",
      observaciones: "Botellas individuales con etiqueta QR láser",
    },
    {
      id: "LOT-2026-06",
      vino_id: "VIN-06",
      fecha_ingreso: "01/12/2026 16:10",
      remito: "REM-00449",
      observaciones: "Lote experimental crianza 6 meses",
    },
  ];

  const racks: RackSubmarino[] = [
    {
      id: "RCK-01",
      codigo_rack: "RACK-A01",
      nombre: "Jaula Inox A01 — Estiba Principal",
      capacidad_maxima: 36,
      estado: "DISPONIBLE",
    },
    {
      id: "RCK-02",
      codigo_rack: "RACK-A02",
      nombre: "Jaula Inox A02 — Estiba Reserva",
      capacidad_maxima: 48,
      estado: "DISPONIBLE",
    },
    {
      id: "RCK-03",
      codigo_rack: "RACK-B01",
      nombre: "Jaula Modular B01 — Alta Capacidad",
      capacidad_maxima: 60,
      estado: "DISPONIBLE",
    },
    {
      id: "RCK-04",
      codigo_rack: "RACK-B02",
      nombre: "Jaula Inox B02 — Lote Piloto",
      capacidad_maxima: 24,
      estado: "SUMERGIDO",
    },
  ];

  const unidades: UnidadStock[] = [
    // Pre-cargadas en RACK-A01 (24 / 36 bot -> 67% Verde)
    { id: "UNI-01", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-001", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-02", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-002", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    // Pendientes — Catena Zapata
    { id: "UNI-03", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C06-003", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
    { id: "UNI-04", lote_id: "LOT-2026-02", codigo_qr: "QR-CAT-21-C06-004", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
    { id: "UNI-05", lote_id: "LOT-2026-02", codigo_qr: "QR-CAT-21-B01-005", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
    // Pendientes — Zuccardi Valle de Uco
    { id: "UNI-06", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-C12-006", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-07", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-C06-007", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
    { id: "UNI-08", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-B01-008", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
    { id: "UNI-09", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-B01-009", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
    // Pre-cargadas en RACK-B01 (50 / 60 bot -> 83% Amarillo >80%)
    { id: "UNI-10", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-010", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-11", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-011", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-12", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-012", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-13", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-C12-013", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-14", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-B01-014", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
    { id: "UNI-15", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-B01-015", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
    // Pendientes — Luigi Bosca & Salentein
    { id: "UNI-16", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-C06-016", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
    { id: "UNI-17", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-C12-017", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
    { id: "UNI-18", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-C06-018", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
    { id: "UNI-19", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-B01-019", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
    { id: "UNI-20", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-B01-020", tipo: "BOTELLA", cantidad_botellas: 1, estado: "EN_DEPOSITO" },
    // Ya SUMERGIDAS en RACK-B02 (24/24 — fondeado hace ~170 días, alerta PRÓXIMA EXTRACCIÓN)
    { id: "UNI-21", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-021", tipo: "CAJA", cantidad_botellas: 12, estado: "SUMERGIDO" },
    { id: "UNI-22", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-022", tipo: "CAJA", cantidad_botellas: 12, estado: "SUMERGIDO" },
  ];

  const registrosInmersion: RegistroInmersion[] = [
    { id: "REG-01", unidad_id: "UNI-01", rack_id: "RCK-01", fecha_inmersion: "02/12/2026 06:50", fecha_extraccion_estimada: "02/06/2027 06:50", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-02", unidad_id: "UNI-02", rack_id: "RCK-01", fecha_inmersion: "02/12/2026 06:52", fecha_extraccion_estimada: "02/06/2027 06:52", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-03", unidad_id: "UNI-10", rack_id: "RCK-03", fecha_inmersion: "02/12/2026 06:10", fecha_extraccion_estimada: "02/06/2027 06:10", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-04", unidad_id: "UNI-11", rack_id: "RCK-03", fecha_inmersion: "02/12/2026 06:12", fecha_extraccion_estimada: "02/06/2027 06:12", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-05", unidad_id: "UNI-12", rack_id: "RCK-03", fecha_inmersion: "02/12/2026 06:14", fecha_extraccion_estimada: "02/06/2027 06:14", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-06", unidad_id: "UNI-13", rack_id: "RCK-03", fecha_inmersion: "02/12/2026 06:18", fecha_extraccion_estimada: "02/06/2027 06:18", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-07", unidad_id: "UNI-14", rack_id: "RCK-03", fecha_inmersion: "02/12/2026 06:20", fecha_extraccion_estimada: "02/06/2027 06:20", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    { id: "REG-08", unidad_id: "UNI-15", rack_id: "RCK-03", fecha_inmersion: "02/12/2026 06:21", fecha_extraccion_estimada: "02/06/2027 06:21", fecha_extraccion_real: null, operario_id: OPERARIO_ACTUAL },
    // RACK-B02 fondeado el 15/06/2026 -> 170 días bajo el agua, extracción estimada 15/12/2026 (PRÓXIMA EXTRACCIÓN)
    { id: "REG-09", unidad_id: "UNI-21", rack_id: "RCK-04", fecha_inmersion: "15/06/2026 09:40", fecha_extraccion_estimada: "15/12/2026 09:40", fecha_extraccion_real: null, operario_id: "OP-MUE-02 (R. Pereyra)" },
    { id: "REG-10", unidad_id: "UNI-22", rack_id: "RCK-04", fecha_inmersion: "15/06/2026 09:40", fecha_extraccion_estimada: "15/12/2026 09:40", fecha_extraccion_real: null, operario_id: "OP-MUE-02 (R. Pereyra)" },
  ];

  return {
    bodegas,
    catalogoVinos,
    lotesIngreso,
    racks,
    unidades,
    registrosInmersion,
    activeRackId: "RCK-01",
    isOffline: false,
    soundEnabled: true,
    syncQueue: [
      {
        id: "SYNC-INIT-01",
        tipo: "SELLAR_INMERSION",
        entidad_id: "RCK-04",
        timestamp: "15/06/2026 09:40",
        client_timestamp: "2026-06-15T12:40:00.000Z",
        estado_sync: "SINCRONIZADO",
        resumen: "RACK-B02 sellado como SUMERGIDO (24 bot.)",
        payload: { rack_id: "RCK-04", meses_crianza: 6 },
      },
    ],
    expandedRackIds: ["RCK-01"],
    lastSyncAt: "02/12/2026 07:05",
  };
}
