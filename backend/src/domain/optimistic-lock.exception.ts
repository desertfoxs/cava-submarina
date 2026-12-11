import { ConflictException } from "@nestjs/common";

/**
 * Excepción HTTP 409 estructurada para fallos de Control de Concurrencia Optimista (OCC).
 * Informa al cliente la versión esperada vs. la versión actual para que refresque y reintente.
 */
export class OptimisticLockConflictException extends ConflictException {
  constructor(
    entity: "RackSubmarino" | "UnidadStock",
    entityId: string,
    expectedVersion: number,
    currentVersion: number
  ) {
    super({
      statusCode: 409,
      code: "OPTIMISTIC_LOCK_CONFLICT",
      entity,
      entity_id: entityId,
      expected_version: expectedVersion,
      current_version: currentVersion,
      message: `Conflicto de concurrencia optimista en ${entity} ${entityId}: versión esperada v${expectedVersion}, versión actual v${currentVersion}. Actualizá los datos y volvé a intentar.`,
    });
  }
}

/**
 * Parsea el header estándar HTTP If-Match (ej. "3", W/"3" o 3) a un entero positivo de versión.
 */
export function parseIfMatchVersion(ifMatchHeader?: string): number | undefined {
  if (!ifMatchHeader) return undefined;
  const cleaned = ifMatchHeader.trim().replace(/^W\//i, "").replace(/^"+|"+$/g, "");
  if (!/^\d+$/.test(cleaned)) return undefined;
  const parsed = Number(cleaned);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined;
}
