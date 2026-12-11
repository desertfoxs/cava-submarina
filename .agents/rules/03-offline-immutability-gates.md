# Regla 03: Offline-First, Inmutabilidad y Compuertas de Calidad

## Persistencia Offline-First
- Toda operación del usuario en `frontend/` debe actualizar el estado local y persistirse inmediatamente en IndexedDB (`src/lib/storage.ts`, con respaldo LocalStorage), registrando el evento en `syncQueue`.
- Al reconectar a red (`ONLINE`), las operaciones pendientes deben poder reproducirse contra `POST /api/v1/sync/batch` usando `client_op_id` único y `client_timestamp` ISO-8601 para garantizar idempotencia.

## Inmutabilidad y Trazabilidad en Backend / PostgreSQL
- **PROHIBIDO** ejecutar `DELETE FROM registro_inmersion` o `DELETE FROM auditoria_transicion_estado`.
- La desasignación previa al sellado se realiza exclusivamente por baja lógica (`SET anulado_en = NOW()`), nunca sobre un rack `SUMERGIDO`.
- Toda transacción en `PgRepository` debe establecer `set_config('app.operario_id', ...)` para poblar automáticamente `auditoria_transicion_estado`.
- Mantener **paridad funcional 1-a-1** entre `MemoryRepository` y `PgRepository`.

## Compuerta de Verificación Antes de Entregar
Ningún cambio se considera completo hasta ejecutar y pasar:
1. `node scripts/check-sdd-invariants.mjs`
2. `node scripts/verify-all.mjs` (o `--with-pg` si se tocaron migraciones SQL o `pg.repository.ts`).
