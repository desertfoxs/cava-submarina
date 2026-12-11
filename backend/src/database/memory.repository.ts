import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AuditoriaTransicion,
  Bodega,
  CatalogoVino,
  CavaMonitorItem,
  EstadoUnidadStock,
  LoteIngreso,
  RackConCapacidad,
  RackSubmarino,
  RegistroInmersion,
  SistemaSnapshot,
  SyncOperacionInput,
  SyncOperacionResult,
  UnidadStock,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../domain/entities";
import {
  addMonthsIso,
  canTransitionUnidadEstado,
  computeSemaforoCapacidad,
} from "../domain/state-machine";
import type {
  AssignUnidadInput,
  CavaRepository,
  CreateBodegaInput,
  CreateCatalogoVinoInput,
  CreateLoteConUnidadesInput,
  CreateRackInput,
  CreateUserInput,
  ExtractRackInput,
  SealRackInput,
  UnidadFilters,
  UpdateRackInput,
  UpdateUserInput,
} from "./repository.interface";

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
  private seq = 100;

  constructor() {
    this.seed();
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  private logAudit(
    entidad: string,
    entidad_id: string,
    estado_anterior: string | null,
    estado_nuevo: string,
    operario_id: string,
    detalle: string
  ): void {
    this.auditoria.unshift({
      id: this.auditoria.length + 1,
      entidad,
      entidad_id,
      estado_anterior,
      estado_nuevo,
      operario_id,
      detalle,
      created_at: new Date().toISOString(),
    });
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
      { id: "RCK-01", codigo_rack: "RACK-A01", nombre: "Jaula Inox A01 — Estiba Principal", capacidad_maxima: 36, estado: "DISPONIBLE" },
      { id: "RCK-02", codigo_rack: "RACK-A02", nombre: "Jaula Inox A02 — Estiba Reserva", capacidad_maxima: 48, estado: "DISPONIBLE" },
      { id: "RCK-03", codigo_rack: "RACK-B01", nombre: "Jaula Modular B01 — Alta Capacidad", capacidad_maxima: 60, estado: "DISPONIBLE" },
      { id: "RCK-04", codigo_rack: "RACK-B02", nombre: "Jaula Inox B02 — Lote Piloto", capacidad_maxima: 24, estado: "SUMERGIDO" },
    ];

    this.unidades = [
      { id: "UNI-01", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-001", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-02", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-002", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-03", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C06-003", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
      { id: "UNI-04", lote_id: "LOT-2026-02", codigo_qr: "QR-CAT-21-C06-004", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
      { id: "UNI-05", lote_id: "LOT-2026-02", codigo_qr: "QR-CAT-21-B01-005", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-06", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-C12-006", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-07", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-C06-007", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
      { id: "UNI-08", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-B01-008", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-09", lote_id: "LOT-2026-03", codigo_qr: "QR-ZUC-22-B01-009", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-10", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-010", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-11", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-011", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-12", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-012", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-13", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-C12-013", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-14", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-B01-014", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-15", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-B01-015", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-16", lote_id: "LOT-2026-05", codigo_qr: "QR-LUI-23-C06-016", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
      { id: "UNI-17", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-C12-017", tipo: "CAJA", cantidad_botellas: 12, estado: "LISTO_INMERSION" },
      { id: "UNI-18", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-C06-018", tipo: "CAJA", cantidad_botellas: 6, estado: "LISTO_INMERSION" },
      { id: "UNI-19", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-B01-019", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-20", lote_id: "LOT-2026-06", codigo_qr: "QR-SAL-22-B01-020", tipo: "BOTELLA", cantidad_botellas: 1, estado: "LISTO_INMERSION" },
      { id: "UNI-21", lote_id: "LOT-2026-01", codigo_qr: "QR-CAT-22-C12-021", tipo: "CAJA", cantidad_botellas: 12, estado: "SUMERGIDO" },
      { id: "UNI-22", lote_id: "LOT-2026-04", codigo_qr: "QR-LUI-21-C12-022", tipo: "CAJA", cantidad_botellas: 12, estado: "SUMERGIDO" },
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

    this.logAudit("rack_submarino", "RCK-04", "LLENO", "SUMERGIDO", "OP-MUE-02 (R. Pereyra)", "Lote piloto fondeado");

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

  private activeRegistrosByRack(rackId: string): RegistroInmersion[] {
    return this.registros.filter(
      (r) => r.rack_id === rackId && !r.anulado_en && !r.fecha_extraccion_real
    );
  }

  private buildRackConCapacidad(rack: RackSubmarino): RackConCapacidad {
    const activeRegs = this.activeRegistrosByRack(rack.id);
    const unidades = activeRegs
      .map((registro) => {
        const unidad = this.unidades.find((u) => u.id === registro.unidad_id);
        if (!unidad) return null;
        const lote = this.lotesIngreso.find((l) => l.id === unidad.lote_id);
        const vino = lote ? this.catalogoVinos.find((v) => v.id === lote.vino_id) ?? null : null;
        return { unidad, registro, vino };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const ocupado = unidades.reduce((sum, item) => sum + item.unidad.cantidad_botellas, 0);
    const cajas_cargadas = unidades.filter((item) => item.unidad.tipo === "CAJA").length;
    const botellas_sueltas = unidades.filter((item) => item.unidad.tipo === "BOTELLA").length;
    const { porcentaje, semaforo } = computeSemaforoCapacidad(
      rack.estado,
      ocupado,
      rack.capacidad_maxima
    );
    const fecha_fondeo =
      rack.estado === "SUMERGIDO" && unidades.length > 0
        ? unidades[0].registro.fecha_inmersion
        : null;

    return {
      ...rack,
      ocupado,
      porcentaje,
      semaforo,
      cajas_cargadas,
      botellas_sueltas,
      fecha_fondeo,
      unidades,
    };
  }

  private refreshRackStatus(rack: RackSubmarino): void {
    if (rack.estado === "SUMERGIDO" || rack.estado === "EN_MANTENIMIENTO") return;
    const metrics = this.buildRackConCapacidad(rack);
    const nextEstado = metrics.ocupado >= rack.capacidad_maxima ? "LLENO" : "DISPONIBLE";
    if (rack.estado !== nextEstado) {
      const prev = rack.estado;
      rack.estado = nextEstado;
      this.logAudit("rack_submarino", rack.id, prev, nextEstado, "SISTEMA", "Recálculo de capacidad");
    }
  }

  async listBodegas(): Promise<Bodega[]> {
    return [...this.bodegas];
  }

  async createBodega(input: CreateBodegaInput): Promise<Bodega> {
    const dup = this.bodegas.find(
      (b) => b.nombre.toLowerCase() === input.nombre.trim().toLowerCase()
    );
    if (dup) throw new ConflictException(`Ya existe una bodega llamada "${input.nombre}".`);
    const bodega: Bodega = {
      id: this.nextId("BOD"),
      nombre: input.nombre.trim(),
      region: input.region.trim(),
      contacto: input.contacto.trim(),
    };
    this.bodegas.push(bodega);
    return bodega;
  }

  async listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]> {
    if (!bodegaId) return [...this.catalogoVinos];
    return this.catalogoVinos.filter((v) => v.bodega_id === bodegaId);
  }

  async createCatalogoVino(input: CreateCatalogoVinoInput): Promise<CatalogoVino> {
    const bodega = this.bodegas.find((b) => b.id === input.bodega_id);
    if (!bodega) throw new NotFoundException(`Bodega ${input.bodega_id} no encontrada.`);
    const vino: CatalogoVino = {
      id: this.nextId("VIN"),
      bodega_id: input.bodega_id,
      etiqueta: input.etiqueta.trim(),
      varietal: input.varietal.trim(),
      añada: input.añada,
      volumen_ml: input.volumen_ml,
    };
    this.catalogoVinos.push(vino);
    return vino;
  }

  async listLotes(): Promise<LoteIngreso[]> {
    return [...this.lotesIngreso];
  }

  async createLoteConUnidades(
    input: CreateLoteConUnidadesInput
  ): Promise<{ lote: LoteIngreso; unidades: UnidadStock[] }> {
    const vino = this.catalogoVinos.find((v) => v.id === input.vino_id);
    if (!vino) throw new NotFoundException(`CatalogoVino ${input.vino_id} no encontrado.`);
    const bodega = this.bodegas.find((b) => b.id === vino.bodega_id);
    const prefixBod = (bodega?.nombre ?? "VIN")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase();
    const yearShort = String(vino.añada).slice(-2);

    const lote: LoteIngreso = {
      id: this.nextId("LOT-2026"),
      vino_id: input.vino_id,
      fecha_ingreso: new Date().toISOString(),
      remito: input.remito.trim(),
      observaciones: (input.observaciones ?? "").trim(),
    };
    this.lotesIngreso.push(lote);

    const estadoInicial: EstadoUnidadStock = input.marcar_listo_inmersion
      ? "LISTO_INMERSION"
      : "EN_DEPOSITO";

    const creadas: UnidadStock[] = [];
    for (const item of input.unidades) {
      if (item.tipo === "BOTELLA" && item.cantidad_botellas !== 1) {
        throw new BadRequestException("Una unidad de tipo BOTELLA debe tener cantidad_botellas = 1.");
      }
      if (item.tipo === "CAJA" && item.cantidad_botellas < 2) {
        throw new BadRequestException("Una unidad de tipo CAJA debe tener al menos 2 botellas.");
      }
      const fmt = item.tipo === "CAJA" ? `C${String(item.cantidad_botellas).padStart(2, "0")}` : "B01";
      for (let i = 0; i < item.cantidad_unidades; i += 1) {
        const uid = this.nextId("UNI");
        const num = uid.split("-")[1];
        const unidad: UnidadStock = {
          id: uid,
          lote_id: lote.id,
          codigo_qr: `QR-${prefixBod}-${yearShort}-${fmt}-${num}`,
          tipo: item.tipo,
          cantidad_botellas: item.cantidad_botellas,
          estado: estadoInicial,
        };
        this.unidades.push(unidad);
        creadas.push(unidad);
        this.logAudit(
          "unidad_stock",
          unidad.id,
          null,
          estadoInicial,
          input.operario_id,
          `Ingreso lote ${lote.id} (${lote.remito})`
        );
      }
    }

    return { lote, unidades: creadas };
  }

  async listUnidades(filters?: UnidadFilters): Promise<UnidadStock[]> {
    return this.unidades.filter((u) => {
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
    });
  }

  async transitionUnidadEstado(
    unidadId: string,
    nuevoEstado: EstadoUnidadStock,
    operarioId: string,
    detalle = "Transición manual"
  ): Promise<UnidadStock> {
    const unidad = this.unidades.find((u) => u.id === unidadId);
    if (!unidad) throw new NotFoundException(`UnidadStock ${unidadId} no encontrada.`);
    if (!canTransitionUnidadEstado(unidad.estado, nuevoEstado)) {
      throw new ConflictException(
        `Transición inválida para ${unidad.codigo_qr}: ${unidad.estado} -> ${nuevoEstado}.`
      );
    }
    const anterior = unidad.estado;
    unidad.estado = nuevoEstado;
    this.logAudit("unidad_stock", unidad.id, anterior, nuevoEstado, operarioId, detalle);
    return unidad;
  }

  async listRacksConCapacidad(includeInactive = false): Promise<RackConCapacidad[]> {
    const filtered = includeInactive
      ? this.racks
      : this.racks.filter((r) => r.activo !== false);
    return filtered.map((r) => this.buildRackConCapacidad({ ...r, activo: r.activo !== false, desactivado_en: r.desactivado_en ?? null }));
  }

  async getRackConCapacidad(rackId: string): Promise<RackConCapacidad> {
    const rack = this.racks.find((r) => r.id === rackId);
    if (!rack) throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
    return this.buildRackConCapacidad({
      ...rack,
      activo: rack.activo !== false,
      desactivado_en: rack.desactivado_en ?? null,
    });
  }

  async createRack(
    input: CreateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad> {
    const cleanCode = input.codigo_rack.trim().toUpperCase();
    const cleanName = input.nombre.trim();
    if (!cleanCode || !cleanName) {
      throw new BadRequestException("codigo_rack y nombre son obligatorios.");
    }
    if (input.capacidad_maxima <= 0) {
      throw new BadRequestException("capacidad_maxima debe ser mayor a 0.");
    }
    if (this.racks.some((r) => r.codigo_rack.toUpperCase() === cleanCode)) {
      throw new ConflictException(`Ya existe un rack con código "${cleanCode}".`);
    }

    const nuevo: RackSubmarino = {
      id: this.nextId("RCK"),
      codigo_rack: cleanCode,
      nombre: cleanName,
      capacidad_maxima: input.capacidad_maxima,
      estado: input.estado ?? "DISPONIBLE",
      activo: true,
      desactivado_en: null,
    };
    this.racks.push(nuevo);
    this.logAudit(
      "rack_submarino",
      nuevo.id,
      null,
      `${nuevo.estado}:ACTIVO`,
      actorOperarioId,
      `Alta Rack ${nuevo.codigo_rack} (${nuevo.capacidad_maxima} bot.)`
    );
    return this.buildRackConCapacidad(nuevo);
  }

  async updateRack(
    rackId: string,
    input: UpdateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad> {
    const rack = this.racks.find((r) => r.id === rackId);
    if (!rack) throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
    if (rack.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} está SUMERGIDO y no puede modificarse ni darse de baja.`
      );
    }

    const metrics = this.buildRackConCapacidad(rack);
    if (input.activo === false && metrics.ocupado > 0) {
      throw new ConflictException(
        `No se puede dar de baja ${rack.codigo_rack} mientras tiene ${metrics.ocupado} botellas cargadas en muelle.`
      );
    }
    if (input.capacidad_maxima !== undefined) {
      if (input.capacidad_maxima <= 0) {
        throw new BadRequestException("capacidad_maxima debe ser mayor a 0.");
      }
      if (input.capacidad_maxima < metrics.ocupado) {
        throw new BadRequestException(
          `No podés reducir la capacidad a ${input.capacidad_maxima} bot. porque el rack ya tiene ${metrics.ocupado} bot. cargadas.`
        );
      }
    }
    if (input.codigo_rack !== undefined) {
      const cleanCode = input.codigo_rack.trim().toUpperCase();
      if (
        this.racks.some(
          (r) => r.id !== rack.id && r.codigo_rack.toUpperCase() === cleanCode
        )
      ) {
        throw new ConflictException(`Ya existe otro rack con código "${cleanCode}".`);
      }
      rack.codigo_rack = cleanCode;
    }

    const prevSummary = `${rack.estado}:${rack.activo !== false ? "ACTIVO" : "BAJA"}`;
    if (input.nombre !== undefined) rack.nombre = input.nombre.trim();
    if (input.capacidad_maxima !== undefined) rack.capacidad_maxima = input.capacidad_maxima;
    if (input.activo !== undefined) {
      rack.activo = input.activo;
      rack.desactivado_en = input.activo ? null : new Date().toISOString();
    }

    this.refreshRackStatus(rack);
    const nextSummary = `${rack.estado}:${rack.activo !== false ? "ACTIVO" : "BAJA"}`;
    this.logAudit(
      "rack_submarino",
      rack.id,
      prevSummary,
      nextSummary,
      actorOperarioId,
      `ABM Rack ${rack.codigo_rack} (cap. ${rack.capacidad_maxima} bot.)`
    );

    return this.buildRackConCapacidad({
      ...rack,
      activo: rack.activo !== false,
      desactivado_en: rack.desactivado_en ?? null,
    });
  }

  async assignUnidadToRack(
    input: AssignUnidadInput
  ): Promise<{ registro: RegistroInmersion; rack: RackConCapacidad }> {
    const rack = this.racks.find((r) => r.id === input.rack_id);
    if (!rack) throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
    if (rack.activo === false) {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} está dado de baja y no admite asignaciones.`
      );
    }
    const unidad = this.unidades.find((u) => u.id === input.unidad_id);
    if (!unidad) throw new NotFoundException(`UnidadStock ${input.unidad_id} no encontrada.`);

    if (rack.estado === "SUMERGIDO" || rack.estado === "EN_MANTENIMIENTO") {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} está ${rack.estado} y no admite nuevas asignaciones.`
      );
    }
    if (unidad.estado !== "LISTO_INMERSION") {
      throw new ConflictException(
        `La unidad ${unidad.codigo_qr} está en estado ${unidad.estado}; debe estar LISTO_INMERSION.`
      );
    }

    const activeReg = this.registros.find(
      (r) => r.unidad_id === unidad.id && !r.anulado_en && !r.fecha_extraccion_real
    );
    if (activeReg) {
      throw new ConflictException(
        `La unidad ${unidad.codigo_qr} ya está asignada al rack ${activeReg.rack_id}.`
      );
    }

    const current = this.buildRackConCapacidad(rack);
    const libres = rack.capacidad_maxima - current.ocupado;
    if (unidad.cantidad_botellas > libres) {
      throw new BadRequestException(
        `Capacidad insuficiente en ${rack.codigo_rack}: quedan ${libres} bot. libres y la unidad requiere ${unidad.cantidad_botellas}.`
      );
    }

    const fechaInmersion = input.fecha_inmersion ?? new Date().toISOString();
    const meses = input.meses_crianza ?? 6;
    const registro: RegistroInmersion = {
      id: this.nextId("REG"),
      unidad_id: unidad.id,
      rack_id: rack.id,
      fecha_inmersion: fechaInmersion,
      fecha_extraccion_estimada: addMonthsIso(fechaInmersion, meses),
      fecha_extraccion_real: null,
      operario_id: input.operario_id,
      anulado_en: null,
    };

    this.registros.push(registro);
    this.refreshRackStatus(rack);
    this.logAudit(
      "registro_inmersion",
      registro.id,
      null,
      "ASIGNADO_EN_MUELLE",
      input.operario_id,
      `${unidad.codigo_qr} -> ${rack.codigo_rack}`
    );

    return { registro, rack: this.buildRackConCapacidad(rack) };
  }

  async unassignUnidadFromRack(
    rackId: string,
    unidadId: string,
    operarioId: string
  ): Promise<{ rack: RackConCapacidad }> {
    const rack = this.racks.find((r) => r.id === rackId);
    if (!rack) throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
    if (rack.activo === false) {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} está dado de baja. Reactivalo desde Gestión de Racks (ADMIN).`
      );
    }
    if (rack.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} ya está SUMERGIDO y sellado. No se permiten modificaciones.`
      );
    }

    const activeReg = this.registros.find(
      (r) => r.rack_id === rackId && r.unidad_id === unidadId && !r.anulado_en && !r.fecha_extraccion_real
    );
    if (!activeReg) {
      throw new NotFoundException(
        `No existe asignación activa de la unidad ${unidadId} en el rack ${rackId}.`
      );
    }

    // Baja lógica (sin borrado físico)
    activeReg.anulado_en = new Date().toISOString();
    this.refreshRackStatus(rack);
    this.logAudit(
      "registro_inmersion",
      activeReg.id,
      "ASIGNADO_EN_MUELLE",
      "ANULADO_EN_MUELLE",
      operarioId,
      `Unidad ${unidadId} retirada de ${rack.codigo_rack} antes del sellado`
    );

    return { rack: this.buildRackConCapacidad(rack) };
  }

  async sealRack(input: SealRackInput): Promise<{
    rack: RackConCapacidad;
    unidades_selladas: number;
    fecha_fondeo: string;
  }> {
    const rack = this.racks.find((r) => r.id === input.rack_id);
    if (!rack) throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
    if (rack.estado === "SUMERGIDO") {
      throw new ConflictException(`El rack ${rack.codigo_rack} ya se encuentra SUMERGIDO.`);
    }
    if (rack.estado === "EN_MANTENIMIENTO") {
      throw new ConflictException(`El rack ${rack.codigo_rack} está EN_MANTENIMIENTO.`);
    }

    const activeRegs = this.activeRegistrosByRack(rack.id);
    if (activeRegs.length === 0) {
      throw new BadRequestException(
        `No se puede sellar ${rack.codigo_rack}: debe tener al menos una unidad cargada.`
      );
    }

    const fechaFondeo = input.fecha_inmersion ?? new Date().toISOString();
    const fechaEstimada = addMonthsIso(fechaFondeo, input.meses_crianza);
    const prevRackEstado = rack.estado;
    rack.estado = "SUMERGIDO";
    this.logAudit(
      "rack_submarino",
      rack.id,
      prevRackEstado,
      "SUMERGIDO",
      input.operario_id,
      `Sellado oficial con ${activeRegs.length} unidades`
    );

    for (const reg of activeRegs) {
      reg.fecha_inmersion = fechaFondeo;
      reg.fecha_extraccion_estimada = fechaEstimada;
      reg.operario_id = input.operario_id;
      const unidad = this.unidades.find((u) => u.id === reg.unidad_id);
      if (unidad && unidad.estado !== "SUMERGIDO") {
        const prevUnitEstado = unidad.estado;
        unidad.estado = "SUMERGIDO";
        this.logAudit(
          "unidad_stock",
          unidad.id,
          prevUnitEstado,
          "SUMERGIDO",
          input.operario_id,
          `Sellado en ${rack.codigo_rack}`
        );
      }
    }

    return {
      rack: this.buildRackConCapacidad(rack),
      unidades_selladas: activeRegs.length,
      fecha_fondeo: fechaFondeo,
    };
  }

  async updateRackEstado(
    rackId: string,
    estado: "DISPONIBLE" | "EN_MANTENIMIENTO",
    operarioId: string,
    detalle?: string
  ): Promise<RackConCapacidad> {
    const rack = this.racks.find((r) => r.id === rackId);
    if (!rack) throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
    if (rack.activo === false) {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} está dado de baja. Reactivalo desde Gestión de Racks (ADMIN).`
      );
    }
    if (rack.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${rack.codigo_rack} está SUMERGIDO y no puede cambiar de estado directamente.`
      );
    }
    const activeRegs = this.activeRegistrosByRack(rack.id);
    if (estado === "EN_MANTENIMIENTO" && activeRegs.length > 0) {
      throw new ConflictException(
        `No se puede pasar ${rack.codigo_rack} a EN_MANTENIMIENTO mientras tiene ${activeRegs.length} unidades cargadas.`
      );
    }

    const prevEstado = rack.estado;
    rack.estado = estado;
    if (estado === "DISPONIBLE") {
      this.refreshRackStatus(rack);
    }
    this.logAudit(
      "rack_submarino",
      rack.id,
      prevEstado,
      rack.estado,
      operarioId,
      detalle ??
        (estado === "DISPONIBLE"
          ? `Rack ${rack.codigo_rack} habilitado tras mantenimiento`
          : `Rack ${rack.codigo_rack} enviado a mantenimiento`)
    );

    return this.buildRackConCapacidad(rack);
  }

  async getCavaMonitor(): Promise<CavaMonitorItem[]> {
    const nowMs = Date.now();
    const submergedRacks = this.racks.filter((r) => r.estado === "SUMERGIDO");

    return submergedRacks.map((rack) => {
      const metrics = this.buildRackConCapacidad(rack);
      const firstReg = metrics.unidades[0]?.registro;
      const fechaInm = firstReg?.fecha_inmersion ?? new Date().toISOString();
      const fechaEst = firstReg?.fecha_extraccion_estimada ?? addMonthsIso(fechaInm, 6);

      const diasBajoAgua = Math.max(
        0,
        Math.floor((nowMs - new Date(fechaInm).getTime()) / (1000 * 60 * 60 * 24))
      );
      const diasRestantes = Math.ceil(
        (new Date(fechaEst).getTime() - nowMs) / (1000 * 60 * 60 * 24)
      );

      const alerta_extraccion =
        diasRestantes <= 0
          ? "LISTA_PARA_EXTRACCION"
          : diasRestantes <= 15
            ? "PROXIMA_EXTRACCION"
            : "EN_CURSO";

      return {
        rack,
        ocupado: metrics.ocupado,
        cantidad_unidades: metrics.unidades.length,
        fecha_inmersion: fechaInm,
        fecha_extraccion_estimada: fechaEst,
        dias_bajo_agua: diasBajoAgua,
        dias_restantes: diasRestantes,
        alerta_extraccion,
      };
    });
  }

  async extractRack(input: ExtractRackInput): Promise<{
    rack: RackSubmarino;
    extraidas: number;
    en_revision: number;
    mermas: number;
    revinculadas: number;
    fecha_extraccion_real: string;
  }> {
    const rack = this.racks.find((r) => r.id === input.rack_id);
    if (!rack) throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
    if (rack.estado !== "SUMERGIDO") {
      throw new ConflictException(`El rack ${rack.codigo_rack} no está SUMERGIDO.`);
    }

    const activeRegs = this.activeRegistrosByRack(rack.id);
    const resultsByUnit = new Map(
      input.resultados_unidades.map((item) => [item.unidad_id, item])
    );
    const defaultEstado: "EXTRAIDO" | "LISTO_INMERSION" =
      input.tipo_extraccion === "REVISION" ? "LISTO_INMERSION" : "EXTRAIDO";

    const nowIso = new Date().toISOString();
    let extraidas = 0;
    let enRevision = 0;
    let mermas = 0;
    const revisionUnitIds: string[] = [];

    for (const reg of activeRegs) {
      const outcome = resultsByUnit.get(reg.unidad_id);
      const estadoFinal: "EXTRAIDO" | "LISTO_INMERSION" | "MERMA" =
        outcome?.estado_final ?? defaultEstado;
      reg.fecha_extraccion_real = nowIso;

      const unidad = this.unidades.find((u) => u.id === reg.unidad_id);
      if (unidad) {
        const prev = unidad.estado;
        unidad.estado = estadoFinal;
        if (estadoFinal === "EXTRAIDO") extraidas += 1;
        else if (estadoFinal === "LISTO_INMERSION") {
          enRevision += 1;
          revisionUnitIds.push(unidad.id);
        } else {
          mermas += 1;
        }
        this.logAudit(
          "unidad_stock",
          unidad.id,
          prev,
          estadoFinal,
          input.operario_id,
          outcome?.observacion ??
            (estadoFinal === "LISTO_INMERSION"
              ? `Extracción para revisión y re-inmersión desde ${rack.codigo_rack}`
              : `Extracción definitiva desde ${rack.codigo_rack}`)
        );
      }
    }

    const destinoRack = input.estado_destino_rack ?? "DISPONIBLE";
    rack.estado = destinoRack;

    // Si el rack queda DISPONIBLE, mantener las unidades en revisión vinculadas a este rack en 4.2;
    // si queda EN_MANTENIMIENTO, se desvinculan para asignarlas a otro rack.
    let revinculadas = 0;
    if (destinoRack === "DISPONIBLE" && revisionUnitIds.length > 0) {
      for (const unidadId of revisionUnitIds) {
        const newReg: RegistroInmersion = {
          id: this.nextId("REG"),
          unidad_id: unidadId,
          rack_id: rack.id,
          fecha_inmersion: nowIso,
          fecha_extraccion_estimada: addMonthsIso(nowIso, 6),
          fecha_extraccion_real: null,
          operario_id: input.operario_id,
          anulado_en: null,
        };
        this.registros.push(newReg);
        revinculadas += 1;
        this.logAudit(
          "registro_inmersion",
          newReg.id,
          null,
          "REVIN_REVISION_EN_MUELLE",
          input.operario_id,
          `Unidad ${unidadId} revinculada a ${rack.codigo_rack} tras extracción para revisión`
        );
      }
      this.refreshRackStatus(rack);
    }

    this.logAudit(
      "rack_submarino",
      rack.id,
      "SUMERGIDO",
      rack.estado,
      input.operario_id,
      `Extracción ${input.tipo_extraccion ?? "DEFINITIVA"} completada (${extraidas} comerciales, ${enRevision} revisión [${revinculadas} revinculadas], ${mermas} mermas)`
    );

    return {
      rack: { ...rack },
      extraidas,
      en_revision: enRevision,
      mermas,
      revinculadas,
      fecha_extraccion_real: nowIso,
    };
  }

  async processSyncBatch(ops: SyncOperacionInput[]): Promise<{
    results: SyncOperacionResult[];
    snapshot: SistemaSnapshot;
  }> {
    // Ordenar determinísticamente por client_timestamp (SDD Sección 5: resolución por timestamps)
    const ordered = [...ops].sort(
      (a, b) => new Date(a.client_timestamp).getTime() - new Date(b.client_timestamp).getTime()
    );
    const results: SyncOperacionResult[] = [];

    for (const op of ordered) {
      const existing = this.processedSyncOps.get(op.client_op_id);
      if (existing) {
        results.push({
          ...existing,
          resultado: "DUPLICATE_IGNORED",
          detalle: `Operación ${op.client_op_id} ya procesada previamente.`,
        });
        continue;
      }

      const serverTs = new Date().toISOString();
      let res: SyncOperacionResult;
      try {
        if (op.tipo === "ASIGNAR_UNIDAD") {
          if (!op.payload.unidad_id) throw new BadRequestException("unidad_id requerido.");
          await this.assignUnidadToRack({
            rack_id: op.payload.rack_id,
            unidad_id: op.payload.unidad_id,
            operario_id: op.operario_id,
            fecha_inmersion: op.client_timestamp,
            meses_crianza: op.payload.meses_crianza,
          });
          res = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Unidad ${op.payload.unidad_id} asignada a ${op.payload.rack_id}.`,
            server_timestamp: serverTs,
          };
        } else if (op.tipo === "DESASIGNAR_UNIDAD") {
          if (!op.payload.unidad_id) throw new BadRequestException("unidad_id requerido.");
          await this.unassignUnidadFromRack(
            op.payload.rack_id,
            op.payload.unidad_id,
            op.operario_id
          );
          res = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Unidad ${op.payload.unidad_id} retirada de ${op.payload.rack_id}.`,
            server_timestamp: serverTs,
          };
        } else {
          await this.sealRack({
            rack_id: op.payload.rack_id,
            operario_id: op.operario_id,
            meses_crianza: op.payload.meses_crianza ?? 6,
            fecha_inmersion: op.client_timestamp,
          });
          res = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Rack ${op.payload.rack_id} sellado como SUMERGIDO.`,
            server_timestamp: serverTs,
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error al aplicar operación offline";
        res = {
          client_op_id: op.client_op_id,
          resultado: err instanceof ConflictException ? "CONFLICT_RESOLVED" : "REJECTED",
          detalle: msg,
          server_timestamp: serverTs,
        };
      }

      this.processedSyncOps.set(op.client_op_id, res);
      results.push(res);
    }

    return { results, snapshot: await this.getSnapshot() };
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

  async getSnapshot(): Promise<SistemaSnapshot> {
    return {
      bodegas: await this.listBodegas(),
      catalogoVinos: await this.listCatalogoVinos(),
      lotesIngreso: await this.listLotes(),
      unidades: await this.listUnidades(),
      racks: await this.listRacksConCapacidad(),
      registrosInmersion: this.registros.filter((r) => !r.anulado_en),
      server_timestamp: new Date().toISOString(),
    };
  }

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

  async createUser(
    input: CreateUserInput,
    actorOperarioId: string
  ): Promise<UsuarioSistemaPublico> {
    const cleanUser = input.username.trim().toLowerCase();
    const cleanCode = input.codigo_operario.trim().toUpperCase();
    if (this.usuarios.some((u) => u.username === cleanUser)) {
      throw new ConflictException(`El usuario "${cleanUser}" ya existe.`);
    }
    if (this.usuarios.some((u) => u.codigo_operario === cleanCode)) {
      throw new ConflictException(`El código de operario "${cleanCode}" ya está en uso.`);
    }
    if (
      input.external_subject_id &&
      this.usuarios.some((u) => u.external_subject_id === input.external_subject_id)
    ) {
      throw new ConflictException("El external_subject_id ya está asignado a otro usuario.");
    }

    const record: UsuarioSistemaRecord = {
      id: this.nextId("USR"),
      codigo_operario: cleanCode,
      username: cleanUser,
      external_subject_id: input.external_subject_id ?? null,
      nombre_completo: input.nombre_completo.trim(),
      rol: input.rol,
      password_hash: input.password_hash,
      activo: true,
      debe_cambiar_password: false,
      ultimo_acceso: null,
      desactivado_en: null,
      created_at: new Date().toISOString(),
    };
    this.usuarios.push(record);
    this.logAudit(
      "usuario_sistema",
      record.id,
      null,
      `${record.rol}:ACTIVO`,
      actorOperarioId,
      `Alta de usuario ${record.username} (${record.codigo_operario})`
    );
    return this.toPublicUser(record);
  }

  async updateUser(
    userId: string,
    input: UpdateUserInput,
    actorOperarioId: string
  ): Promise<UsuarioSistemaPublico> {
    const user = this.usuarios.find((u) => u.id === userId);
    if (!user) {
      throw new NotFoundException(`Usuario ${userId} no encontrado.`);
    }

    const prevSummary = `${user.rol}:${user.activo ? "ACTIVO" : "INACTIVO"}`;
    if (input.nombre_completo !== undefined) user.nombre_completo = input.nombre_completo.trim();
    if (input.rol !== undefined) user.rol = input.rol;
    if (input.activo !== undefined) {
      user.activo = input.activo;
      user.desactivado_en = input.activo ? null : new Date().toISOString();
    }
    if (input.password_hash !== undefined) user.password_hash = input.password_hash;
    if (input.debe_cambiar_password !== undefined) {
      user.debe_cambiar_password = input.debe_cambiar_password;
    }
    if (input.external_subject_id !== undefined) {
      user.external_subject_id = input.external_subject_id;
    }

    const nextSummary = `${user.rol}:${user.activo ? "ACTIVO" : "INACTIVO"}`;
    this.logAudit(
      "usuario_sistema",
      user.id,
      prevSummary,
      nextSummary,
      actorOperarioId,
      `Actualización de usuario ${user.username}`
    );

    return this.toPublicUser(user);
  }

  async recordUserLogin(userId: string): Promise<UsuarioSistemaPublico> {
    const user = this.usuarios.find((u) => u.id === userId);
    if (!user) {
      throw new NotFoundException(`Usuario ${userId} no encontrado.`);
    }
    user.ultimo_acceso = new Date().toISOString();
    return this.toPublicUser(user);
  }
}
