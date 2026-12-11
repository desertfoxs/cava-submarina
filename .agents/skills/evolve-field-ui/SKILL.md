---
name: evolve-field-ui
description: Guía para modificar, rediseñar o extender componentes del frontend Next.js (cava-submarina) preservando el diseño de alto contraste solar, áreas táctiles >=48px, persistencia IndexedDB Offline-First y contratos SDD v1.1.
---
# Skill: Evolucionar la Interfaz de Campo (Frontend PWA)

## Cuándo usar esta skill
- Cuando el usuario pida ajustes visuales, nuevos filtros, cambios de layout, mejoras de accesibilidad o nuevas vistas dentro de `frontend/`.

## Arquitectura de Capas (Respetar Desacoplamiento)
- `frontend/src/types/domain.ts`: Contrato estricto SDD v1.1 (no agregar lógica UI aquí).
- `frontend/src/hooks/useImmersionStore.ts`: Única fuente de verdad para estado, transiciones, IndexedDB y cola `syncQueue`.
- `frontend/src/lib/`: Utilidades puras (`storage.ts`, `apiClient.ts`, `date.ts`, `feedback.ts`).
- `frontend/src/components/`: Componentes presentacionales/operativos desacoplados por módulo (`RecepcionPanel`, `StockPanel`, `RackMapPanel`, `CavaMonitorPanel`, modales).

## Checklist de Modificación Segura
1. **No romper el modo Offline:** toda acción que mute datos debe pasar por `useImmersionStore.ts` para garantizar guardado automático en IndexedDB y registro en `syncQueue`.
2. **Validar ergonomía de campo:**
   - Todos los controles interactivos nuevos deben tener `min-h-[48px]`.
   - Mantener contraste WCAG AAA para uso bajo sol directo.
   - Probar mentalmente tanto el layout desktop (`lg:`) como el layout mobile (`< lg`).
3. **Respetar el alcance:** no mostrar campos de GPS, mapas náuticos ni profundidad.
4. **Verificar al terminar:** ejecutar `node scripts/verify-all.mjs` y confirmar cero errores de TypeScript, ESLint y `next build`.
