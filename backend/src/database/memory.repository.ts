import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type {
  AuditoriaTransicion,
  Bodega,
  CatalogoVino,
  EstadoRackSubmarino,
  EstadoUnidadStock,
  LoteIngreso,
  RackSubmarino,
  RegistroInmersion,
  SyncOperacionInput,
  SyncOperacionResult,
  UnidadStock,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../domain/entities";
import type {
  AuditEntryInput,
  CavaRepository,
  CavaTxStore,
  RackLoadedUnitRow,
  RackUpdatePatch,
  UnidadFilters,
  UpdateUserPatch,
} from "./repository.interface";

/**
 * Adaptador en memoria (Capa de Persistencia) con soporte real de rollback transaccional (Unit of Work).
 * Implementa exclusivamente operaciones atómicas de datos; las reglas de negocio viven en los Services.
 */
@Injectable()
export class MemoryRepository implements CavaRepository {
  private bodegas: Bodega[] = [];
  private catalogoVinos: CatalogoVino[] = [];
  private lotesIngreso: LoteIngreso[] = [];
  private racks: RackSubmarino[] = [];
  private unidades: UnidadStock[] = [];
  private registros: RegistroInmersion[] = [];
  private auditoria: AuditoriaTransicion[] = [];
  private usuarios: UsuarioSistemaRecord[] = [];
  private processedSyncOps = new Map<string, SyncOperacionResult>();

  constructor() {
    this.seed();
  }

  private seed(): void {
    this.bodegas = [
      { id: "BOD-01", nombre: "Catena Zapata", region: "Luján de Cuyo, Mendoza", contacto: "logistica@catena.example" },
      { id: "BOD-02", nombre: "Zuccardi Valle de Uco", region: "Paraje Altamira, Mendoza", contacto: "cava@zuccardi.example" },
      { id: "BOD-03", nombre: "Luigi Bosca", region: "Maipú, Mendoza", contacto: "export@luigibosca.example" },
      { id: "BOD-04", nombre: "Bodega Salentein", region: "Tunuyán, Valle de Uco", contacto: "operaciones@salentein.example" },
    ];

    this.catalogoVinos = [
      { id: "VIN-01", bodega_id: "BOD-01", etiqueta: "Angélica Zapata Malbec Alta", varietal: "Malbec", añada: 2022, volumen_ml: 750 },
      { id: "VIN-02", bodega_id: "BOD-01", etiqueta: "DV Catena Cabernet-Malbec", varietal: "Blend Tinto", añada: 2021, volumen_ml: 750 },
      { id: "VIN-03", bodega_id: "BOD-02", etiqueta: "Polígonos San Pablo Cab. Franc", varietal: "Cabernet Franc", añada: 2022, volumen_ml: 750 },
      { id: "VIN-04", bodega_id: "BOD-03", etiqueta: "De Sangre Malbec DOC", varietal: "Malbec", añada: 2021, volumen_ml: 750 },
      { id: "VIN-05", bodega_id: "BOD-03", etiqueta: "Luigi Bosca Chardonnay Reserva", varietal: "Chardonnay", añada: 2023, volumen_ml: 750 },
      { id: "VIN-06", bodega_id: "BOD-04", etiqueta: "Primus Pinot Noir Edición Cava", varietal: "Pinot Noir", añada: 2022, volumen_ml: 750 },
    ];

    this.lotesIngreso = [
      { id: "LOT-2026-01", vino_id: "VIN-01", fecha_ingreso: "2026-11-28T09:15:00-03:00", remito: "REM-00412", observaciones: "Lacrado marino doble en cápsula" },
      { id: "LOT-2026-02", vino_id: "VIN-02", fecha_ingreso: "2026-11-28T11:30:00-03:00", remito: "REM-00415", observaciones: "Cajas plásticas caladas aptas inmersión" },
      { id: "LOT-2026-03", vino_id: "VIN-03", fecha_ingreso: "2026-11-29T14:20:00-03:00", remito: "REM-00428", observaciones: "Control de corcho natural flor aprobado" },
      { id: "LOT-2026-04", vino_id: "VIN-04", fecha_ingreso: "2026-11-30T08:45:00-03:00", remito: "REM-00433", observaciones: "Estiba prioritaria muelle norte" },
      { id: "LOT-2026-05", vino_id: "VIN-05", fecha_ingreso: "2026-12-01T10:05:00-03:00", remito: "REM-00441", observaciones: "Botellas individuales con etiqueta QR láser" },
      { id: "LOT-2026-06", vino_id: "VIN-06", fecha_ingreso: "2026-12-01T16:10:00-03:00", remito: "REM-00449", observaciones: "Lote experimental crianza 6 meses" },
    ];

    this.racks = [
      { id: "RCK-01", codigo_rack: "RACK-A01", nombre: "Jaula Inox A01 — Estiba Principal", capacidad_maxima: 36, estado: "DISPONIBLE", activo: true, desactivado_en: null, version: 1 },
      { id: "RCK-02", codigo_rack: "RACK-A02", nombre: "Jaula Inox A02 — Estiba Reserva", capacidad_maxima: 48, estado: "DISPONIBLE", activo: true, desactivado_en: null, version: 1 },
      { id: "RCK-03", codigo_rack: "RACK-B01", nombre: "Jaula Modular B01 — Alta Capacidad", capacidad_maxima: 60, estado: "DISPONIBLE", activo: true, desactivado_en: null, version: 1 },
      { id: "RCK-04", codigo_rack: "RACK-B02", nombre: "Jaula Inox B02 — Lote Piloto", capacidad_maxima: 24, estado: "SUMERGIDO", activo: true, desactivado_en: null, version: 1 },
    ];

    this.unidades = [
      { id: "UNI-01", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-001", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-02", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-002", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-03", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C06-003", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-04", lote_id: "LOT-2026-02", codigo_qr: "QR-CAT-21-C06-004", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-05", lote_id: "LOT-2026-02", codigo_qr: "QR-CAT-21-B01-005", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-06", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-C12-006", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-07", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-C06-007", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-08", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-B01-008", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-09", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-B01-009", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-10", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-010", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-11", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-011", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-12", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-012", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-13", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-C12-013", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-14", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-B01-014", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-15", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-B01-015", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-16", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-C06-016", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-17", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-C12-017", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-18", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-C06-018", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-19", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-B01-019", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-20", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-B01-020", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION", version: 1 },
      { id: "UNI-21", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-021", tipo: "CAJA", cantidad_botellas: 12, estado: "SUMERGIDO", version: 1 },
      { id: "UNI-22", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-022", tipo: "CAJA", cantidad_botellas: 12, estado: "SUMERGIDO", version: 1 },
    ];

    this.registros = [
      { id: "REG-01", unidad_id: "UNI-01", rack_id: "RCK-01", fecha_inmersion: "2026-12-02T06:50:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:50:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-02", unidad_id: "UNI-02", rack_id: "RCK-01", fecha_inmersion: "2026-12-02T06:52:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:52:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-03", unidad_id: "UNI-10", rack_id: "RCK-03", fecha_inmersion: "2026-12-02T06:10:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:10:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-04", unidad_id: "UNI-11", rack_id: "RCK-03", fecha_inmersion: "2026-12-02T06:12:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:12:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-05", unidad_id: "UNI-12", rack_id: "RCK-03", fecha_inmersion: "2026-12-02T06:14:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:14:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-06", unidad_id: "UNI-13", rack_id: "RCK-03", fecha_inmersion: "2026-12-02T06:18:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:18:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-07", unidad_id: "UNI-14", rack_id: "RCK-03", fecha_inmersion: "2026-12-02T06:20:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:20:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-08", unidad_id: "UNI-15", rack_id: "RCK-03", fecha_inmersion: "2026-12-02T06:21:00-03:00", fecha_extraccion_estimada: "2027-06-02T06:21:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-04 (M. Salgado)", anulado_en: null },
      { id: "REG-09", unidad_id: "UNI-21", rack_id: "RCK-04", fecha_inmersion: "2026-12-01T09:40:00-03:00", fecha_extraccion_estimada: "2027-06-01T09:40:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-02 (R. Pereyra)", anulado_en: null },
      { id: "REG-10", unidad_id: "UNI-22", rack_id: "RCK-04", fecha_inmersion: "2026-12-01T09:40:00-03:00", fecha_extraccion_estimada: "2027-06-01T09:40:00-03:00", fecha_extraccion_real: null, operario_id: "OP-MUE-02 (R. Pereyra)", anulado_en: null },
    ];

    this.auditoria = [
      {
        id: 1,
        entidad: "rack_submarino",
        entidad_id: "RCK-04",
        estado_anterior: "LLENO",
        estado_nuevo: "SUMERGIDO",
        operario_id: "OP-MUE-02 (R. Pereyra)",
        detalle: "Lote piloto fondeado",
        created_at: "2026-12-01T09:40:00.000Z",
      },
    ];

    const seedCreated = "2026-12-01T09:00:00.000Z";
    this.usuarios = [
      {
        id: "USR-01",
        codigo_operario: "ADM-01",
        username: "admin",
        external_subject_id: null,
        nombre_completo: "Administrador Cava",
        rol: "ADMIN",
        password_hash:
          "scrypt$a1b2c3d4e5f60718293a4b5c6d7e8f90$9c9d16f8cfec9f28bc7d734c85cce874d8ee0705eaceb23f5f4092a8eda8fd800906f2c286754b387d7dbb1eb3280ff1bb5a00fa8ed9317abd9fa4bd4b230289",
        activo: true,
        debe_cambiar_password: false,
        ultimo_acceso: null,
        desactivado_en: null,
        created_at: seedCreated,
      },
      {
        id: "USR-02",
        codigo_operario: "OP-MUE-04",
        username: "msalgado",
        external_subject_id: null,
        nombre_completo: "Martín Salgado",
        rol: "OPERARIO",
        password_hash:
          "scrypt$1029384756abcdef0123456789fedcba$e0a0d0f6d20e17cacfd2bb5fd1a1638376df080916ecba8bf6cc81460734093a13e1d3c7b5be0df579cdcfdcdef31906b63063647f4fbc9f3937e52395db22ae",
        activo: true,
        debe_cambiar_password: false,
        ultimo_acceso: null,
        desactivado_en: null,
        created_at: seedCreated,
      },
      {
        id: "USR-03",
        codigo_operario: "AUD-01",
        username: "auditor",
        external_subject_id: null,
        nombre_completo: "Auditoría Bodegas",
        rol: "LECTURA",
        password_hash:
          "scrypt$99887766554433221100aabbccddeeff$e295dcd2f82c6153b32fed6c5debc0899f634ad4769070281854684f1f70a41f9774e6ff36007ce7ff6d533d3fd34b2f34f3a258661b3acf1e7f7309205f026e",
        activo: true,
        debe_cambiar_password: false,
        ultimo_acceso: null,
        desactivado_en: null,
        created_at: seedCreated,
      },
    ];
  }

  private toPublicUser(u: UsuarioSistemaRecord): UsuarioSistemaPublico {
    return {
      id: u.id,
      codigo_operario: u.codigo_operario,
      username: u.username,
      external_subject_id: u.external_subject_id,
      nombre_completo: u.nombre_completo,
      rol: u.rol,
      activo: u.activo,
      debe_cambiar_password: u.debe_cambiar_password,
      ultimo_acceso: u.ultimo_acceso,
      desactivado_en: u.desactivado_en,
      created_at: u.created_at,
    };
  }

  async runInTransaction<T>(
    _operarioId: string,
    work: (tx: CavaTxStore) => Promise<T>
  ): Promise<T> {
    const snap = {
      bodegas: structuredClone(this.bodegas),
      catalogoVinos: structuredClone(this.catalogoVinos),
      lotesIngreso: structuredClone(this.lotesIngreso),
      racks: structuredClone(this.racks),
      unidades: structuredClone(this.unidades),
      registros: structuredClone(this.registros),
      auditoria: structuredClone(this.auditoria),
      usuarios: structuredClone(this.usuarios),
      processedSyncOps: new Map(this.processedSyncOps),
    };
    try {
      return await work(this);
    } catch (err) {
      this.bodegas = snap.bodegas;
      this.catalogoVinos = snap.catalogoVinos;
      this.lotesIngreso = snap.lotesIngreso;
      this.racks = snap.racks;
      this.unidades = snap.unidades;
      this.registros = snap.registros;
      this.auditoria = snap.auditoria;
      this.usuarios = snap.usuarios;
      this.processedSyncOps = snap.processedSyncOps;
      throw err;
    }
  }

  // ---- Bodega / CatalogoVino / LoteIngreso ----
  async listBodegas(): Promise<Bodega[]> {
    return this.bodegas.map((b) => ({ ...b }));
  }

  async findBodegaById(id: string): Promise<Bodega | null> {
    const found = this.bodegas.find((b) => b.id === id);
    return found ? { ...found } : null;
  }

  async findBodegaByNombre(nombre: string): Promise<Bodega | null> {
    const clean = nombre.trim().toLowerCase();
    const found = this.bodegas.find((b) => b.nombre.toLowerCase() === clean);
    return found ? { ...found } : null;
  }

  async insertBodega(bodega: Bodega): Promise<Bodega> {
    if (this.bodegas.some((b) => b.nombre.toLowerCase() === bodega.nombre.toLowerCase())) {
      throw new ConflictException(`Ya existe una bodega llamada "${bodega.nombre}".`);
    }
    const copy = { ...bodega };
    this.bodegas.push(copy);
    return { ...copy };
  }

  async listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]> {
    const list = bodegaId
      ? this.catalogoVinos.filter((v) => v.bodega_id === bodegaId)
      : this.catalogoVinos;
    return list.map((v) => ({ ...v }));
  }

  async findCatalogoVinoById(id: string): Promise<CatalogoVino | null> {
    const found = this.catalogoVinos.find((v) => v.id === id);
    return found ? { ...found } : null;
  }

  async insertCatalogoVino(vino: CatalogoVino): Promise<CatalogoVino> {
    const copy = { ...vino };
    this.catalogoVinos.push(copy);
    return { ...copy };
  }

  async listLotes(): Promise<LoteIngreso[]> {
    return this.lotesIngreso.map((l) => ({ ...l }));
  }

  async insertLote(lote: LoteIngreso): Promise<LoteIngreso> {
    const copy = { ...lote };
    this.lotesIngreso.push(copy);
    return { ...copy };
  }

  // ---- UnidadStock ----
  async listUnidades(filters?: UnidadFilters): Promise<UnidadStock[]> {
    return this.unidades
      .filter((u) => {
        if (filters?.tipo && u.tipo !== filters.tipo) return false;
        if (filters?.estado && u.estado !== filters.estado) return false;
        if (filters?.codigo_qr && u.codigo_qr.toUpperCase() !== filters.codigo_qr.toUpperCase())
          return false;
        if (filters?.bodega_id) {
          const lote = this.lotesIngreso.find((l) => l.id === u.lote_id);
          const vino = lote ? this.catalogoVinos.find((v) => v.id === lote.vino_id) : null;
          if (!vino || vino.bodega_id !== filters.bodega_id) return false;
        }
        return true;
      })
      .map((u) => ({ ...u, version: u.version ?? 1 }));
  }

  async findUnidadById(id: string): Promise<UnidadStock | null> {
    const found = this.unidades.find((u) => u.id === id);
    return found ? { ...found, version: found.version ?? 1 } : null;
  }

  async insertUnidades(unidades: UnidadStock[]): Promise<UnidadStock[]> {
    const copies = unidades.map((u) => ({ ...u, version: u.version ?? 1 }));
    this.unidades.push(...copies);
    return copies.map((u) => ({ ...u }));
  }

  async updateUnidadEstadoCAS(
    id: string,
    nuevoEstado: EstadoUnidadStock,
    expectedVersion: number
  ): Promise<UnidadStock | null> {
    const unidad = this.unidades.find((u) => u.id === id);
    if (!unidad || (unidad.version ?? 1) !== expectedVersion) {
      return null;
    }
    unidad.estado = nuevoEstado;
    unidad.version = expectedVersion + 1;
    return { ...unidad };
  }

  async bulkUpdateUnidadesEstado(
    unitIds: string[],
    nuevoEstado: EstadoUnidadStock
  ): Promise<void> {
    const set = new Set(unitIds);
    for (const u of this.unidades) {
      if (set.has(u.id)) {
        u.estado = nuevoEstado;
        u.version = (u.version ?? 1) + 1;
      }
    }
  }

  // ---- RackSubmarino ----
  async listRacks(includeInactive = false): Promise<RackSubmarino[]> {
    return this.racks
      .filter((r) => includeInactive || r.activo !== false)
      .map((r) => ({
        ...r,
        activo: r.activo !== false,
        desactivado_en: r.desactivado_en ?? null,
        version: r.version ?? 1,
      }));
  }

  async findRackById(id: string): Promise<RackSubmarino | null> {
    const found = this.racks.find((r) => r.id === id);
    return found
      ? {
          ...found,
          activo: found.activo !== false,
          desactivado_en: found.desactivado_en ?? null,
          version: found.version ?? 1,
        }
      : null;
  }

  async findRackByCodigo(codigoRack: string): Promise<RackSubmarino | null> {
    const clean = codigoRack.trim().toUpperCase();
    const found = this.racks.find((r) => r.codigo_rack.toUpperCase() === clean);
    return found
      ? {
          ...found,
          activo: found.activo !== false,
          desactivado_en: found.desactivado_en ?? null,
          version: found.version ?? 1,
        }
      : null;
  }

  async insertRack(rack: RackSubmarino): Promise<RackSubmarino> {
    if (this.racks.some((r) => r.codigo_rack.toUpperCase() === rack.codigo_rack.toUpperCase())) {
      throw new ConflictException(`Ya existe un rack con código "${rack.codigo_rack}".`);
    }
    const copy: RackSubmarino = {
      ...rack,
      activo: rack.activo !== false,
      desactivado_en: rack.desactivado_en ?? null,
      version: rack.version ?? 1,
    };
    this.racks.push(copy);
    return { ...copy };
  }

  async updateRackCAS(
    id: string,
    expectedVersion: number,
    patch: RackUpdatePatch
  ): Promise<RackSubmarino | null> {
    const rack = this.racks.find((r) => r.id === id);
    if (!rack || (rack.version ?? 1) !== expectedVersion) {
      return null;
    }
    if (
      patch.codigo_rack !== undefined &&
      this.racks.some(
        (r) => r.id !== id && r.codigo_rack.toUpperCase() === patch.codigo_rack!.toUpperCase()
      )
    ) {
      throw new ConflictException(`Ya existe otro rack con código "${patch.codigo_rack}".`);
    }
    if (patch.codigo_rack !== undefined) rack.codigo_rack = patch.codigo_rack;
    if (patch.nombre !== undefined) rack.nombre = patch.nombre;
    if (patch.capacidad_maxima !== undefined) rack.capacidad_maxima = patch.capacidad_maxima;
    if (patch.estado !== undefined) rack.estado = patch.estado;
    if (patch.activo !== undefined) rack.activo = patch.activo;
    if (patch.desactivado_en !== undefined) rack.desactivado_en = patch.desactivado_en;
    rack.version = expectedVersion + 1;
    return {
      ...rack,
      activo: rack.activo !== false,
      desactivado_en: rack.desactivado_en ?? null,
    };
  }

  async syncRackStatusSilent(id: string, estado: EstadoRackSubmarino): Promise<void> {
    const rack = this.racks.find((r) => r.id === id);
    if (rack) rack.estado = estado;
  }

  // ---- RegistroInmersion ----
  async listActiveLoadedItemsByRackIds(
    rackIds: string[]
  ): Promise<Map<string, RackLoadedUnitRow[]>> {
    const result = new Map<string, RackLoadedUnitRow[]>();
    for (const id of rackIds) result.set(id, []);
    const rackSet = new Set(rackIds);

    for (const reg of this.registros) {
      if (!rackSet.has(reg.rack_id) || reg.anulado_en || reg.fecha_extraccion_real) continue;
      const unidad = this.unidades.find((u) => u.id === reg.unidad_id);
      if (!unidad) continue;
      const lote = this.lotesIngreso.find((l) => l.id === unidad.lote_id);
      const vino = lote ? this.catalogoVinos.find((v) => v.id === lote.vino_id) ?? null : null;
      result.get(reg.rack_id)?.push({
        unidad: { ...unidad, version: unidad.version ?? 1 },
        registro: { ...reg },
        vino: vino ? { ...vino } : null,
      });
    }
    return result;
  }

  async findActiveRegistroByUnidadId(unidadId: string): Promise<RegistroInmersion | null> {
    const found = this.registros.find(
      (r) => r.unidad_id === unidadId && !r.anulado_en && !r.fecha_extraccion_real
    );
    return found ? { ...found } : null;
  }

  async listActiveRegistrosByRackId(rackId: string): Promise<RegistroInmersion[]> {
    return this.registros
      .filter((r) => r.rack_id === rackId && !r.anulado_en && !r.fecha_extraccion_real)
      .map((r) => ({ ...r }));
  }

  async listRegistrosNoAnulados(): Promise<RegistroInmersion[]> {
    return this.registros.filter((r) => !r.anulado_en).map((r) => ({ ...r }));
  }

  async insertRegistroInmersion(registro: RegistroInmersion): Promise<RegistroInmersion> {
    const copy = { ...registro };
    this.registros.push(copy);
    return { ...copy };
  }

  async annulActiveRegistro(
    rackId: string,
    unidadId: string
  ): Promise<RegistroInmersion | null> {
    const active = this.registros.find(
      (r) =>
        r.rack_id === rackId &&
        r.unidad_id === unidadId &&
        !r.anulado_en &&
        !r.fecha_extraccion_real
    );
    if (!active) return null;
    active.anulado_en = new Date().toISOString();
    return { ...active };
  }

  async updateActiveRegistrosForSeal(
    rackId: string,
    fechaInmersion: string,
    fechaExtraccionEstimada: string,
    operarioId: string
  ): Promise<void> {
    for (const reg of this.registros) {
      if (reg.rack_id === rackId && !reg.anulado_en && !reg.fecha_extraccion_real) {
        reg.fecha_inmersion = fechaInmersion;
        reg.fecha_extraccion_estimada = fechaExtraccionEstimada;
        reg.operario_id = operarioId;
      }
    }
  }

  async closeActiveRegistrosExtraction(
    rackId: string,
    fechaExtraccionReal: string
  ): Promise<void> {
    for (const reg of this.registros) {
      if (reg.rack_id === rackId && !reg.anulado_en && !reg.fecha_extraccion_real) {
        reg.fecha_extraccion_real = fechaExtraccionReal;
      }
    }
  }

  // ---- Sync & Auditoría ----
  async findProcessedSyncOp(clientOpId: string): Promise<SyncOperacionResult | null> {
    const found = this.processedSyncOps.get(clientOpId);
    return found ? { ...found } : null;
  }

  async saveProcessedSyncOp(
    op: SyncOperacionInput,
    result: SyncOperacionResult
  ): Promise<void> {
    this.processedSyncOps.set(op.client_op_id, { ...result });
  }

  async appendAudit(entry: AuditEntryInput): Promise<void> {
    this.auditoria.unshift({
      id: this.auditoria.length + 1,
      ...entry,
      created_at: new Date().toISOString(),
    });
  }

  async getAuditoria(
    limit = 50,
    operarioId?: string
  ): Promise<{
    transiciones: AuditoriaTransicion[];
    registros: RegistroInmersion[];
  }> {
    const q = operarioId?.trim().toLowerCase();
    const transiciones = q
      ? this.auditoria.filter((a) => a.operario_id.toLowerCase().includes(q))
      : this.auditoria;
    const registros = q
      ? this.registros.filter((r) => r.operario_id.toLowerCase().includes(q))
      : this.registros;

    return {
      transiciones: transiciones.slice(0, limit),
      registros: registros.slice(0, limit),
    };
  }

  // ---- Usuarios ----
  async listUsers(): Promise<UsuarioSistemaPublico[]> {
    return this.usuarios.map((u) => this.toPublicUser(u));
  }

  async findUserById(id: string): Promise<UsuarioSistemaPublico | null> {
    const found = this.usuarios.find((u) => u.id === id);
    return found ? this.toPublicUser(found) : null;
  }

  async findUserByUsername(username: string): Promise<UsuarioSistemaRecord | null> {
    const clean = username.trim().toLowerCase();
    const found = this.usuarios.find((u) => u.username === clean);
    return found ? { ...found } : null;
  }

  async insertUser(user: UsuarioSistemaRecord): Promise<UsuarioSistemaPublico> {
    if (this.usuarios.some((u) => u.username === user.username)) {
      throw new ConflictException(`El usuario "${user.username}" ya existe.`);
    }
    if (this.usuarios.some((u) => u.codigo_operario === user.codigo_operario)) {
      throw new ConflictException(`El código de operario "${user.codigo_operario}" ya está en uso.`);
    }
    if (
      user.external_subject_id &&
      this.usuarios.some((u) => u.external_subject_id === user.external_subject_id)
    ) {
      throw new ConflictException("El external_subject_id ya está asignado a otro usuario.");
    }
    const copy = { ...user };
    this.usuarios.push(copy);
    return this.toPublicUser(copy);
  }

  async updateUserFields(
    userId: string,
    patch: UpdateUserPatch
  ): Promise<UsuarioSistemaPublico> {
    const user = this.usuarios.find((u) => u.id === userId);
    if (!user) throw new NotFoundException(`Usuario ${userId} no encontrado.`);

    if (patch.nombre_completo !== undefined) user.nombre_completo = patch.nombre_completo;
    if (patch.rol !== undefined) user.rol = patch.rol;
    if (patch.activo !== undefined) user.activo = patch.activo;
    if (patch.desactivado_en !== undefined) user.desactivado_en = patch.desactivado_en;
    if (patch.password_hash !== undefined) user.password_hash = patch.password_hash;
    if (patch.debe_cambiar_password !== undefined) {
      user.debe_cambiar_password = patch.debe_cambiar_password;
    }
    if (patch.external_subject_id !== undefined) {
      user.external_subject_id = patch.external_subject_id;
    }
    return this.toPublicUser(user);
  }

  async recordUserLogin(userId: string): Promise<UsuarioSistemaPublico> {
    const user = this.usuarios.find((u) => u.id === userId);
    if (!user) throw new NotFoundException(`Usuario ${userId} no encontrado.`);
    user.ultimo_acceso = new Date().toISOString();
    return this.toPublicUser(user);
  }
}
