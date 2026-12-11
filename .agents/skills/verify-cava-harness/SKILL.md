---
name: verify-cava-harness
description: Ejecuta el arnés completo de verificación del proyecto Cava Submarina (invariantes SDD v1.1, typecheck, lint, build de Next.js y tests E2E de NestJS en memoria y PostgreSQL 16). Usar antes de cerrar cualquier tarea o PR.
---
# Skill: Verificación Completa del Arnés (Cava Submarina)

## Cuándo usar esta skill
- Después de cualquier cambio en `frontend/`, `backend/` o `backend/db/`.
- Antes de hacer commit, push o informar al usuario que una tarea quedó terminada.

## Pasos de ejecución
1. **Verificación rápida de invariantes SDD v1.1:**
   ```bash
   node scripts/check-sdd-invariants.mjs
   ```
   Valida:
   - Cero referencias a geolocalización/profundidad en código o SQL.
   - Cero `DELETE` físicos sobre tablas inmutables.
   - Paridad de enums y de las 6 entidades SDD v1.1 entre `frontend/` y `backend/`.

2. **Suite completa de compilación, lint y E2E (modo memoria):**
   ```bash
   node scripts/verify-all.mjs
   ```

3. **Si se modificaron archivos en `backend/db/` o `backend/src/database/pg.repository.ts`:**
   Asegurar PostgreSQL 16 corriendo (`cd backend && docker compose up -d postgres`) y ejecutar:
   ```bash
   node scripts/verify-all.mjs --with-pg
   ```

## Criterio de éxito
- Todos los pasos deben salir con código `0` y el resumen final debe mostrar `ALL GATES PASSED`.
- Si falla cualquier compuerta, corregir la causa raíz y volver a correr el arnés completo (nunca silenciar reglas ni saltar triggers).
