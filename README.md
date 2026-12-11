# Sistema de Gestión de Inventario y Cava Submarina (SDD v1.1)

Monorepo completo **Offline-First** (Next.js PWA + NestJS REST API + PostgreSQL 16) que implementa estrictamente el modelo de datos **SDD v1.1** (`Bodega`, `CatalogoVino`, `LoteIngreso`, `UnidadStock`, `RackSubmarino`, `RegistroInmersion`) sin campos de geolocalización ni profundidad.

## Estructura del Repositorio

```text
.
├── AGENTS.md                   # Contexto operativo principal para el agente Antigravity
├── .agents/
│   ├── rules/                  # Reglas permanentes (invariantes SDD, UI de campo, inmutabilidad)
│   └── skills/                 # Skills reutilizables (verify-cava-harness, evolve-field-ui, add-sdd-endpoint, db-migration-safe)
├── scripts/
│   ├── check-sdd-invariants.mjs # Verificador estático SDD v1.1 (0 GPS, 0 DELETE físicos, paridad)
│   └── verify-all.mjs           # Arnés completo (invariantes + backend E2E + frontend build)
├── frontend/                   # PWA Next.js 16 + React + TypeScript + Tailwind CSS (IndexedDB Offline-First)
│                               # Módulos 4.1 (Recepción & QR), 4.2 (Checklist Visual & Racks), 4.3 (Monitor & Extracción)
└── backend/                    # API REST NestJS + TypeScript + PostgreSQL 16 (Migraciones SQL + Triggers)
```

## Arnés para el Agente Antigravity

Al abrir esta carpeta en **Antigravity IDE**, el agente carga automáticamente `AGENTS.md`, las reglas de `.agents/rules/` y las skills de `.agents/skills/`.

Para ejecutar el arnés completo de verificación manualmente o pedirle al agente que lo corra:

```bash
# Verificación rápida de invariantes SDD v1.1
node scripts/check-sdd-invariants.mjs

# Verificación completa (invariantes + backend E2E + frontend typecheck/lint/build)
node scripts/verify-all.mjs

# Verificación completa incluyendo tests E2E contra PostgreSQL 16 real
node scripts/verify-all.mjs --with-pg
```

## Cómo ejecutar en tu Antigravity IDE local

### 1. Levantar PostgreSQL 16 + API Backend (Terminal 1)
```bash
cd backend
docker compose up -d postgres
npm install
DATABASE_URL="postgresql://cava_admin:cava_secret_2026@localhost:5432/cava_submarina" npm run start:dev
```
- API disponible en `http://localhost:4000/api/v1/health`
- Documentación Swagger en `http://localhost:4000/api/docs`

### 2. Levantar Frontend Next.js PWA (Terminal 2)
```bash
cd frontend
npm install
NEXT_PUBLIC_API_URL="http://localhost:4000" npm run dev
```
- Interfaz disponible en `http://localhost:3000`
- Si se omite `NEXT_PUBLIC_API_URL`, el frontend funciona 100% autónomo en modo **Offline-First** con IndexedDB/LocalStorage.
