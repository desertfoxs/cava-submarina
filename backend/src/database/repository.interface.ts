import type {
  AuditoriaTransicion,
  Bodega,
  CatalogoVino,
  EstadoRackSubmarino,
  EstadoUnidadStock,
  LoteIngreso,
  RackSubmarino,
  RegistroInmersion,
  RolUsuarioSistema,
  SyncOperacionInput,
  SyncOperacionResult,
  TipoUnidadStock,
  UnidadStock,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../domain/entities";

export const REPOSITORY_TOKEN = Symbol("CAVA_REPOSITORY");

export interface UnidadFilters {
  bodega_id?: string;
  tipo?: TipoUnidadStock;
  estado?: EstadoUnidadStock;
  codigo_qr?: string;
}

export interface RackLoadedUnitRow {
  unidad: UnidadStock;
  registro: RegistroInmersion;
  vino: CatalogoVino | null;
}

export interface RackUpdatePatch {
  codigo_rack?: string;
  nombre?: string;
  capacidad_maxima?: number;
  estado?: EstadoRackSubmarino;
  activo?: boolean;
  desactivado_en?: string | null;
}

export interface UpdateUserPatch {
  nombre_completo?: string;
  rol?: RolUsuarioSistema;
  activo?: boolean;
  desactivado_en?: string | null;
  password_hash?: string;
  debe_cambiar_password?: boolean;
  external_subject_id?: string | null;
}

export interface AuditEntryInput {
  entidad: string;
  entidad_id: string;
  estado_anterior: string | null;
  estado_nuevo: string;
  operario_id: string;
  detalle: string;
}

/**
 * Puerto de persistencia atómica ejecutable dentro o fuera de una transacción (Unit of Work).
 * No contiene lógica de negocio; las reglas viven en la capa de Services.
 */
export interface CavaTxStore {
  // Bodega / CatalogoVino / LoteIngreso
  listBodegas(): Promise<Bodega[]>;
  findBodegaById(id: string): Promise<Bodega | null>;
  findBodegaByNombre(nombre: string): Promise<Bodega | null>;
  insertBodega(bodega: Bodega): Promise<Bodega>;

  listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]>;
  findCatalogoVinoById(id: string): Promise<CatalogoVino | null>;
  insertCatalogoVino(vino: CatalogoVino): Promise<CatalogoVino>;

  listLotes(): Promise<LoteIngreso[]>;
  insertLote(lote: LoteIngreso): Promise<LoteIngreso>;

  // UnidadStock (concurrencia optimista por version)
  listUnidades(filters?: UnidadFilters): Promise<UnidadStock[]>;
  findUnidadById(id: string): Promise<UnidadStock | null>;
  insertUnidades(unidades: UnidadStock[]): Promise<UnidadStock[]>;
  updateUnidadEstadoCAS(
    id: string,
    nuevoEstado: EstadoUnidadStock,
    expectedVersion: number
  ): Promise<UnidadStock | null>;
  bulkUpdateUnidadesEstado(unitIds: string[], nuevoEstado: EstadoUnidadStock): Promise<void>;

  // RackSubmarino (concurrencia optimista por version + carga batch sin N+1)
  listRacks(includeInactive?: boolean): Promise<RackSubmarino[]>;
  findRackById(id: string): Promise<RackSubmarino | null>;
  findRackByCodigo(codigoRack: string): Promise<RackSubmarino | null>;
  insertRack(rack: RackSubmarino): Promise<RackSubmarino>;
  updateRackCAS(
    id: string,
    expectedVersion: number,
    patch: RackUpdatePatch
  ): Promise<RackSubmarino | null>;
  syncRackStatusSilent(id: string, estado: EstadoRackSubmarino): Promise<void>;

  // RegistroInmersion (inmutable, cero DELETE físico)
  listActiveLoadedItemsByRackIds(rackIds: string[]): Promise<Map<string, RackLoadedUnitRow[]>>;
  findActiveRegistroByUnidadId(unidadId: string): Promise<RegistroInmersion | null>;
  listActiveRegistrosByRackId(rackId: string): Promise<RegistroInmersion[]>;
  listRegistrosNoAnulados(): Promise<RegistroInmersion[]>;
  insertRegistroInmersion(registro: RegistroInmersion): Promise<RegistroInmersion>;
  annulActiveRegistro(rackId: string, unidadId: string): Promise<RegistroInmersion | null>;
  updateActiveRegistrosForSeal(
    rackId: string,
    fechaInmersion: string,
    fechaExtraccionEstimada: string,
    operarioId: string
  ): Promise<void>;
  closeActiveRegistrosExtraction(rackId: string, fechaExtraccionReal: string): Promise<void>;

  // Idempotencia Sync & Auditoría
  findProcessedSyncOp(clientOpId: string): Promise<SyncOperacionResult | null>;
  saveProcessedSyncOp(op: SyncOperacionInput, result: SyncOperacionResult): Promise<void>;
  appendAudit(entry: AuditEntryInput): Promise<void>;
  getAuditoria(
    limit?: number,
    operarioId?: string
  ): Promise<{
    transiciones: AuditoriaTransicion[];
    registros: RegistroInmersion[];
  }>;

  // Seguridad e Identidad (usuario_sistema)
  listUsers(): Promise<UsuarioSistemaPublico[]>;
  findUserById(id: string): Promise<UsuarioSistemaPublico | null>;
  findUserByUsername(username: string): Promise<UsuarioSistemaRecord | null>;
  insertUser(user: UsuarioSistemaRecord): Promise<UsuarioSistemaPublico>;
  updateUserFields(userId: string, patch: UpdateUserPatch): Promise<UsuarioSistemaPublico>;
  recordUserLogin(userId: string): Promise<UsuarioSistemaPublico>;
}

/**
 * Puerto principal del repositorio: extiende las operaciones de persistencia con UnitOfWork transaccional.
 */
export interface CavaRepository extends CavaTxStore {
  runInTransaction<T>(operarioId: string, work: (tx: CavaTxStore) => Promise<T>): Promise<T>;
}
