# AGENTS.md — Cava Submarina (SDD v1.1)

Guía operativa principal para el agente **Antigravity** al trabajar sobre este repositorio.

## 1. Mapa del Proyecto
- `frontend/`: PWA **Offline-First** en Next.js 16 + React + TypeScript + Tailwind CSS.
  - Módulos activos: **4.1 Recepción & QR**, **4.2 Checklist Visual de Inmersión y Mapa de Racks** (core), **4.3 Monitor de Cava y Extracción**.
  - Persistencia local en IndexedDB (`src/lib/storage.ts`) con fallback a LocalStorage y puente REST (`src/lib/apiClient.ts`).
- `backend/`: API REST modular en **NestJS + TypeScript + PostgreSQL 16** (`pg`).
  - Migraciones SQL y triggers de inmutabilidad en `backend/db/migrations/`.
  - Repositorio dual en `backend/src/database/` (`PgRepository` con `DATABASE_URL`, `MemoryRepository` para dev/tests).
- `.agents/rules/`: Reglas permanentes de dominio, ergonomía de campo e inmutabilidad.
- `.agents/skills/`: Procedimientos especializados reutilizables por el agente.
- `scripts/`: Arnés automatizado de verificación (`check-sdd-invariants.mjs` y `verify-all.mjs`).

## 2. Invariantes No Negociables (SDD v1.1)
1. **Exactamente 6 entidades de negocio:** `Bodega`, `CatalogoVino`, `LoteIngreso`, `UnidadStock`, `RackSubmarino`, `RegistroInmersion`. No inventar entidades ni atributos fuera de alcance sin aprobación explícita.
2. **Prohibida la geolocalización:** NUNCA agregar GPS, latitud, longitud, coordenadas, mapas náuticos ni profundidad en metros en esquemas SQL, DTOs, tipos ni UI.
3. **Inmutabilidad y cero borrado físico:** Ninguna operación puede ejecutar `DELETE` físico sobre `registro_inmersion` ni `auditoria_transicion_estado`. Un rack `SUMERGIDO` queda bloqueado contra modificaciones accidentales.
4. **Offline-First:** Toda acción de campo del frontend debe funcionar sin señal (persistiendo en IndexedDB y encolando en `syncQueue`) y sincronizar de forma idempotente vía `POST /api/v1/sync/batch`.
5. **UI de Campo de Alto Contraste:** Legible bajo luz solar directa (muelle/embarcación), controles táctiles mínimos `48×48px`, feedback inmediato (visual + sonoro/háptico) y sellado temporal `DD/MM/AAAA HH:mm`.

## 3. Protocolo de Verificación Obligatorio (Arnés)
Antes de dar por finalizada cualquier tarea, ejecutá el arnés completo desde la raíz del repositorio:

```bash
node scripts/verify-all.mjs
```

Para validar también contra PostgreSQL 16 real (con `docker compose up -d postgres` en `backend/`):

```bash
node scripts/verify-all.mjs --with-pg
```
