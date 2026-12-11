# Arnés e Instructivo de Implementación Backend — Cava Submarina (SDD v1.1)

Implementá y evolucioná el backend de **Cava Submarina** siguiendo esta arquitectura en **3 capas (`Controller` → `Service` → `Repository` + `UnitOfWork`)**, las invariantes de negocio del **SDD v1.1**, el control de concurrencia optimista (**OCC**) y las buenas prácticas de **Programación Orientada a Objetos (POO)** y principios **SOLID**.

Usá el flujo de **asignación y sellado de unidades en un `RackSubmarino`** (`InmersionController` → `InmersionService` → `CavaRepository` / `PgRepository`) como patrón de referencia para conectar la capa web, los casos de uso, el dominio y la persistencia.

---

## 1. Arquitectura, POO y Configuración

El backend está estructurado en capas estrictamente desacopladas aplicando **SOLID**:

- **Web (`Controller` — SRP):** Usá **NestJS** con `@Controller`, `@Roles(...)` y DTOs validados con `class-validator` + `@nestjs/swagger`.
  - El controller **no contiene lógica de negocio ni SQL**: recibe DTOs validados, extrae el usuario autenticado vía `@CurrentUser()`, lee la versión optimista (`dto.expected_version ?? parseIfMatchVersion(ifMatch)`), delega al `Service` y devuelve el resultado con el status HTTP correspondiente.
  - `ValidationPipe` global exige `whitelist: true`, `forbidNonWhitelisted: true` y `transform: true`.
- **Aplicación / Casos de Uso (`Service` — SRP + DIP):** Cada módulo funcional expone un `@Injectable()` Service (`AuthService`, `UsersService`, `RecepcionService`, `InmersionService`, `CavaService`, `SyncAuditService`) registrado en `AppModule`.
  - Es la **única fuente de verdad** para las reglas de negocio, validaciones de capacidad, máquina de estados, concurrencia optimista (OCC) y emisión de auditoría.
  - Recibe sus dependencias por constructor mediante **inyección de interfaces/tokens** (`@Inject(REPOSITORY_TOKEN) repo: CavaRepository`, `@Inject(TOKEN_VERIFIER_TOKEN) verifier: TokenVerifier`), nunca clases concretas (`PgRepository` ni `pg.Pool`).
  - Las validaciones del caso de uso se ejecutan siempre dentro del Service, sin importar si es invocado desde un Controller HTTP, desde `SyncAuditService` (cola offline) o desde un test unitario.
- **Dominio (`backend/src/domain/` — Encapsulación y Tell, Don't Ask):**
  - Agrupa las entidades, clases de dominio POO e invariantes puros del negocio sin dependencias de infraestructura ni SQL:
    - `entities.ts`: interfaces de las **6 entidades SDD v1.1** y proyecciones técnicas.
    - `rack-submarino.model.ts` (`RackSubmarinoModel`): clase de dominio POO que encapsula creación, capacidad, OCC (`assertVersion`), asignación (`validarAsignacion`), sellado (`assertPermiteSellado`), extracción (`assertPermiteExtraccion`), mantenimiento (`resolverCambioEstadoMuelle`), ABM (`validarActualizacionAbm`) y proyección (`toProjection`).
    - `unidad-stock.model.ts` (`UnidadStockModel`): clase de dominio POO que encapsula validación de formato `BOTELLA`/`CAJA`, generación de QR, OCC (`assertVersion`) y transiciones (`assertPuedeTransicionarA`).
    - `state-machine.ts`: máquina de estados de `UnidadStock`, semáforo de capacidad y cálculos temporales (`addMonthsIso`).
    - `optimistic-lock.exception.ts`: excepción estructurada `OptimisticLockConflictException` y parser `parseIfMatchVersion`.
    - `id.util.ts`: generador monotónico `nextEntityId(prefix)`.
  - **Buenas prácticas POO en el dominio:**
    - Evitá el *modelo anémico* con condicionales repetidos en controllers o repositorios: encapsulá las transiciones, validaciones y cálculos en funciones/métodos cohesivos con intención explícita.
    - Preferí objetos inmutables o copias limpias al proyectar respuestas (`RackConCapacidad`, `UsuarioSistemaPublico`), sin exponer hashes de contraseña ni detalles internos de almacenamiento.
    - Mantené alta cohesión por agregado: toda operación que altere el contenido o estado de un `RackSubmarino` pasa por `InmersionService` (o `CavaService` coordinando con él).
- **Persistencia (`Repository` + `UnitOfWork` — ISP + LSP):**
  - Definí el contrato en `backend/src/database/repository.interface.ts` dividido en dos interfaces segregadas:
    - `CavaTxStore`: primitivas atómicas de lectura y escritura (incluyendo CAS por `version` y carga batch).
    - `CavaRepository extends CavaTxStore`: añade `runInTransaction(operarioId, work)` como **Unit of Work**.
  - Existen dos implementaciones intercambiables (**principio de sustitución de Liskov**):
    - `PgRepository`: PostgreSQL 16 mediante `pg.Pool` con consultas SQL parametrizadas (`$1, $2...`) y migraciones versionadas en `backend/db/migrations/`.
    - `MemoryRepository`: adaptador en memoria con datos semilla y **rollback transaccional real** (snapshot con `structuredClone`) para desarrollo rápido y tests unitarios/E2E.
  - `DatabaseModule` selecciona automáticamente `PgRepository` si `process.env.DATABASE_URL` está definida o `MemoryRepository` en caso contrario.
- **Configuración y entorno:**
  - Stack: **Node.js 22+**, **TypeScript 5.8** (`strict: true`), **NestJS 11**, **PostgreSQL 16** (`pg`), **Swagger** en `/api/docs` (deshabilitado automáticamente en producción salvo `ENABLE_SWAGGER=true`).
  - Puerto por defecto `PORT=4000` (configurable por variable de entorno).
  - CORS abierto en desarrollo y restringido por lista explícita `CORS_ORIGIN` en producción, permitiendo headers `Content-Type`, `Authorization` e `If-Match`.

---

## 2. Transacciones, Unit of Work y Concurrencia Optimista (OCC)

El **Service define el límite exacto de la transacción** utilizando `this.repo.runInTransaction(operarioId, async (tx) => ...)`.

### Reglas obligatorias para toda operación de escritura
1. **Usar exclusivamente el `tx` recibido dentro del bloque:** Todas las lecturas y escrituras del caso de uso deben ejecutarse sobre `tx` (`CavaTxStore`), nunca sobre `this.repo`, para garantizar que compartan exactamente la misma conexión PostgreSQL (`PoolClient`) y transacción SQL (`BEGIN` ... `COMMIT`/`ROLLBACK`).
2. **Propagar identidad de auditoría a la base de datos:** Al abrir la transacción, `PgRepository` ejecuta `SELECT set_config('app.operario_id', $1, true)` de forma local a la transacción, para que los triggers SQL de auditoría registren automáticamente al usuario responsable autenticado.
3. **Concurrencia Optimista (OCC) sin bloqueos pesimistas:**
   - **Prohibido usar `SELECT ... FOR UPDATE`** en nuevas consultas o triggers.
   - Toda entidad mutable crítica (`RackSubmarino` y `UnidadStock`) tiene columna `version INTEGER NOT NULL DEFAULT 1`.
   - Dentro de la transacción:
     1. Leé el estado actual de la entidad.
     2. Si el cliente envió `expected_version` (por body o header `If-Match`) y difiere de `entity.version`, lanzá `OptimisticLockConflictException` (`409`).
     3. Validá todas las reglas de negocio (estado, capacidad, duplicados).
     4. Ejecutá la actualización atómica **Compare-And-Swap (CAS)**: `tx.updateRackCAS(id, versionToMatch, patch)` o `tx.updateUnidadEstadoCAS(id, nuevoEstado, versionToMatch)` (`WHERE id = $1 AND version = $2`, incrementando `version = version + 1`).
     5. Si el CAS devuelve `null` (otra transacción concurrente ganó la carrera), releé la versión vigente y lanzá `OptimisticLockConflictException`.
4. **Rollback automático ante excepciones:** Dejá que cualquier excepción (`BadRequestException`, `ConflictException`, `OptimisticLockConflictException`, errores de DB) salga del callback de `runInTransaction`. El Unit of Work ejecuta `ROLLBACK` (en PostgreSQL) o restaura el snapshot completo (en `MemoryRepository`) y propaga el error.
5. **Hidratar el DTO de respuesta dentro de la transacción:** Construí la proyección final (por ejemplo, `RackConCapacidad` vía `hydrateRackInStore(tx, updatedRack)`) antes de retornar del bloque transaccional, devolviendo un objeto consistente con la nueva `version`.
6. **Paridad de auditoría:** Invocá siempre `tx.appendAudit(...)` desde el Service. En `MemoryRepository` persiste directamente; en `PgRepository` evita duplicar los eventos ya capturados por triggers SQL (`unidad_stock`, `rack_submarino`, `usuario_sistema`) y registra explícitamente los eventos de `registro_inmersion`.

### Patrón de referencia para una escritura transaccional con OCC
```ts
assignUnidadToRack(
  input: AssignUnidadInput
): Promise<{ registro: RegistroInmersion; rack: RackConCapacidad }> {
  return this.repo.runInTransaction(input.operario_id, async (tx) => {
    const rack = await tx.findRackById(input.rack_id);
    if (!rack) {
      throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
    }

    const currentVersion = rack.version ?? 1;
    if (
      input.expected_rack_version !== undefined &&
      currentVersion !== input.expected_rack_version
    ) {
      throw new OptimisticLockConflictException(
        "RackSubmarino",
        input.rack_id,
        input.expected_rack_version,
        currentVersion
      );
    }

    // Validaciones de negocio (estado activo, no SUMERGIDO, capacidad <= capacidad_maxima)...
    const versionToMatch = input.expected_rack_version ?? currentVersion;
    const updatedRack = await tx.updateRackCAS(input.rack_id, versionToMatch, {
      estado: nuevoEstadoRack,
    });
    if (!updatedRack) {
      const latest = await tx.findRackById(input.rack_id);
      throw new OptimisticLockConflictException(
        "RackSubmarino",
        input.rack_id,
        versionToMatch,
        latest?.version ?? currentVersion
      );
    }

    const registro = await tx.insertRegistroInmersion({ /* ... */ });
    await tx.appendAudit({ /* ... */ });

    const hydrated = await this.hydrateRackInStore(tx, updatedRack);
    return { registro, rack: hydrated };
  });
}
```

---

## 3. Modelo de Dominio (SDD v1.1), Relaciones y Consultas

### Invariantes no negociables del dominio
1. **Exactamente 6 entidades de negocio:**
   - `Bodega` (`id`, `nombre`, `region`, `contacto`)
   - `CatalogoVino` (`id`, `bodega_id`, `etiqueta`, `varietal`, `añada`, `volumen_ml`)
   - `LoteIngreso` (`id`, `vino_id`, `fecha_ingreso`, `remito`, `observaciones`)
   - `UnidadStock` (`id`, `lote_id`, `codigo_qr`, `tipo`, `cantidad_botellas`, `estado`, `version`)
   - `RackSubmarino` (`id`, `codigo_rack`, `nombre`, `capacidad_maxima`, `estado`, `activo`, `desactivado_en`, `version`)
   - `RegistroInmersion` (`id`, `unidad_id`, `rack_id`, `fecha_inmersion`, `fecha_extraccion_estimada`, `fecha_extraccion_real`, `operario_id`, `anulado_en`)
   *(Solo se admiten tablas técnicas auxiliares: `auditoria_transicion_estado`, `sync_operacion_procesada` y `usuario_sistema`.)*
2. **Prohibición absoluta de geolocalización:** Nunca agregar GPS, coordenadas, latitud, longitud, batimetría ni profundidad en metros en SQL, DTOs, entidades ni UI. El dominio es 100% logístico por rack y capacidad.
3. **Inmutabilidad y cero `DELETE` físico:**
   - Nunca ejecutar `DELETE FROM` sobre `registro_inmersion`, `auditoria_transicion_estado`, `rack_submarino` ni `usuario_sistema`.
   - Toda baja es lógica: `anulado_en` en `RegistroInmersion`, `activo = false` + `desactivado_en` en `RackSubmarino` y `usuario_sistema`.
   - Un rack `SUMERGIDO` queda sellado e inmutable hasta que se registre su extracción formal en `CavaService`.
4. **Entidad de asociación (`RegistroInmersion`):**
   - Modela la relación `N:M` histórica entre `UnidadStock` y `RackSubmarino` con datos propios (`fecha_inmersion`, `fecha_extraccion_estimada`, `fecha_extraccion_real`, `operario_id`, `anulado_en`).
   - Un índice parcial único en PostgreSQL (`WHERE anulado_en IS NULL AND fecha_extraccion_real IS NULL`) garantiza que una unidad no pueda tener dos asignaciones activas simultáneas incluso ante concurrencia extrema.
   - En extracciones de `REVISION`: si el rack vuelve a `DISPONIBLE`, las unidades en `LISTO_INMERSION` se revinculan automáticamente con un nuevo `RegistroInmersion`; si pasa a `EN_MANTENIMIENTO`, quedan desvinculadas.
5. **Reglas de formato y capacidad:**
   - `BOTELLA` exige `cantidad_botellas === 1`; `CAJA` exige `cantidad_botellas >= 2`.
   - Nunca permitir `ocupado + unidad.cantidad_botellas > rack.capacidad_maxima` (validado en `InmersionService` y respaldado por trigger SQL en PostgreSQL).
6. **Consultas eficientes (Cero N+1):**
   - Prohibido iterar una lista de IDs ejecutando una query por elemento.
   - Usar consultas batch con `WHERE ri.rack_id = ANY($1::varchar[])` (`listActiveLoadedItemsByRackIds`) y agrupar en un `Map<string, RackLoadedUnitRow[]>` en memoria.
   - Usar siempre parámetros posicionales SQL (`$1, $2, ...`), jamás concatenación de strings, y ordenamiento determinista (`ORDER BY`).
   - En métodos `async` de Services que validan antes de abrir una transacción, declarar siempre `async` para que cualquier error sea una Promise rechazada consistente y nunca una excepción síncrona inesperada.

---

## 4. Excepciones y Contrato HTTP

Usá las excepciones semánticas de NestJS (`@nestjs/common`) y `OptimisticLockConflictException` en el lugar exacto donde el Service detecta la violación de negocio. **Nunca devuelvas `200 OK` con un error embebido ni conviertas errores inesperados en `400`.**

| Situación | Excepción / Mecanismo | Status HTTP | Forma del JSON |
|---|---|---|---|
| DTO inválido, campo no permitido o formato de unidad incorrecto (`BOTELLA != 1`, capacidad excedida) | `ValidationPipe` / `BadRequestException` | `400 Bad Request` | `{"statusCode":400,"message":...,"error":"Bad Request"}` |
| Falta `Authorization: Bearer`, JWT vencido/inválido o cuenta inactiva | `UnauthorizedException` (`JwtAuthGuard` / `AuthService`) | `401 Unauthorized` | `{"statusCode":401,"message":"...","error":"Unauthorized"}` |
| Rol insuficiente (ej. `LECTURA` intenta mutar, `OPERARIO` intenta ABM de racks/usuarios) | `ForbiddenException` (`RolesGuard`) | `403 Forbidden` | `{"statusCode":403,"message":"...","error":"Forbidden"}` |
| Entidad inexistente (`Bodega`, `RackSubmarino`, `UnidadStock`, `Usuario`) | `NotFoundException` | `404 Not Found` | `{"statusCode":404,"message":"...","error":"Not Found"}` |
| Conflicto de dominio (duplicado, rack `SUMERGIDO`/`EN_MANTENIMIENTO`, transición inválida) | `ConflictException` | `409 Conflict` | `{"statusCode":409,"message":"...","error":"Conflict"}` |
| Conflicto de concurrencia optimista (versión obsoleta o carrera simultánea) | `OptimisticLockConflictException` | `409 Conflict` | `{"statusCode":409,"code":"OPTIMISTIC_LOCK_CONFLICT","entity":"...","entity_id":"...","expected_version":1,"current_version":2,"message":"..."}` |
| Exceso de intentos fallidos de login (10 en 15 min por IP + usuario) | `HttpException(..., TOO_MANY_REQUESTS)` | `429 Too Many Requests` | `{"statusCode":429,"message":"..."}` |
| Creación de recurso o registro de operación (`POST`) | Retorno normal del Controller | `201 Created` (`200` en `/auth/login`, `/auth/cambiar-password`) | Entidad o proyección tipada (`RackConCapacidad`, etc.) |
| Error interno no controlado (DB caída, fallo de red) | Filtro global de NestJS | `500 Internal Server Error` | Mensaje genérico sin exponer stack trace ni SQL |

---

## 5. Autenticación, RBAC y Flujo Completo Offline-First

1. **Login (`POST /api/v1/auth/login`, `@Public()`):**
   - `AuthService` aplica rate-limiting por `IP:username`, busca al usuario activo y valida la contraseña con `scrypt` + comparación de tiempo constante (`timingSafeEqual`).
   - Actualiza `ultimo_acceso` y firma un JWT HS256 válido por **7 días** (para tolerar jornadas de campo offline) mediante la abstracción `TokenVerifier` (`LocalJwtVerifier`), usando claims estándar OIDC (`sub`, `preferred_username`, `name`, `roles`) listos para futura migración a Keycloak/OIDC.
2. **Protección global por defecto (`APP_GUARD`):**
   - `JwtAuthGuard` protege **todos** los endpoints salvo los marcados explícitamente con `@Public()` (`/api/v1/health`, `/api/v1/auth/login`).
   - `RolesGuard` valida `@Roles("ADMIN" | "OPERARIO" | "LECTURA")`:
     - `ADMIN`: acceso total + ABM de usuarios (`/api/v1/usuarios`) + ABM de racks (`POST/PATCH /api/v1/racks`).
     - `OPERARIO`: recepción, estiba, inmersión, extracción, mantenimiento y sync offline.
     - `LECTURA`: solo consultas `GET`.
3. **Anti-spoofing de trazabilidad:**
   - El campo `operario_id` **jamás se confía al body del cliente**: el Controller lo sobrescribe siempre con `user.etiqueta_auditoria` proveniente del JWT verificado (`@CurrentUser()`).
4. **Flujo completo Frontend → Backend con OCC y Offline-First:**
   - El frontend envía `Authorization: Bearer <token>`, `If-Match: "<version>"` y `expected_version` en el payload.
   - Si hay conectividad, el Controller delega al Service → `runInTransaction` → CAS por `version` → devuelve la entidad con `version + 1`. Ante `409 OPTIMISTIC_LOCK_CONFLICT`, la UI refresca el snapshot y notifica al operario.
   - Si no hay señal, la PWA persiste en IndexedDB y encola la operación con `client_op_id`, `client_timestamp` y `expected_rack_version`. Al recuperar señal, envía `POST /api/v1/sync/batch`.
   - `SyncAuditService` ordena cronológicamente por `client_timestamp`, evita reprocesar IDs ya guardados (`DUPLICATE_IGNORED`), delega cada operación a `InmersionService`, marca conflictos `409` como `CONFLICT_RESOLVED` y devuelve el `snapshot` actualizado.
5. **Endurecimiento para producción:**
   - Definir `JWT_SECRET` fuerte por variable de entorno (nunca reutilizar el secreto de desarrollo).
   - Configurar `CORS_ORIGIN` con el dominio exacto del frontend, `NODE_ENV=production`, HTTPS/TLS en reverse proxy y cambiar las claves de las cuentas demo iniciales.

---

## 6. Cómo Comprobar la Implementación (Pirámide de Tests y Arnés)

Toda nueva funcionalidad o refactor debe validarse en **tres niveles de pruebas** más el **arnés automatizado**:

1. **Unit Tests de Dominio POO y Servicios (`backend/src/test/domain.unit.test.ts` y `services.unit.test.ts`):**
   - Probá `RackSubmarinoModel` y `UnidadStockModel` en aislamiento total (sin HTTP ni repositorio) verificando invariantes de formato, capacidad, sellado, mantenimiento y OCC.
   - Instanciá los Services directamente con `MemoryRepository` (sin levantar HTTP ni NestJS) para feedback en milisegundos, verificando emisión QR, revinculación condicional en extracción, protecciones de `UsersService`, **ausencia de N+1** (espiando llamadas batch) y **rollback atómico** de `runInTransaction` ante fallos intermedios.
2. **Tests E2E HTTP y Seguridad (`backend/src/test/api.e2e.test.ts`):**
   - Levantá la `AppModule` real con `ValidationPipe` global y `supertest`.
   - Probá autenticación (`401` sin token), RBAC (`403` para roles no autorizados), anti-spoofing de `operario_id`, flujos completos de los módulos 1, 2, 3 y ABM de racks, idempotencia offline (`POST /api/v1/sync/batch`) y bloqueo inmutable de racks `SUMERGIDO`.
3. **Tests E2E de Concurrencia Optimista (`backend/src/test/optimistic-concurrency.e2e.test.ts`):**
   - Dispará operaciones simultáneas con `Promise.all` sobre la misma `version` (asignación vs asignación, ABM vs mantenimiento, dos transiciones sobre la misma `UnidadStock`).
   - Confirmá que **exactamente 1 gana** (`version + 1`) y **1 recibe `409 OPTIMISTIC_LOCK_CONFLICT`** con `expected_version` y `current_version`, y que al refrescar y reintentar la segunda operación pasa correctamente.
   - Probá tanto `expected_version` en body/query como header HTTP `If-Match` y resolución de conflictos en `POST /api/v1/sync/batch`.
4. **Compuerta obligatoria antes de cerrar cualquier tarea (Arnés Automatizado):**
   ```bash
   # Verificación completa (invariantes SDD v1.1 + typecheck + 21 tests + frontend lint/build)
   node scripts/verify-all.mjs

   # Verificación adicional contra PostgreSQL 16 real (con docker compose up -d postgres en backend/)
   node scripts/verify-all.mjs --with-pg
   ```
   El trabajo solo se considera terminado cuando el arnés finaliza con **`ALL GATES PASSED`**.
