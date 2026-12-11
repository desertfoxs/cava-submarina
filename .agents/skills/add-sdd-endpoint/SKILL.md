---
name: add-sdd-endpoint
description: Guía para agregar o modificar endpoints REST en el backend NestJS siguiendo la arquitectura en 3 capas (Controller -> Service -> Repository + UnitOfWork), POO/SOLID, concurrencia optimista (OCC), paridad Pg/Memory y cobertura de tests unitarios y E2E.
---
# Skill: Agregar o Extender Endpoints REST (Backend NestJS — 3 Capas + OCC)

## Cuándo usar esta skill
- Cuando se necesite un nuevo endpoint, filtro o flujo transaccional en `backend/src/modules/`.
- Consultar como referencia completa `.agents/rules/04-backend-harness.md`.

## Pasos Obligatorios
1. **Validar contra SDD v1.1:** confirmar que el cambio usa exclusivamente las 6 entidades de negocio definidas y no introduce geolocalización ni borrados físicos.
2. **DTO con validación estricta y Swagger:**
   - Usar decoradores de `class-validator` (`@IsString`, `@IsEnum`, `@IsInt`, etc.) y `@ApiProperty` de `@nestjs/swagger`.
   - Recordar que `ValidationPipe` tiene `whitelist: true` y `forbidNonWhitelisted: true`.
   - Para mutaciones sobre `RackSubmarino` o `UnidadStock`, aceptar `expected_version` opcional en DTO/query y header `If-Match` vía `parseIfMatchVersion`.
3. **Controller delgado (`*.controller.ts`):**
   - Declarar `@Roles(...)` explícitos (o `@Public()` solo si corresponde).
   - Obtener el responsable desde `@CurrentUser()` (`user.etiqueta_auditoria`), nunca desde el body del cliente.
   - Delegar íntegramente al `Service` del módulo (no inyectar `REPOSITORY_TOKEN` en controllers).
4. **Regla de negocio y transacción en el Service (`*.service.ts`):**
   - Implementar validaciones y orquestación en el Service (fuente única de verdad).
   - Envolver mutaciones en `this.repo.runInTransaction(operarioId, async (tx) => ...)` usando solo `tx` adentro.
   - Aplicar **Concurrencia Optimista (OCC)** con `updateRackCAS` / `updateUnidadEstadoCAS` y `OptimisticLockConflictException` (sin `FOR UPDATE`).
   - Emitir `tx.appendAudit(...)` para mantener trazabilidad completa en ambos repositorios.
5. **Primitivas en `CavaTxStore` / `CavaRepository` (solo si falta persistencia):**
   - Agregar únicamente primitivas atómicas de datos (sin lógica de negocio ni N+1) en `backend/src/database/repository.interface.ts`.
   - Implementarlas con **paridad exacta** (LSP) tanto en `MemoryRepository` como en `PgRepository`.
6. **Cobertura de tests obligatoria:**
   - Agregar al menos 1 test unitario en `backend/src/test/services.unit.test.ts` (regla de negocio / rollback / OCC sin HTTP).
   - Agregar cobertura HTTP en `backend/src/test/api.e2e.test.ts` (o `optimistic-concurrency.e2e.test.ts` si aplica a OCC), incluyendo casos `400`/`403`/`409`.
7. **Verificación obligatoria:**
   - Ejecutar `node scripts/verify-all.mjs` (y `--with-pg` si se tocó SQL o `PgRepository`).
