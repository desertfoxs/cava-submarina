"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { addMonthsFormatted, formatDateTime } from "@/lib/date";
import type { RackCapacityMetrics, RackSubmarino } from "@/types/domain";

interface SealConfirmationModalProps {
  rack: RackSubmarino | null;
  metrics: RackCapacityMetrics | null;
  onClose: () => void;
  onConfirm: (rackId: string, months: number) => void;
}

export function SealConfirmationModal({
  rack,
  metrics,
  onClose,
  onConfirm,
}: SealConfirmationModalProps) {
  const [months, setMonths] = useState<number>(6);

  if (!rack || !metrics) return null;

  const now = new Date();
  const nowStr = formatDateTime(now);
  const estStr = addMonthsFormatted(now, months);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seal-modal-title"
    >
      <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block px-2.5 py-0.5 rounded bg-amber-300 text-slate-950 font-black text-xs uppercase mb-1">
              Confirmación irreversible
            </span>
            <h3
              id="seal-modal-title"
              className="text-xl font-black text-slate-950"
            >
              Sellar Inmersión — {rack.codigo_rack}
            </h3>
            <p className="text-xs font-bold text-slate-700 mt-0.5">
              {rack.nombre}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar diálogo"
            className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 flex items-center justify-center text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 bg-slate-100 border-2 border-slate-300 rounded-xl p-3 text-sm">
          <div>
            <span className="block text-xs font-bold text-slate-600">
              Unidades cargadas
            </span>
            <strong className="text-lg font-black text-slate-950 tabular-nums">
              {metrics.loadedItems.length} ({metrics.cajasCount} cajas,{" "}
              {metrics.botellasCount} bot.)
            </strong>
          </div>
          <div>
            <span className="block text-xs font-bold text-slate-600">
              Ocupación final
            </span>
            <strong className="text-lg font-black text-slate-950 tabular-nums">
              {metrics.ocupado} / {rack.capacidad_maxima} bot. (
              {metrics.porcentaje}%)
            </strong>
          </div>
          <div className="col-span-2 pt-2 border-t border-slate-300">
            <span className="block text-xs font-bold text-slate-600">
              Fecha/Hora oficial de fondeo
            </span>
            <strong className="font-mono text-base font-black text-[#0C2D48] tabular-nums">
              {nowStr}
            </strong>
          </div>
        </div>

        <div>
          <label
            htmlFor="seal-months-select"
            className="block text-xs font-extrabold text-slate-800 mb-1"
          >
            Crianza submarina estimada (define{" "}
            <code className="font-mono">fecha_extraccion_estimada</code>)
          </label>
          <select
            id="seal-months-select"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-extrabold text-sm text-slate-950"
          >
            {[3, 6, 9, 12, 18].map((m) => (
              <option key={m} value={m}>
                {m} meses (extracción est.: {addMonthsFormatted(now, m)})
              </option>
            ))}
          </select>
          <p className="text-xs font-bold text-slate-600 mt-1">
            Extracción estimada resultante:{" "}
            <span className="font-mono text-slate-900">{estStr}</span>
          </p>
        </div>

        <p className="text-xs font-bold text-rose-950 bg-rose-100 border-2 border-rose-400 rounded-xl p-3">
          Al confirmar, el rack y sus {metrics.loadedItems.length} unidades
          pasarán a estado <strong>SUMERGIDO</strong> y quedarán bloqueados
          contra modificaciones accidentales.
        </p>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded-xl border-2 border-slate-400 bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-sm cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(rack.id, months)}
            className="min-h-[48px] rounded-xl border-2 border-slate-950 bg-[#0C2D48] hover:bg-[#081F33] text-white font-black text-sm cursor-pointer"
          >
            Confirmar Sellado
          </button>
        </div>
      </div>
    </div>
  );
}
