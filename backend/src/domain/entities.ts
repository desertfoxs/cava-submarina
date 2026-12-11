/**
 * Entidades del Modelo de Datos SDD v1.1 (Sistema de Gestión de Inventario y Cava Submarina)
 * Estricto: 6 entidades de negocio, sin atributos de geolocalización ni profundidad.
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

export type SemaforoCapacidad = "VERDE" | "AMARILLO" | "ROJO" | "SUMERGIDO";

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
  capacidad_maxima: number;
  estado: EstadoRackSubmarino;
  activo?: boolean;
  desactivado_en?: string | null;
  /** Versión para control de concurrencia optimista (OCC) */
  version?: number;
}

export interface RegistroInmersion {
  id: string;
  unidad_id: string;
  rack_id: string;
  fecha_inmersion: string;
  fecha_extraccion_estimada: string;
  fecha_extraccion_real: string | null;
  operario_id: string;
  anulado_en?: string | null;
}

// ============================================================================
// Proyecciones y Estructuras Técnicas (Auditoría e Idempotencia Offline)
// ============================================================================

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

export interface RackConCapacidad extends RackSubmarino {
  ocupado: number;
  porcentaje: number;
  semaforo: SemaforoCapacidad;
  cajas_cargadas: number;
  botellas_sueltas: number;
  fecha_fondeo: string | null;
  unidades: Array<{
    unidad: UnidadStock;
    registro: RegistroInmersion;
    vino: CatalogoVino | null;
  }>;
}

export interface CavaMonitorItem {
  rack: RackSubmarino;
  ocupado: number;
  cantidad_unidades: number;
  fecha_inmersion: string;
  fecha_extraccion_estimada: string;
  dias_bajo_agua: number;
  dias_restantes: number;
  alerta_extraccion: "EN_CURSO" | "PROXIMA_EXTRACCION" | "LISTA_PARA_EXTRACCION";
}

export type SyncResultado =
  | "APPLIED"
  | "DUPLICATE_IGNORED"
  | "CONFLICT_RESOLVED"
  | "REJECTED";

export interface SyncOperacionInput {
  client_op_id: string;
  tipo: "ASIGNAR_UNIDAD" | "DESASIGNAR_UNIDAD" | "SELLAR_INMERSION";
  client_timestamp: string;
  operario_id: string;
  payload: {
    unidad_id?: string;
    rack_id: string;
    meses_crianza?: number;
    expected_rack_version?: number;
  };
}

export interface SyncOperacionResult {
  client_op_id: string;
  resultado: SyncResultado;
  detalle: string;
  server_timestamp: string;
}

export interface SistemaSnapshot {
  bodegas: Bodega[];
  catalogoVinos: CatalogoVino[];
  lotesIngreso: LoteIngreso[];
  unidades: UnidadStock[];
  racks: RackConCapacidad[];
  registrosInmersion: RegistroInmersion[];
  server_timestamp: string;
}

// ============================================================================
// Estructuras Técnicas de Seguridad e Identidad (RBAC + Preparación OIDC/Keycloak)
// ============================================================================

export type RolUsuarioSistema = "ADMIN" | "OPERARIO" | "LECTURA";

export interface UsuarioSistemaPublico {
  id: string;
  codigo_operario: string;
  username: string;
  external_subject_id: string | null;
  nombre_completo: string;
  rol: RolUsuarioSistema;
  activo: boolean;
  debe_cambiar_password: boolean;
  ultimo_acceso: string | null;
  desactivado_en: string | null;
  created_at: string;
}

export interface UsuarioSistemaRecord extends UsuarioSistemaPublico {
  password_hash: string;
}

export interface AuthenticatedUser {
  id: string;
  codigo_operario: string;
  username: string;
  nombre_completo: string;
  rol: RolUsuarioSistema;
  etiqueta_auditoria: string;
}

export function formatOperarioAuditoria(user: {
  codigo_operario: string;
  nombre_completo: string;
}): string {
  return `${user.codigo_operario} (${user.nombre_completo})`;
}
