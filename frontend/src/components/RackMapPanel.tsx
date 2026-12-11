"use client";

import { ArrowRight, ChevronDown, Lock, Wrench } from "lucide-react";
import type { RackCapacityMetrics, RackSubmarino } from "@/types/domain";

interface RackMapPanelProps {
  racks: RackSubmarino[];
  maintenanceCount: number;
  rackMetricsMap: Map<string, RackCapacityMetrics>;
  activeRackId: string | null;
  expandedRackIds: string[];
  onSelectRack: (rackId: string) => void;
  onToggleExpand: (rackId: string) => void;
  onRemoveUnit: (unidadId: string) => void;
  onOpenSealModal: (rackId: string) => void;
  onSetRackMaintenance: (
    rackId: string,
    estado: "DISPONIBLE" | "EN_MANTENIMIENTO"
  ) => void;
  onGoToMonitor: () => void;
}

export function RackMapPanel({
  racks,
  maintenanceCount,
  rackMetricsMap,
  activeRackId,
  expandedRackIds,
  onSelectRack,
  onToggleExpand,
  onRemoveUnit,
  onOpenSealModal,
  onSetRackMaintenance,
  onGoToMonitor,
}: RackMapPanelProps) {
  const operationalRacks = racks.filter((r) => r.estado !== "EN_MANTENIMIENTO");

  return (
    <section className="space-y-3.5" aria-label="Mapa Visual de Racks">
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-3.5 sm:p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-950">
              2. Mapa Visual de Racks
            </h2>
            <p className="text-xs font-semibold text-slate-700">
              Seleccioná un rack activo para estibar. Sellá al completar el fondeo.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold tabular-nums">
            {operationalRacks.length} racks
          </span>
        </div>

        {/* Semáforo de Capacidad */}
        <div className="flex flex-wrap items-center gap-2.5 mt-3 pt-2.5 border-t border-slate-200 text-xs font-extrabold">
          <span className="inline-flex items-center gap-1.5 text-emerald-900">
            <span className="w-3 h-3 rounded-full bg-emerald-600" />
            Disponible
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-900">
            <span className="w-3 h-3 rounded-full bg-amber-500" />
            &gt;80% Alerta
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-900">
            <span className="w-3 h-3 rounded-full bg-rose-600" />
            Lleno (100%)
          </span>
          <span className="inline-flex items-center gap-1.5 text-cyan-950">
            <span className="w-3 h-3 rounded-full bg-[#0F4C5C]" />
            Sumergido
          </span>
        </div>
      </div>

      <div className="space-y-3">
        {operationalRacks.length === 0 && (
          <div className="bg-white border-2 border-slate-300 rounded-2xl p-6 text-center space-y-1.5">
            <p className="text-sm font-black text-slate-900">
              No hay racks operativos disponibles en este momento
            </p>
            <p className="text-xs font-semibold text-slate-600">
              Revisá los racks en mantenimiento en la sección 3 o creá un nuevo rack desde Gestión de Racks.
            </p>
          </div>
        )}
        {operationalRacks.map((rack) => {
          const metrics = rackMetricsMap.get(rack.id);
          if (!metrics) return null;

          const isSubmerged = rack.estado === "SUMERGIDO";
          const isMaintenance = rack.estado === "EN_MANTENIMIENTO";
          const isLocked = isSubmerged || isMaintenance;
          const isActive = activeRackId === rack.id && !isLocked;
          const isExpanded = expandedRackIds.includes(rack.id);

          const barColor = isMaintenance
            ? "bg-slate-500"
            : metrics.semaphore === "SUBMERGED"
              ? "bg-[#0F4C5C]"
              : metrics.semaphore === "RED"
                ? "bg-rose-600"
                : metrics.semaphore === "YELLOW"
                  ? "bg-amber-500"
                  : "bg-emerald-600";

          const badgeStyle = isMaintenance
            ? "bg-slate-200 text-slate-900 border-slate-500"
            : metrics.semaphore === "SUBMERGED"
              ? "bg-[#0F4C5C] text-white border-[#08303B]"
              : metrics.semaphore === "RED"
                ? "bg-rose-100 text-rose-950 border-rose-500"
                : metrics.semaphore === "YELLOW"
                  ? "bg-amber-100 text-amber-950 border-amber-500"
                  : "bg-emerald-100 text-emerald-950 border-emerald-500";

          const statusLabel = isMaintenance
            ? "EN MANTENIMIENTO"
            : metrics.semaphore === "SUBMERGED"
              ? "SUMERGIDO · SELLADO"
              : metrics.semaphore === "RED"
                ? "LLENO (100%)"
                : metrics.semaphore === "YELLOW"
                  ? `CASI LLENO (${metrics.porcentaje}%)`
                  : `DISPONIBLE (${metrics.porcentaje}%)`;

          return (
            <article
              key={rack.id}
              className={`rounded-2xl overflow-hidden shadow-sm transition-all ${
                isLocked
                  ? "bg-slate-100 border-2 border-slate-600"
                  : isActive
                    ? "bg-white border-[3px] border-[#0052CC] ring-4 ring-[#0052CC]/15"
                    : "bg-white border-2 border-slate-300"
              }`}
            >
              <div className="p-3.5 sm:p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectRack(rack.id)}
                    className="text-left flex-1 min-w-0 min-h-[48px] cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base sm:text-lg font-black tracking-tight text-slate-950 group-hover:text-[#0052CC]">
                        {rack.codigo_rack}
                      </span>
                      {isActive && (
                        <span className="px-2 py-0.5 rounded-md bg-[#0052CC] text-white text-xs font-black uppercase">
                          Activo para carga
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">
                      {rack.nombre}
                    </p>
                  </button>

                  <span
                    className={`px-2.5 py-1 rounded-lg border-2 text-xs font-black shrink-0 ${badgeStyle}`}
                  >
                    {statusLabel}
                  </span>
                </div>

                {/* Barra de Progreso Dinámica + Contador */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-black tabular-nums text-slate-950">
                      {metrics.ocupado} / {rack.capacidad_maxima}{" "}
                      <span className="text-xs font-bold text-slate-600">botellas</span>
                    </span>
                    <span className="text-xs font-bold text-slate-700 tabular-nums">
                      {metrics.cajasCount}{" "}
                      {metrics.cajasCount === 1 ? "caja" : "cajas"} ·{" "}
                      {metrics.botellasCount}{" "}
                      {metrics.botellasCount === 1 ? "bot. suelta" : "bot. sueltas"}
                    </span>
                  </div>

                  <div
                    className="w-full h-4 rounded-full bg-slate-200 border border-slate-400 overflow-hidden"
                    role="progressbar"
                    aria-valuenow={metrics.ocupado}
                    aria-valuemin={0}
                    aria-valuemax={rack.capacidad_maxima}
                    aria-label={`Capacidad de ${rack.codigo_rack}`}
                  >
                    <div
                      className={`h-full ${barColor} transition-all duration-300`}
                      style={{ width: `${metrics.porcentaje}%` }}
                    />
                  </div>

                  {isSubmerged && metrics.fechaFondeo ? (
                    <p className="text-xs font-extrabold text-[#0F4C5C] font-mono tabular-nums pt-0.5">
                      Fecha oficial de fondeo: {metrics.fechaFondeo}
                    </p>
                  ) : (
                    <p className="text-xs font-bold text-slate-600">
                      Espacio libre:{" "}
                      <strong className="text-slate-950">
                        {rack.capacidad_maxima - metrics.ocupado} bot.
                      </strong>{" "}
                      · Estado en muelle
                    </p>
                  )}
                </div>

                {/* Controles Táctiles del Rack (>= 48px) */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!isLocked && !isActive && (
                    <button
                      type="button"
                      onClick={() => onSelectRack(rack.id)}
                      className="min-h-[48px] flex-1 px-3 py-2 rounded-xl bg-blue-50 hover:bg-[#0052CC] text-[#0052CC] hover:text-white border-2 border-[#0052CC] font-extrabold text-xs sm:text-sm cursor-pointer transition-colors"
                    >
                      Usar como Rack Activo
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleExpand(rack.id)}
                    className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border-2 border-slate-400 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Contenido ({metrics.loadedItems.length})</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {!isLocked ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSealModal(rack.id)}
                        disabled={metrics.loadedItems.length === 0}
                        className={`min-h-[48px] flex-1 px-3.5 py-2 rounded-xl font-black text-xs sm:text-sm border-2 flex items-center justify-center gap-1.5 transition-colors ${
                          metrics.loadedItems.length === 0
                            ? "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
                            : "bg-[#0C2D48] hover:bg-[#081F33] text-white border-slate-950 cursor-pointer"
                        }`}
                      >
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>Sellar Inmersión del Rack</span>
                      </button>
                      {metrics.loadedItems.length === 0 && (
                        <button
                          type="button"
                          onClick={() => onSetRackMaintenance(rack.id, "EN_MANTENIMIENTO")}
                          className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-amber-100 text-slate-900 border-2 border-slate-400 hover:border-amber-600 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          title="Enviar rack vacío a mantenimiento"
                        >
                          <Wrench className="w-4 h-4 shrink-0" />
                          <span>Mantenimiento</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="min-h-[48px] flex-1 px-3 py-2 rounded-xl bg-slate-200 border-2 border-slate-400 text-slate-800 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                      <Lock className="w-4 h-4" />
                      <span>Bloqueado · Inmutable</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Contenido Desplegable */}
              {isExpanded && (
                <div className="border-t-2 border-slate-300 bg-slate-50 p-3 space-y-2">
                  {metrics.loadedItems.length === 0 ? (
                    <p className="text-xs font-bold text-slate-600 py-2 text-center">
                      Sin unidades cargadas aún en {rack.codigo_rack}.
                    </p>
                  ) : (
                    metrics.loadedItems.map(({ unidad, registro, vino }) => (
                      <div
                        key={unidad.id}
                        className="bg-white border-2 border-slate-300 rounded-xl p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-black text-slate-950">
                              {unidad.codigo_qr}
                            </span>
                            <span className="text-xs font-extrabold px-1.5 py-0.5 rounded bg-slate-200 text-slate-900">
                              {unidad.tipo === "CAJA"
                                ? `Caja ×${unidad.cantidad_botellas}`
                                : "1 Bot."}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-800 truncate mt-0.5">
                            {vino ? `${vino.etiqueta} ${vino.añada}` : unidad.lote_id}
                          </p>
                          <p className="text-xs font-mono font-semibold text-slate-600 tabular-nums">
                            Estiba: {registro.fecha_inmersion}
                          </p>
                        </div>

                        {!isSubmerged ? (
                          <button
                            type="button"
                            onClick={() => onRemoveUnit(unidad.id)}
                            className="min-h-[48px] min-w-[48px] px-2.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border-2 border-rose-400 font-extrabold text-xs shrink-0 cursor-pointer transition-colors"
                            aria-label={`Quitar ${unidad.codigo_qr} de ${rack.codigo_rack}`}
                          >
                            Quitar
                          </button>
                        ) : (
                          <span className="text-xs font-black text-[#0F4C5C] px-2 py-1 rounded bg-cyan-100 border border-cyan-400 shrink-0">
                            Sellado
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {maintenanceCount > 0 && (
        <div className="bg-amber-50 border-2 border-amber-500 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
            <Wrench className="w-4 h-4 shrink-0 text-amber-800" />
            <span>
              {maintenanceCount}{" "}
              {maintenanceCount === 1
                ? "rack en mantenimiento (no disponible para carga)."
                : "racks en mantenimiento (no disponibles para carga)."}
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToMonitor}
            className="min-h-[48px] px-3.5 rounded-xl bg-white hover:bg-amber-200 text-slate-950 border-2 border-amber-600 font-black text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>Habilitar en 3. Monitor</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
}
