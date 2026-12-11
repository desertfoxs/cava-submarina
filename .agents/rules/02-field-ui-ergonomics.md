# Regla 02: Ergonomía UI/UX de Campo (Muelle y Embarcación)

Aplica a toda modificación o nueva vista en `frontend/src/components/` y `frontend/src/app/`.

## Principios Obligatorios
1. **Alto Contraste Solar (Daylight-First):**
   - Mantener superficies claras de alta legibilidad (`#EEF2F6` / `#FFFFFF`), tipografía profunda (`#0B192C` / `slate-950`) y bordes definidos (`border-2`).
   - Evitar textos grises de bajo contraste, tipografías menores a `12px` (`text-xs`) o estética oscura con acentos violetas.
2. **Áreas Táctiles Amplias (`≥ 48×48px`):**
   - Todo botón, checkbox de estiba, filtro rápido, selector de rack y acción de modal debe tener `min-h-[48px]` (y `min-w-[48px]` cuando sea icónico o compacto).
3. **Semáforo Visual de Capacidad en Racks:**
   - Verde (`< 80%`): Disponible.
   - Amarillo (`>= 80%` y `< 100%`): Alerta casi lleno.
   - Rojo (`100%`): Lleno (`LLENO`).
   - Azul petróleo (`#0F4C5C`) + ícono candado: `SUMERGIDO` (bloqueado e inmutable).
4. **Feedback Inmediato y Prevención de Errores Humanos:**
   - Al marcar una unidad en el checklist: check verde animado, badge del rack y sello automático `DD/MM/AAAA HH:mm`.
   - Mantener confirmación sonora/háptica opcional vía `triggerFieldFeedback` (`src/lib/feedback.ts`).
   - Toda acción irreversible (`Sellar Inmersión del Rack`, `Confirmar Extracción`) requiere diálogo modal explícito con resumen numérico.
5. **Responsividad Split / Mobile:**
   - Desktop (`lg:`): vista dividida (Stock a la izquierda, Mapa de Racks sticky a la derecha).
   - Mobile (`< lg`): pestañas táctiles superiores con indicador visible del Rack Activo.
