import type {
  AuditoriaTransicion,
  Bodega,
  CatalogoVino,
  CavaMonitorItem,
  EstadoRackSubmarino,
  EstadoUnidadStock,
  LoteIngreso,
  RackConCapacidad,
  RackSubmarino,
  RegistroInmersion,
  RolUsuarioSistema,
  SistemaSnapshot,
  SyncOperacionInput,
  SyncOperacionResult,
  TipoUnidadStock,
  UnidadStock,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../domain/entities";

export const REPOSITORY_TOKEN = Symbol("CAVA_REPOSITORY");

export interface CreateBodegaInput {
  nombre: string;
  region: string;
  contacto: string;
}

export interface CreateCatalogoVinoInput {
  bodega_id: string;
  etiqueta: string;
  varietal: string;
  añada: number;
  volumen_ml: number;
}

export interface CreateLoteConUnidadesInput {
  vino_id: string;
  remito: string;
  observaciones?: string;
  operario_id: string;
  marcar_listo_inmersion?: boolean;
  unidades: Array<{
    tipo: TipoUnidadStock;
    cantidad_botellas: number;
    cantidad_unidades: number;
  }>;
}

export interface UnidadFilters {
  bodega_id?: string;
  tipo?: TipoUnidadStock;
  estado?: EstadoUnidadStock;
  codigo_qr?: string;
}

export interface AssignUnidadInput {
  rack_id: string;
  unidad_id: string;
  operario_id: string;
  fecha_inmersion?: string;
  meses_crianza?: number;
}

export interface SealRackInput {
  rack_id: string;
  operario_id: string;
  meses_crianza: number;
  fecha_inmersion?: string;
}

export interface ExtractRackInput {
  rack_id: string;
  operario_id: string;
  tipo_extraccion?: "DEFINITIVA" | "REVISION";
  estado_destino_rack?: Extract<EstadoRackSubmarino, "DISPONIBLE" | "EN_MANTENIMIENTO">;
  resultados_unidades: Array<{
    unidad_id: string;
    estado_final: Extract<EstadoUnidadStock, "EXTRAIDO" | "LISTO_INMERSION" | "MERMA">;
    observacion?: string;
  }>;
}

export interface CreateUserInput {
  username: string;
  codigo_operario: string;
  nombre_completo: string;
  rol: RolUsuarioSistema;
  password_hash: string;
  external_subject_id?: string | null;
}

export interface UpdateUserInput {
  nombre_completo?: string;
  rol?: RolUsuarioSistema;
  activo?: boolean;
  password_hash?: string;
  debe_cambiar_password?: boolean;
  external_subject_id?: string | null;
}

export interface CreateRackInput {
  codigo_rack: string;
  nombre: string;
  capacidad_maxima: number;
  estado?: Extract<EstadoRackSubmarino, "DISPONIBLE" | "EN_MANTENIMIENTO">;
}

export interface UpdateRackInput {
  codigo_rack?: string;
  nombre?: string;
  capacidad_maxima?: number;
  activo?: boolean;
}

export interface CavaRepository {
  // Módulo 4.1: Recepción y Catalogación
  listBodegas(): Promise<Bodega[]>;
  createBodega(input: CreateBodegaInput): Promise<Bodega>;

  listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]>;
  createCatalogoVino(input: CreateCatalogoVinoInput): Promise<CatalogoVino>;

  listLotes(): Promise<LoteIngreso[]>;
  createLoteConUnidades(
    input: CreateLoteConUnidadesInput
  ): Promise<{ lote: LoteIngreso; unidades: UnidadStock[] }>;

  listUnidades(filters?: UnidadFilters): Promise<UnidadStock[]>;
  transitionUnidadEstado(
    unidadId: string,
    nuevoEstado: EstadoUnidadStock,
    operarioId: string,
    detalle?: string
  ): Promise<UnidadStock>;

  // Módulo 4.2: Checklist Visual de Inmersión & Mapa de Racks + ABM Racks (ADMIN)
  listRacksConCapacidad(includeInactive?: boolean): Promise<RackConCapacidad[]>;
  getRackConCapacidad(rackId: string): Promise<RackConCapacidad>;
  createRack(input: CreateRackInput, actorOperarioId: string): Promise<RackConCapacidad>;
  updateRack(
    rackId: string,
    input: UpdateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad>;
  assignUnidadToRack(input: AssignUnidadInput): Promise<{
    registro: RegistroInmersion;
    rack: RackConCapacidad;
  }>;
  unassignUnidadFromRack(
    rackId: string,
    unidadId: string,
    operarioId: string
  ): Promise<{ rack: RackConCapacidad }>;
  sealRack(input: SealRackInput): Promise<{
    rack: RackConCapacidad;
    unidades_selladas: number;
    fecha_fondeo: string;
  }>;
  updateRackEstado(
    rackId: string,
    estado: Extract<EstadoRackSubmarino, "DISPONIBLE" | "EN_MANTENIMIENTO">,
    operarioId: string,
    detalle?: string
  ): Promise<RackConCapacidad>;

  // Módulo 4.3: Monitor de Cava Submarina & Extracción
  getCavaMonitor(): Promise<CavaMonitorItem[]>;
  extractRack(input: ExtractRackInput): Promise<{
    rack: RackSubmarino;
    extraidas: number;
    en_revision: number;
    mermas: number;
    revinculadas: number;
    fecha_extraccion_real: string;
  }>;

  // Offline-First Batch Sync (SDD Sección 5)
  processSyncBatch(ops: SyncOperacionInput[]): Promise<{
    results: SyncOperacionResult[];
    snapshot: SistemaSnapshot;
  }>;

  // Auditoría y Snapshot
  getAuditoria(
    limit?: number,
    operarioId?: string
  ): Promise<{
    transiciones: AuditoriaTransicion[];
    registros: RegistroInmersion[];
  }>;
  getSnapshot(): Promise<SistemaSnapshot>;

  // Seguridad e Identidad (tabla técnica usuario_sistema)
  listUsers(): Promise<UsuarioSistemaPublico[]>;
  findUserById(id: string): Promise<UsuarioSistemaPublico | null>;
  findUserByUsername(username: string): Promise<UsuarioSistemaRecord | null>;
  createUser(input: CreateUserInput, actorOperarioId: string): Promise<UsuarioSistemaPublico>;
  updateUser(
    userId: string,
    input: UpdateUserInput,
    actorOperarioId: string
  ): Promise<UsuarioSistemaPublico>;
  recordUserLogin(userId: string): Promise<UsuarioSistemaPublico>;
}
