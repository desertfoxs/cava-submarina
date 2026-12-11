# Sistema de Gestión de Inventario y Cava Submarina (SDD v1.1)

Monorepo **Offline-First** (**Next.js 16 PWA + NestJS 11 REST API + PostgreSQL 16**) que implementa estrictamente el modelo de datos **SDD v1.1** (`Bodega`, `CatalogoVino`, `LoteIngreso`, `UnidadStock`, `RackSubmarino`, `RegistroInmersion`) con enfoque 100% logístico por rack y capacidad, sin geolocalización ni borrados físicos.

---

## Módulos Funcionales

1. **Recepción y Emisión de QR:** alta de bodegas, catálogo de vinos, lotes de ingreso con observaciones multilínea y generación de etiquetas **QR reales ISO/IEC 18004** listas para impresión limpia (1 etiqueta por hoja).
2. **Checklist Visual de Inmersión y Mapa de Racks:** lectura QR con cámara real (PC/celular), semáforo de capacidad en tiempo real (`VERDE` / `AMARILLO` / `ROJO` / `SUMERGIDO`), asignación/desasignación en muelle y sellado inmutable `SUMERGIDO`.
3. **Monitor de Cava y Extracción:** seguimiento de días bajo agua, alertas de extracción, flujo de extracción **Definitiva** (con doble confirmación) o de **Revisión** (revinculación condicional si el rack queda `DISPONIBLE` o desvinculación si pasa a `EN_MANTENIMIENTO`) y rehabilitación de racks desde mantenimiento.
4. **Gestión de Racks (ABM — solo `ADMIN`):** alta, edición de código/nombre/capacidad, baja lógica y reactivación de racks con validación de carga y concurrencia optimista.
5. **Seguridad, Usuarios y Auditoría:** login con usuario corto y clave, **RBAC** (`ADMIN`, `OPERARIO`, `LECTURA`), ABM de usuarios (solo `ADMIN`) e historial inmutable filtrable por responsable.

---

## Arquitectura e Infraestructura

### Backend — 3 Capas + POO/SOLID + OCC
```text
HTTP Request (JWT + If-Match)
   │
   ▼
[Controllers]   Validación DTO (class-validator), @Roles, @CurrentUser(), status HTTP
   │
   ▼
[Services]      Única fuente de verdad de casos de uso, auditoría y límite transaccional
   │            (Unit of Work: repo.runInTransaction(operarioId, async (tx) => ...))
   ├──► [Domain POO]   RackSubmarinoModel, UnidadStockModel, state-machine, OCC exceptions
   │
   ▼
[Repositories]  Puerto segregado CavaTxStore / CavaRepository (DIP + ISP + LSP)
                ├── PgRepository     (PostgreSQL 16, SQL parametrizado, carga batch sin N+1)
                └── MemoryRepository (En memoria con rollback real para dev/tests)
```

- **Concurrencia Optimista (OCC):** versionado (`version`) en `RackSubmarino` y `UnidadStock` sin bloqueos pesimistas `FOR UPDATE`, Compare-And-Swap (CAS) en capa transaccional, soporte para `expected_version` y header HTTP `If-Match`, y respuesta estructurada `409 OPTIMISTIC_LOCK_CONFLICT`.
- **Inmutabilidad y Baja Lógica:** prohibido `DELETE` físico sobre registros de inmersión, auditoría, racks y usuarios; triggers PL/pgSQL en PostgreSQL 16 refuerzan capacidad, sellado `SUMERGIDO` y auditoría append-only.
- **Autenticación preparada para Keycloak:** contraseñas con `scrypt` + `timingSafeEqual`, rate-limiting en login y JWT HS256 (válido 7 días para jornadas offline) con claims estándar OIDC detrás de la abstracción `TokenVerifier`.
- **Sincronización Offline-First:** la PWA persiste en IndexedDB (con fallback a `localStorage`), encola mutaciones con `client_op_id` + `expected_rack_version` y sincroniza idempotentemente vía `POST /api/v1/sync/batch`.

---

## Tecnologías Utilizadas

| Capa | Tecnologías y versiones |
|---|---|
| **Lenguaje y Runtime** | TypeScript 5.8 (`strict`), Node.js 22+, npm 10 |
| **Frontend (PWA)** | Next.js 16.4.6 (App Router + Turbopack), React 19.3, Tailwind CSS 4.3, `lucide-react`, IndexedDB / `localStorage`, `qrcode` (SVG ISO/IEC 18004), `BarcodeDetector` + `jsqr` (escáner de cámara), `robots.ts` + `X-Robots-Tag` anti-indexación |
| **Backend (API REST)** | NestJS 11 (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`), `class-validator`, `class-transformer`, `@nestjs/swagger` (OpenAPI en `/api/docs`), `node:crypto` (`scrypt` + JWT HS256) |
| **Base de Datos** | PostgreSQL 16 (`postgres:16-alpine` vía Docker Compose), driver `pg` 8.14, 5 migraciones SQL versionadas (`001`–`005`) + triggers PL/pgSQL + seed inicial |
| **Testing y Calidad** | Node Test Runner nativo (`node:test` + `node:assert/strict`), `supertest`, ESLint 9 (`eslint-config-next`), TypeScript `tsc --noEmit`, arnés propio (`scripts/verify-all.mjs` y `scripts/check-sdd-invariants.mjs`) |

---

## Estructura del Repositorio

```text
.
├── AGENTS.md                            # Contexto operativo principal para el agente Antigravity
├── .agents/
│   ├── rules/                           # Reglas permanentes:
│   │   ├── 01-sdd-domain-invariants.md  #   Invariantes SDD v1.1 (6 entidades, 0 GPS)
│   │   ├── 02-field-ui-ergonomics.md    #   Ergonomía solar y táctil >= 48px
│   │   ├── 03-offline-immutability-gates.md # Offline-First e inmutabilidad
│   │   └── 04-backend-harness.md        #   Arnés backend 3 capas, POO/SOLID, OCC y tests
│   └── skills/                          # Skills reutilizables (add-sdd-endpoint, db-migration-safe, evolve-field-ui, verify-cava-harness)
├── scripts/
│   ├── check-sdd-invariants.mjs         # Verificador estático SDD v1.1 (0 GPS, 0 DELETE físicos, paridad)
│   └── verify-all.mjs                   # Arnés completo (invariantes + backend + frontend build)
├── frontend/                            # PWA Next.js 16 Offline-First
│   └── src/                             # Componentes, hooks, storage IndexedDB, apiClient con OCC
└── backend/                             # API REST NestJS 11 + PostgreSQL 16
    ├── docker-compose.yml               # Contenedor PostgreSQL 16 con migraciones automáticas
    ├── db/
    │   ├── migrations/                  # 001 (schema) .. 005 (concurrencia optimista OCC)
    │   └── seeds/                       # Datos iniciales y cuentas demo
    └── src/
        ├── domain/                      # Entidades, RackSubmarinoModel, UnidadStockModel, state-machine, OCC
        ├── database/                    # CavaTxStore/CavaRepository, PgRepository, MemoryRepository
        ├── modules/                     # auth, users, recepcion, inmersion, cava, sync (Controller + Service + DTO)
        └── test/                        # 4 suites (23 tests): domain.unit, services.unit, api.e2e, optimistic-concurrency.e2e
```

---

## Cómo Ejecutar Localmente

### Opción A — Backend con PostgreSQL 16 (Docker)
```bash
cd backend
docker compose up -d postgres
npm install
npm run build
DATABASE_URL="postgresql://cava_admin:cava_secret_2026@localhost:5432/cava_submarina" PORT=4000 npm start
```

### Opción B — Backend rápido en memoria (sin Docker)
```bash
cd backend
npm install
npm run build
PORT=4000 npm start
```

- Healthcheck: `http://localhost:4000/api/v1/health`
- Swagger UI (desarrollo): `http://localhost:4000/api/docs`

### Frontend Next.js PWA (en otra terminal)
```bash
cd frontend
npm install
NEXT_PUBLIC_API_URL="http://localhost:4000" npm run dev
```

- Interfaz disponible en `http://localhost:3000`.
- Si se omite `NEXT_PUBLIC_API_URL`, la PWA opera en modo local Offline-First con IndexedDB/`localStorage`.

### Cuentas Demo (entorno de desarrollo)

| Usuario | Contraseña | Rol | Permisos |
|---|---|---|---|
| `admin` | `admin123` | `ADMIN` | Acceso total + ABM de Racks + ABM de Usuarios |
| `msalgado` | `operario123` | `OPERARIO` | Recepción, estiba, sellado, extracción, mantenimiento y sync |
| `rpereyra` | `operario123` | `OPERARIO` | Recepción, estiba, sellado, extracción, mantenimiento y sync |
| `consulta` | `lectura123` | `LECTURA` | Solo consultas de catálogo, mapa, cava y auditoría |

> En producción, configurar `NODE_ENV=production`, `JWT_SECRET` fuerte, `CORS_ORIGIN` explícito y reemplazar las credenciales iniciales (o conectar Keycloak en `TokenVerifier`).

---

## Verificación y Arnés Automatizado

Antes de cerrar cualquier cambio o PR, ejecutar desde la raíz del repositorio:

```bash
# 1. Verificación rápida de invariantes SDD v1.1
node scripts/check-sdd-invariants.mjs

# 2. Arnés completo (invariantes + typecheck + 23 tests backend + typecheck/lint/build frontend)
node scripts/verify-all.mjs

# 3. Arnés completo incluyendo tests E2E contra PostgreSQL 16 real
node scripts/verify-all.mjs --with-pg
```

### Cobertura de Tests Backend (`23 / 23`)
- **`domain.unit.test.ts` (2):** invariantes POO de `RackSubmarinoModel` y `UnidadStockModel` en aislamiento total.
- **`services.unit.test.ts` (6):** casos de uso sin HTTP, eliminación de N+1, rollback atómico de `UnitOfWork`, revinculación condicional y protecciones de usuarios.
- **`api.e2e.test.ts` (8):** flujos HTTP completos, autenticación/RBAC, anti-spoofing, ABM de racks, extracción/mantenimiento y sync offline idempotente.
- **`optimistic-concurrency.e2e.test.ts` (7):** carreras simultáneas (`Promise.all`) en asignación, desasignación (`If-Match`), sellado, extracción, ABM vs mantenimiento, `UnidadStock` y batch offline.
