---
name: db-migration-safe
description: Procedimiento seguro para crear migraciones SQL en PostgreSQL 16 (backend/db/migrations/) preservando integridad referencial ON DELETE RESTRICT, triggers de capacidad y prohibición de DELETE físico.
---
# Skill: Migraciones Seguras en PostgreSQL 16

## Cuándo usar esta skill
- Al crear una nueva migración `00X_*.sql` en `backend/db/migrations/` o actualizar `backend/db/seeds/`.

## Reglas de Diseño SQL
1. **Migraciones aditivas y transaccionales:** envolver siempre en `BEGIN; ... COMMIT;`.
2. **No modificar migraciones ya aplicadas en producción:** crear un archivo secuencial nuevo (`003_...sql`) y montarlo en `backend/docker-compose.yml` si debe ejecutarse en inicialización limpia.
3. **Integridad referencial estricta:** usar siempre `ON DELETE RESTRICT` (nunca `ON DELETE CASCADE` sobre tablas de inventario o inmersión).
4. **Preservar triggers de inmutabilidad:**
   - `trg_no_delete_registro_inmersion`
   - `trg_no_delete_auditoria`
   - `trg_validar_capacidad_rack`
   - `trg_proteger_registro_sellado`
   - `trg_auditar_unidad_stock` y `trg_auditar_rack_submarino`
5. **Validación en PostgreSQL real:**
   ```bash
   cd backend
   docker compose down -v && docker compose up -d postgres
   cd ..
   node scripts/verify-all.mjs --with-pg
   ```
