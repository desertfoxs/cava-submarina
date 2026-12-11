/**
 * Modelo de Dominio — SDD v1.1 (Sistema de Gestión de Inventario y Cava Submarina)
 *
 * Reglas estrictas de alcance:
 * - Exclusivamente las 6 entidades definidas en el SDD v1.1:
 *   Bodega, CatalogoVino, LoteIngreso, UnidadStock, RackSubmarino, RegistroInmersion.
 * - SIN geolocalización: no existen coordenadas GPS, mapas náuticos ni profundidad en metros.
 */

export type TipoUnidadStock = "BOTELLA" | "CAJA";

export type EstadoUnidadStock =
  | "EN_DEPOSITO"
  | "LISTO_INMERSION"
  | "SUMERGIDO"
  | "EXTRAIDO"
  | "MERMA";

export type EstadoRackSubmarino =
  | "DISPONIBLE"
  | "LLENO"
  | "SUMERGIDO"
  | "EN_MANTENIMIENTO";

export interface Bodega {
  id: string;
  nombre: string;
  region: string;
  contacto: string;
}

export interface CatalogoVino {
  id: string;
  bodega_id: string;
  etiqueta: string;
  varietal: string;
  añada: number;
  volumen_ml: number;
}

export interface LoteIngreso {
  id: string;
  vino_id: string;
  fecha_ingreso: string;
  remito: string;
  observaciones: string;
}

export interface UnidadStock {
  id: string;
  lote_id: string;
  codigo_qr: string;
  tipo: TipoUnidadStock;
  cantidad_botellas: number;
  estado: EstadoUnidadStock;
  /** Versión para control de concurrencia optimista (OCC) */
  version?: number;
}

export interface RackSubmarino {
  id: string;
  codigo_rack: string;
  nombre: string;
  /** Capacidad máxima logística expresada en botellas equivalentes */
  capacidad_maxima: number;
  estado: EstadoRackSubmarino;
  /** Baja lógica (true por defecto; nunca DELETE físico para preservar historial) */
  activo?: boolean;
  desactivado_en?: string | null;
  /** Versión para control de concurrencia optimista (OCC) */
  version?: number;
}

export interface RegistroInmersion {
  id: string;
  unidad_id: string;
  rack_id: string;
  /** Formato DD/MM/AAAA HH:mm */
  fecha_inmersion: string;
  /** Formato DD/MM/AAAA HH:mm */
  fecha_extraccion_estimada: string;
  fecha_extraccion_real: string | null;
  operario_id: string;
}

// ============================================================================
// Tipos Auxiliares de Infraestructura Offline-First y Proyecciones UI
// ============================================================================

export type TipoSyncOperacion =
  | "ASIGNAR_UNIDAD"
  | "DESASIGNAR_UNIDAD"
  | "SELLAR_INMERSION"
  | "INGRESO_LOTE"
  | "TRANSICION_UNIDAD"
  | "TRANSICION_RACK"
  | "ABM_RACK"
  | "EXTRAER_RACK";

export type EstadoSync = "PENDIENTE" | "SINCRONIZADO";

export interface SyncOperationPayload {
  rack_id?: string;
  unidad_id?: string;
  meses_crianza?: number;
  expected_rack_version?: number;
}

export interface SyncOperation {
  id: string;
  tipo: TipoSyncOperacion;
  entidad_id: string;
  /** Responsable autenticado que ejecutó la acción */
  operario_id?: string;
  /** Formato legible DD/MM/AAAA HH:mm */
  timestamp: string;
  /** Timestamp ISO para ordenamiento determinístico en el backend */
  client_timestamp?: string;
  estado_sync: EstadoSync;
  resumen: string;
  payload?: SyncOperationPayload;
}

export type CapacitySemaphore = "GREEN" | "YELLOW" | "RED" | "SUBMERGED";

export interface EnrichedUnidadStock {
  unidad: UnidadStock;
  lote: LoteIngreso;
  vino: CatalogoVino;
  bodega: Bodega;
  registro: RegistroInmersion | null;
  rackAsignado: RackSubmarino | null;
}

export interface RackLoadedItem {
  unidad: UnidadStock;
  registro: RegistroInmersion;
  vino: CatalogoVino | null;
  bodega: Bodega | null;
}

export interface RackCapacityMetrics {
  loadedItems: RackLoadedItem[];
  ocupado: number;
  cajasCount: number;
  botellasCount: number;
  porcentaje: number;
  semaphore: CapacitySemaphore;
  fechaFondeo: string | null;
  fechaExtraccionEstimada: string | null;
}

export type TipoExtraccion = "DEFINITIVA" | "REVISION";

export interface ExtractionUnitResult {
  unidad_id: string;
  estado_final: "EXTRAIDO" | "LISTO_INMERSION" | "MERMA";
  observacion?: string;
}

export interface CreateLoteRecepcionInput {
  vino_id: string;
  remito: string;
  observaciones: string;
  marcar_listo_inmersion: boolean;
  unidades: Array<{
    tipo: TipoUnidadStock;
    cantidad_botellas: number;
    cantidad_unidades: number;
  }>;
}

export interface PersistedImmersionState {
  bodegas: Bodega[];
  catalogoVinos: CatalogoVino[];
  lotesIngreso: LoteIngreso[];
  racks: RackSubmarino[];
  unidades: UnidadStock[];
  registrosInmersion: RegistroInmersion[];
  activeRackId: string | null;
  isOffline: boolean;
  soundEnabled: boolean;
  syncQueue: SyncOperation[];
  expandedRackIds: string[];
  lastSyncAt: string;
}

export interface FieldToast {
  id: string;
  kind: "success" | "warning" | "error" | "info";
  message: string;
}

// ============================================================================
// Tipos Técnicos de Seguridad, Identidad y Auditoría (RBAC + Keycloak-Ready)
// ============================================================================

export type RolUsuarioSistema = "ADMIN" | "OPERARIO" | "LECTURA";

export interface AuthUser {
  id: string;
  codigo_operario: string;
  username: string;
  external_subject_id?: string | null;
  nombre_completo: string;
  rol: RolUsuarioSistema;
  activo: boolean;
  debe_cambiar_password?: boolean;
  ultimo_acceso: string | null;
  desactivado_en?: string | null;
  created_at: string;
}

export interface AuditoriaTransicion {
  id: number;
  entidad: string;
  entidad_id: string;
  estado_anterior: string | null;
  estado_nuevo: string;
  operario_id: string;
  detalle: string;
  created_at: string;
}

export function formatOperarioLabel(user: Pick<AuthUser, "codigo_operario" | "nombre_completo">): string {
  return `${user.codigo_operario} (${user.nombre_completo})`;
}
