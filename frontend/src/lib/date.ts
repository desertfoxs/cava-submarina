/**
 * Utilidades de sellado temporal y cálculos de crianza submarina (DD/MM/AAAA HH:mm)
 */
export function formatDateTime(dateInput: Date | string = new Date()): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function addMonthsFormatted(dateInput: Date, months: number): string {
  const next = new Date(dateInput.getTime());
  next.setMonth(next.getMonth() + months);
  return formatDateTime(next);
}

/**
 * Parsea tanto "DD/MM/AAAA HH:mm" como ISO-8601 a objeto Date válido.
 */
export function parseFieldDate(value: string): Date {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(value.trim());
  if (match) {
    const [, dd, mm, yyyy, hh, min] = match;
    return new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min));
  }
  const fallback = new Date(value);
  return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
}

export function computeSubmergedAging(
  fechaInmersion: string,
  fechaExtraccionEstimada: string,
  now: Date = new Date()
): {
  diasBajoAgua: number;
  mesesBajoAgua: number;
  diasRestantes: number;
  progresoPct: number;
  alerta: "EN_CURSO" | "PROXIMA_EXTRACCION" | "LISTA_PARA_EXTRACCION";
} {
  const startMs = parseFieldDate(fechaInmersion).getTime();
  const targetMs = parseFieldDate(fechaExtraccionEstimada).getTime();
  const nowMs = now.getTime();

  const msPerDay = 1000 * 60 * 60 * 24;
  const diasBajoAgua = Math.max(0, Math.floor((nowMs - startMs) / msPerDay));
  const mesesBajoAgua = Number((diasBajoAgua / 30).toFixed(1));
  const diasRestantes = Math.ceil((targetMs - nowMs) / msPerDay);

  const totalSpan = Math.max(msPerDay, targetMs - startMs);
  const progresoPct = Math.min(100, Math.max(0, Math.round(((nowMs - startMs) / totalSpan) * 100)));

  const alerta =
    diasRestantes <= 0
      ? "LISTA_PARA_EXTRACCION"
      : diasRestantes <= 15
        ? "PROXIMA_EXTRACCION"
        : "EN_CURSO";

  return {
    diasBajoAgua,
    mesesBajoAgua,
    diasRestantes,
    progresoPct,
    alerta,
  };
}
