# Regla 01: Invariantes de Dominio SDD v1.1

Estas reglas aplican a cualquier cambio en `frontend/`, `backend/` o `backend/db/`.

## Entidades Permitidas (Alcance Estricto)
Trabajar exclusivamente sobre las 6 entidades de negocio del SDD v1.1:
1. `Bodega` (`id`, `nombre`, `region`, `contacto`)
2. `CatalogoVino` (`id`, `bodega_id`, `etiqueta`, `varietal`, `añada`/`anada`, `volumen_ml`)
3. `LoteIngreso` (`id`, `vino_id`, `fecha_ingreso`, `remito`, `observaciones`)
4. `UnidadStock` (`id`, `lote_id`, `codigo_qr`, `tipo`, `cantidad_botellas`, `estado`)
5. `RackSubmarino` (`id`, `codigo_rack`, `nombre`, `capacidad_maxima`, `estado`)
6. `RegistroInmersion` (`id`, `unidad_id`, `rack_id`, `fecha_inmersion`, `fecha_extraccion_estimada`, `fecha_extraccion_real`, `operario_id`)

*(Solo se permiten tablas/estructuras técnicas auxiliares para auditoría append-only e idempotencia offline).*

## Prohibición de Geolocalización
- **NUNCA** agregar campos de coordenadas GPS, latitud, longitud, profundidad en metros, batimetría ni mapas náuticos en `RackSubmarino`, en la API ni en la interfaz.
- El enfoque del sistema es **100% logístico por rack y capacidad**.

## Máquina de Estados y Reglas de Capacidad
- `UnidadStock.estado`: `EN_DEPOSITO` → `LISTO_INMERSION` → `SUMERGIDO` → `EXTRAIDO` | `MERMA`.
- `RackSubmarino.estado`: `DISPONIBLE` | `LLENO` | `SUMERGIDO` | `EN_MANTENIMIENTO`.
- `BOTELLA` siempre equivale a `cantidad_botellas = 1`; `CAJA` siempre requiere `cantidad_botellas >= 2`.
- Nunca permitir asignar una unidad a un rack si `ocupado + unidad.cantidad_botellas > rack.capacidad_maxima`.
- Mantener sincronizados los enums de `frontend/src/types/domain.ts`, `backend/src/domain/entities.ts` y `backend/db/migrations/001_initial_schema.sql`.
