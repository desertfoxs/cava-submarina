---
name: add-sdd-endpoint
description: Guía para agregar o modificar endpoints REST en el backend NestJS manteniendo paridad entre PgRepository y MemoryRepository, validación DTO con Swagger, inmutabilidad y cobertura de tests E2E.
---
# Skill: Agregar o Extender Endpoints REST (Backend NestJS)

## Cuándo usar esta skill
- Cuando se necesite un nuevo endpoint, filtro o flujo transaccional en `backend/src/modules/`.

## Pasos Obligatorios
1. **Validar contra SDD v1.1:** confirmar que el cambio usa exclusivamente las 6 entidades definidas y no introduce geolocalización ni borrados físicos.
2. **DTO con validación estricta y Swagger:**
   - Usar decoradores de `class-validator` (`@IsString`, `@IsEnum`, `@IsInt`, etc.) y `@ApiProperty` de `@nestjs/swagger`.
   - Recordar que `ValidationPipe` tiene `whitelist: true` y `forbidNonWhitelisted: true`.
3. **Contrato en `CavaRepository`:**
   - Definir el método en `backend/src/database/repository.interface.ts`.
   - Implementarlo con **paridad exacta** tanto en `MemoryRepository` como en `PgRepository`.
   - En `PgRepository`, envolver mutaciones en `withTransaction(operarioId, ...)` y usar `FOR UPDATE` cuando se modifique capacidad o estado de un rack.
4. **Cobertura E2E obligatoria:**
   - Agregar al menos un caso de prueba en `backend/src/test/api.e2e.test.ts` (incluyendo casos de error `400` / `409`).
5. **Verificación:**
   - Ejecutar `node scripts/verify-all.mjs` (y `--with-pg` si se tocó SQL o `PgRepository`).
