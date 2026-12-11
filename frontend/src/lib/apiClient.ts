import type {
  AuditoriaTransicion,
  AuthUser,
  CreateLoteRecepcionInput,
  EstadoUnidadStock,
  ExtractionUnitResult,
  RegistroInmersion,
  RolUsuarioSistema,
  SyncOperation,
  TipoExtraccion,
} from "@/types/domain";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ?? "";

let currentAuthToken: string | null = null;

export class ApiUnauthorizedError extends Error {
  constructor(message = "Sesión expirada o no autorizada. Iniciá sesión nuevamente.") {
    super(message);
    this.name = "ApiUnauthorizedError";
  }
}

export class ApiOptimisticConflictError extends Error {
  readonly expectedVersion?: number;
  readonly currentVersion?: number;
  readonly entity?: string;
  readonly entityId?: string;

  constructor(
    message: string,
    details?: {
      expected_version?: number;
      current_version?: number;
      entity?: string;
      entity_id?: string;
    }
  ) {
    super(message);
    this.name = "ApiOptimisticConflictError";
    this.expectedVersion = details?.expected_version;
    this.currentVersion = details?.current_version;
    this.entity = details?.entity;
    this.entityId = details?.entity_id;
  }
}

export function setApiAuthToken(token: string | null): void {
  currentAuthToken = token;
}

export function getApiAuthToken(): string | null {
  return currentAuthToken;
}

export function isRemoteApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

function buildHeaders(includeJson = true, expectedVersion?: number): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers["Content-Type"] = "application/json";
  if (currentAuthToken) headers["Authorization"] = `Bearer ${currentAuthToken}`;
  if (expectedVersion !== undefined) headers["If-Match"] = `"${expectedVersion}"`;
  return headers;
}

async function throwIfConflictOrError(res: Response, fallback: string): Promise<void> {
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (res.status === 409) {
    try {
      const body = (await res.json()) as {
        code?: string;
        message?: string;
        expected_version?: number;
        current_version?: number;
        entity?: string;
        entity_id?: string;
      };
      if (body.code === "OPTIMISTIC_LOCK_CONFLICT") {
        throw new ApiOptimisticConflictError(
          body.message ?? "Conflicto de concurrencia optimista: el registro fue modificado por otro operario.",
          body
        );
      }
      throw new Error(body.message ?? fallback);
    } catch (err) {
      if (err instanceof ApiOptimisticConflictError || err instanceof Error) throw err;
    }
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, fallback));
  }
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message) && body.message.length > 0) return body.message[0];
    if (typeof body.message === "string" && body.message.trim()) return body.message;
  } catch {
    // Cuerpo no JSON
  }
  return fallback;
}

export interface RemoteLoginResponse {
  access_token: string;
  token_type: "Bearer";
  expires_at: string;
  ttl_seconds: number;
  user: AuthUser;
}

export async function loginWithApi(
  username: string,
  password: string
): Promise<RemoteLoginResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "Usuario o contraseña incorrectos."));
  }
  return (await res.json()) as RemoteLoginResponse;
}

export async function fetchMeWithApi(): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: buildHeaders(false),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) throw new Error(await parseErrorMessage(res, "No se pudo verificar la sesión."));
  const data = (await res.json()) as { user: AuthUser };
  return data.user;
}

export async function listUsersApi(): Promise<AuthUser[]> {
  const res = await fetch(`${API_BASE_URL}/api/v1/usuarios`, {
    headers: buildHeaders(false),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) throw new Error(await parseErrorMessage(res, "No se pudo obtener la lista de usuarios."));
  return (await res.json()) as AuthUser[];
}

export async function createUserApi(input: {
  username: string;
  codigo_operario: string;
  nombre_completo: string;
  rol: RolUsuarioSistema;
  password: string;
}): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/v1/usuarios`, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify(input),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) throw new Error(await parseErrorMessage(res, "No se pudo crear el usuario."));
  return (await res.json()) as AuthUser;
}

export async function updateUserApi(
  userId: string,
  input: {
    nombre_completo?: string;
    rol?: RolUsuarioSistema;
    activo?: boolean;
    password?: string;
  }
): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/v1/usuarios/${userId}`, {
    method: "PATCH",
    headers: buildHeaders(true),
    body: JSON.stringify(input),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) throw new Error(await parseErrorMessage(res, "No se pudo actualizar el usuario."));
  return (await res.json()) as AuthUser;
}

export async function fetchAuditoriaApi(
  limit = 60,
  operarioId?: string
): Promise<{ transiciones: AuditoriaTransicion[]; registros: RegistroInmersion[] }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (operarioId?.trim()) params.set("operario_id", operarioId.trim());
  const res = await fetch(`${API_BASE_URL}/api/v1/auditoria?${params.toString()}`, {
    headers: buildHeaders(false),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) throw new Error(await parseErrorMessage(res, "No se pudo consultar auditoría."));
  return (await res.json()) as {
    transiciones: AuditoriaTransicion[];
    registros: RegistroInmersion[];
  };
}

export interface RemoteSyncResponse {
  results: Array<{
    client_op_id: string;
    resultado: "APPLIED" | "DUPLICATE_IGNORED" | "CONFLICT_RESOLVED" | "REJECTED";
    detalle: string;
    server_timestamp: string;
  }>;
}

/**
 * Envía operaciones compatibles con POST /api/v1/sync/batch
 * (ASIGNAR_UNIDAD, DESASIGNAR_UNIDAD, SELLAR_INMERSION).
 */
export async function syncPendingOperationsWithApi(
  pendingOps: SyncOperation[],
  operarioId: string
): Promise<RemoteSyncResponse | null> {
  if (!API_BASE_URL || pendingOps.length === 0) return null;

  const batchEligible = pendingOps.filter(
    (op) =>
      op.tipo === "ASIGNAR_UNIDAD" ||
      op.tipo === "DESASIGNAR_UNIDAD" ||
      op.tipo === "SELLAR_INMERSION"
  );
  if (batchEligible.length === 0) return null;

  const operaciones = batchEligible.map((op) => ({
    client_op_id: op.id,
    tipo: op.tipo,
    client_timestamp: op.client_timestamp ?? new Date().toISOString(),
    operario_id: op.operario_id ?? operarioId,
    payload: {
      rack_id: op.payload?.rack_id ?? op.entidad_id,
      unidad_id: op.payload?.unidad_id,
      meses_crianza: op.payload?.meses_crianza,
      expected_rack_version: op.payload?.expected_rack_version,
    },
  }));

  const response = await fetch(`${API_BASE_URL}/api/v1/sync/batch`, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify({ operaciones }),
  });

  if (response.status === 401) throw new ApiUnauthorizedError();
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        `Error HTTP ${response.status} al sincronizar batch offline.`
      )
    );
  }

  return (await response.json()) as RemoteSyncResponse;
}

export async function postLoteRecepcionApi(
  input: CreateLoteRecepcionInput,
  operarioId: string
): Promise<void> {
  if (!API_BASE_URL) return;
  const res = await fetch(`${API_BASE_URL}/api/v1/lotes`, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify({ ...input, operario_id: operarioId }),
  });
  if (res.status === 401) throw new ApiUnauthorizedError();
  if (!res.ok) throw new Error(`Error HTTP ${res.status} al registrar lote en servidor.`);
}

export async function postExtractRackApi(
  rackId: string,
  operarioId: string,
  tipoExtraccion: TipoExtraccion,
  estadoDestinoRack: "DISPONIBLE" | "EN_MANTENIMIENTO",
  resultadosUnidades: ExtractionUnitResult[],
  expectedVersion?: number
): Promise<void> {
  if (!API_BASE_URL) return;
  const res = await fetch(`${API_BASE_URL}/api/v1/cava/racks/${rackId}/extraer`, {
    method: "POST",
    headers: buildHeaders(true, expectedVersion),
    body: JSON.stringify({
      operario_id: operarioId,
      tipo_extraccion: tipoExtraccion,
      estado_destino_rack: estadoDestinoRack,
      expected_version: expectedVersion,
      resultados_unidades: resultadosUnidades,
    }),
  });
  await throwIfConflictOrError(res, `Error HTTP ${res.status} al registrar extracción en servidor.`);
}

export async function patchUnidadEstadoApi(
  unidadId: string,
  estado: EstadoUnidadStock,
  operarioId: string,
  detalle?: string,
  expectedVersion?: number
): Promise<void> {
  if (!API_BASE_URL) return;
  const res = await fetch(`${API_BASE_URL}/api/v1/unidades/${unidadId}/estado`, {
    method: "PATCH",
    headers: buildHeaders(true, expectedVersion),
    body: JSON.stringify({
      estado,
      operario_id: operarioId,
      detalle,
      expected_version: expectedVersion,
    }),
  });
  await throwIfConflictOrError(res, `Error HTTP ${res.status} al actualizar estado de unidad.`);
}

export async function patchRackEstadoApi(
  rackId: string,
  estado: "DISPONIBLE" | "EN_MANTENIMIENTO",
  operarioId: string,
  detalle?: string,
  expectedVersion?: number
): Promise<void> {
  if (!API_BASE_URL) return;
  const res = await fetch(`${API_BASE_URL}/api/v1/racks/${rackId}/estado`, {
    method: "PATCH",
    headers: buildHeaders(true, expectedVersion),
    body: JSON.stringify({
      estado,
      operario_id: operarioId,
      detalle,
      expected_version: expectedVersion,
    }),
  });
  await throwIfConflictOrError(res, `Error HTTP ${res.status} al actualizar estado del rack.`);
}

export async function postCreateRackApi(input: {
  codigo_rack: string;
  nombre: string;
  capacidad_maxima: number;
  estado?: "DISPONIBLE" | "EN_MANTENIMIENTO";
}): Promise<void> {
  if (!API_BASE_URL) return;
  const res = await fetch(`${API_BASE_URL}/api/v1/racks`, {
    method: "POST",
    headers: buildHeaders(true),
    body: JSON.stringify(input),
  });
  await throwIfConflictOrError(res, "No se pudo crear el rack.");
}

export async function patchUpdateRackApi(
  rackId: string,
  input: {
    codigo_rack?: string;
    nombre?: string;
    capacidad_maxima?: number;
    activo?: boolean;
    expected_version?: number;
  }
): Promise<void> {
  if (!API_BASE_URL) return;
  const res = await fetch(`${API_BASE_URL}/api/v1/racks/${rackId}`, {
    method: "PATCH",
    headers: buildHeaders(true, input.expected_version),
    body: JSON.stringify(input),
  });
  await throwIfConflictOrError(res, "No se pudo actualizar el rack.");
}
