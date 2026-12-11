import type {
  EstadoRackSubmarino,
  EstadoUnidadStock,
  SemaforoCapacidad,
} from "./entities";

/**
 * Máquina de estados validada para UnidadStock (SDD Sección 5).
 * Garantiza trazabilidad estricta sin transiciones inválidas ni regresión post-inmersión.
 */
const ALLOWED_UNIDAD_TRANSITIONS: Record<EstadoUnidadStock, EstadoUnidadStock[]> = {
  EN_DEPOSITO: ["LISTO_INMERSION", "MERMA"],
  LISTO_INMERSION: ["EN_DEPOSITO", "SUMERGIDO", "MERMA"],
  SUMERGIDO: ["EXTRAIDO", "LISTO_INMERSION", "MERMA"],
  EXTRAIDO: ["LISTO_INMERSION", "MERMA"],
  MERMA: [],
};

export function canTransitionUnidadEstado(
  from: EstadoUnidadStock,
  to: EstadoUnidadStock
): boolean {
  if (from === to) return true;
  return ALLOWED_UNIDAD_TRANSITIONS[from].includes(to);
}

export function computeSemaforoCapacidad(
  estado: EstadoRackSubmarino,
  ocupado: number,
  capacidadMaxima: number
): { porcentaje: number; semaforo: SemaforoCapacidad } {
  const porcentaje =
    capacidadMaxima > 0
      ? Math.min(100, Math.round((ocupado / capacidadMaxima) * 100))
      : 0;

  if (estado === "SUMERGIDO") {
    return { porcentaje, semaforo: "SUMERGIDO" };
  }
  if (ocupado >= capacidadMaxima) {
    return { porcentaje: 100, semaforo: "ROJO" };
  }
  if (porcentaje >= 80) {
    return { porcentaje, semaforo: "AMARILLO" };
  }
  return { porcentaje, semaforo: "VERDE" };
}

export function addMonthsIso(baseIso: string, months: number): string {
  const dt = new Date(baseIso);
  dt.setMonth(dt.getMonth() + months);
  return dt.toISOString();
}
