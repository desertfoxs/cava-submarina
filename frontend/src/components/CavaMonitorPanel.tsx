"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Anchor,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  RotateCcw,
  Wrench,
} from "lucide-react";
import { ExtractionModal } from "@/components/ExtractionModal";
import { computeSubmergedAging } from "@/lib/date";
import type {
  EnrichedUnidadStock,
  EstadoRackSubmarino,
  ExtractionUnitResult,
  RackCapacityMetrics,
  RackSubmarino,
  TipoExtraccion,
} from "@/types/domain";

interface CavaMonitorPanelProps {
  racks: RackSubmarino[];
  rackMetricsMap: Map<string, RackCapacityMetrics>;
  enrichedUnidades: EnrichedUnidadStock[];
  onExtractRack: (
    rackId: string,
    tipoExtraccion: TipoExtraccion,
    estadoDestinoRack: Extract<EstadoRackSubmarino, "DISPONIBLE" | "EN_MANTENIMIENTO">,
    resultados: ExtractionUnitResult[]
  ) => void;
  onRehabilitateUnit: (unidadId: string) => void;
  onSetRackMaintenance: (
    rackId: string,
    estado: "DISPONIBLE" | "EN_MANTENIMIENTO"
  ) => void;
}

export function CavaMonitorPanel({
  racks,
  rackMetricsMap,
  enrichedUnidades,
  onExtractRack,
  onRehabilitateUnit,
  onSetRackMaintenance,
}: CavaMonitorPanelProps) {
  const [extractingRackId, setExtractingRackId] = useState<string | null>(null);

  const submergedRacks = useMemo(
    () => racks.filter((r) => r.estado === "SUMERGIDO"),
    [racks]
  );

  const maintenanceRacks = useMemo(
    () => racks.filter((r) => r.estado === "EN_MANTENIMIENTO"),
    [racks]
  );

  const extractedAndMerma = useMemo(
    () =>
      enrichedUnidades.filter(
        (u) => u.unidad.estado === "EXTRAIDO" || u.unidad.estado === "MERMA"
      ),
    [enrichedUnidades]
  );

  const totalBotellasBajoAgua = useMemo(
    () =>
      submergedRacks.reduce(
        (sum, rack) => sum + (rackMetricsMap.get(rack.id)?.ocupado ?? 0),
        0
      ),
    [submergedRacks, rackMetricsMap]
  );

  const extractingRack = racks.find((r) => r.id === extractingRackId) ?? null;
  const extractingMetrics = extractingRack
    ? rackMetricsMap.get(extractingRack.id) ?? null
    : null;

  return (
    <div className="space-y-5">
      {/* Cabecera Resumen del Monitor */}
      <section className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
            <Anchor className="w-5 h-5 text-[#0F4C5C]" />
            <span>3. Monitor de Cava Submarina y Extracción</span>
          </h2>
          <p className="text-xs font-semibold text-slate-700 mt-0.5">
            Seguimiento de días bajo el agua, alertas de extracción estimada y control de calidad al izaje (EXTRAÍDO / MERMA).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold tabular-nums">
          <span className="px-3 py-2 rounded-xl bg-[#0F4C5C] text-white">
            Racks Sumergidos: {submergedRacks.length}
          </span>
          <span className="px-3 py-2 rounded-xl bg-slate-100 border-2 border-slate-300 text-slate-900">
            Botellas en Cava: {totalBotellasBajoAgua}
          </span>
          <span className="px-3 py-2 rounded-xl bg-emerald-100 border-2 border-emerald-400 text-emerald-950">
            Extraídas: {extractedAndMerma.filter((u) => u.unidad.estado === "EXTRAIDO").length}
          </span>
          <span className="px-3 py-2 rounded-xl bg-rose-100 border-2 border-rose-400 text-rose-950">
            Mermas: {extractedAndMerma.filter((u) => u.unidad.estado === "MERMA").length}
          </span>
        </div>
      </section>

      {/* Tarjetas de Racks Actualmente Sumergidos */}
      {submergedRacks.length === 0 ? (
        <div className="bg-white border-2 border-slate-300 rounded-2xl p-8 text-center space-y-2">
          <p className="text-base font-black text-slate-900">
            No hay racks actualmente en estado SUMERGIDO
          </p>
          <p className="text-sm font-semibold text-slate-600">
            Sellá la inmersión de un rack desde el módulo 2 para monitorear su crianza submarina aquí.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {submergedRacks.map((rack) => {
            const metrics = rackMetricsMap.get(rack.id);
            if (!metrics) return null;
            const aging = computeSubmergedAging(
              metrics.fechaFondeo ?? "01/12/2026 09:00",
              metrics.fechaExtraccionEstimada ?? "01/06/2027 09:00"
            );

            const alertBadge =
              aging.alerta === "LISTA_PARA_EXTRACCION"
                ? "bg-rose-600 text-white border-rose-900"
                : aging.alerta === "PROXIMA_EXTRACCION"
                  ? "bg-amber-400 text-slate-950 border-slate-950"
                  : "bg-cyan-950 text-cyan-100 border-cyan-800";

            const alertLabel =
              aging.alerta === "LISTA_PARA_EXTRACCION"
                ? "LISTA PARA EXTRACCIÓN"
                : aging.alerta === "PROXIMA_EXTRACCION"
                  ? `PRÓXIMA EXTRACCIÓN (${aging.diasRestantes} días)`
                  : `EN CRIANZA (${aging.diasRestantes} días rest.)`;

            return (
              <article
                key={rack.id}
                className="bg-white border-2 border-slate-400 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-black text-slate-950">
                        {rack.codigo_rack}
                      </h3>
                      <p className="text-xs font-bold text-slate-700">{rack.nombre}</p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg border-2 text-xs font-black flex items-center gap-1.5 ${alertBadge}`}
                    >
                      {aging.alerta === "EN_CURSO" ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>{alertLabel}</span>
                    </span>
                  </div>

                  {/* Indicadores de Crianza Submarina */}
                  <div className="grid grid-cols-3 gap-2 bg-slate-100 border-2 border-slate-300 rounded-xl p-3 text-center">
                    <div>
                      <span className="block text-xs font-bold text-slate-600">Bajo agua</span>
                      <strong className="text-lg font-black text-slate-950 tabular-nums">
                        {aging.diasBajoAgua} d
                      </strong>
                      <span className="block text-xs font-semibold text-slate-600">
                        ({aging.mesesBajoAgua} meses)
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-slate-600">Estiba</span>
                      <strong className="text-lg font-black text-slate-950 tabular-nums">
                        {metrics.ocupado} bot.
                      </strong>
                      <span className="block text-xs font-semibold text-slate-600">
                        {metrics.loadedItems.length} unid.
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs font-bold text-slate-600">Avance</span>
                      <strong className="text-lg font-black text-[#0F4C5C] tabular-nums">
                        {aging.progresoPct}%
                      </strong>
                      <span className="block text-xs font-semibold text-slate-600">del ciclo</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-mono font-bold text-slate-700 tabular-nums">
                      <span>Fondeo: {metrics.fechaFondeo}</span>
                      <span>Est.: {metrics.fechaExtraccionEstimada}</span>
                    </div>
                    <div className="w-full h-3.5 rounded-full bg-slate-200 border border-slate-400 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          aging.alerta === "LISTA_PARA_EXTRACCION"
                            ? "bg-rose-600"
                            : aging.alerta === "PROXIMA_EXTRACCION"
                              ? "bg-amber-500"
                              : "bg-[#0F4C5C]"
                        }`}
                        style={{ width: `${Math.max(4, aging.progresoPct)}%` }}
                      />
                    </div>
                  </div>

                  {/* Contenido del Rack */}
                  <div className="space-y-1.5">
                    {metrics.loadedItems.map(({ unidad, vino, bodega }) => (
                      <div
                        key={unidad.id}
                        className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-black text-slate-900">
                            {unidad.codigo_qr}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="font-bold text-slate-800">
                            {bodega?.nombre} — {vino?.etiqueta} {vino?.añada}
                          </span>
                        </div>
                        <span className="font-black text-slate-900 shrink-0">
                          {unidad.cantidad_botellas} bot.
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setExtractingRackId(rack.id)}
                  className="w-full min-h-[52px] rounded-xl bg-[#0C2D48] hover:bg-[#081F33] text-white border-2 border-slate-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ArrowUpFromLine className="w-5 h-5" />
                  <span>Registrar Extracción y Control de Calidad</span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Racks en Mantenimiento (con opción directa para volver a habilitar) */}
      {maintenanceRacks.length > 0 && (
        <section className="bg-amber-50 border-2 border-amber-500 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-950 flex items-center gap-2">
                <Wrench className="w-5 h-5 text-amber-800" />
                <span>Racks en Mantenimiento ({maintenanceRacks.length})</span>
              </h3>
              <p className="text-xs font-bold text-slate-700">
                Cuando finalice la limpieza o revisión estructural, habilitá el rack para que vuelva a estar disponible en el Checklist 2.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {maintenanceRacks.map((rack) => (
              <div
                key={rack.id}
                className="bg-white border-2 border-amber-400 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-slate-950">{rack.codigo_rack}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-200 border border-slate-500 text-slate-900 text-xs font-black">
                      EN_MANTENIMIENTO
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-700 mt-0.5">
                    {rack.nombre} · Capacidad {rack.capacidad_maxima} bot.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetRackMaintenance(rack.id, "DISPONIBLE")}
                  className="min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white border-2 border-emerald-950 font-black text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Habilitar Rack</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Historial Comercial de Unidades Extraídas y Mermas */}
      <section className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <h3 className="text-base font-black text-slate-950">
          Stock Extraído (Disponibilidad Comercial) y Registro de Mermas ({extractedAndMerma.length})
        </h3>
        {extractedAndMerma.length === 0 ? (
          <p className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            Aún no se registraron extracciones. Probá extraer <strong className="text-slate-900">RACK-B02</strong> arriba para validar el control de calidad (`EXTRAIDO` / `MERMA`).
          </p>
        ) : (
          <div className="overflow-x-auto border-2 border-slate-300 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-900 text-white">
                <tr>
                  <th className="p-2.5 font-extrabold">QR</th>
                  <th className="p-2.5 font-extrabold">Bodega / Vino</th>
                  <th className="p-2.5 font-extrabold">Formato</th>
                  <th className="p-2.5 font-extrabold">Fondeo → Extracción Real</th>
                  <th className="p-2.5 font-extrabold">Resultado Calidad</th>
                  <th className="p-2.5 font-extrabold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-semibold text-slate-900">
                {extractedAndMerma.map(({ unidad, vino, bodega, registro }) => (
                  <tr key={unidad.id} className="bg-white">
                    <td className="p-2.5 font-mono font-bold">{unidad.codigo_qr}</td>
                    <td className="p-2.5">
                      <span className="font-black">{bodega.nombre}</span> · {vino.etiqueta}{" "}
                      {vino.añada}
                    </td>
                    <td className="p-2.5">
                      {unidad.tipo === "CAJA"
                        ? `Caja ×${unidad.cantidad_botellas}`
                        : "Botella ×1"}
                    </td>
                    <td className="p-2.5 font-mono tabular-nums">
                      {registro?.fecha_inmersion ?? "—"} →{" "}
                      <strong>{registro?.fecha_extraccion_real ?? "—"}</strong>
                    </td>
                    <td className="p-2.5">
                      {unidad.estado === "EXTRAIDO" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-500 text-emerald-950 font-black">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          EXTRAÍDO (Comercial)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 border border-rose-500 text-rose-950 font-black">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          MERMA
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-right">
                      {unidad.estado === "EXTRAIDO" ? (
                        <button
                          type="button"
                          onClick={() => onRehabilitateUnit(unidad.id)}
                          className="min-h-[48px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-[#0052CC] text-[#0052CC] hover:text-white border-2 border-[#0052CC] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Volver a Inmersión</span>
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-slate-500">Sin acción</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ExtractionModal
        key={extractingRack?.id ?? "closed"}
        rack={extractingRack}
        metrics={extractingMetrics}
        onClose={() => setExtractingRackId(null)}
        onConfirm={(rackId, tipoExtraccion, destinoRack, resultados) => {
          onExtractRack(rackId, tipoExtraccion, destinoRack, resultados);
          setExtractingRackId(null);
        }}
      />
    </div>
  );
}
