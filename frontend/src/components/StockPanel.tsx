"use client";

import { useMemo, useState } from "react";
import { Lock, Search } from "lucide-react";
import type {
  Bodega,
  EnrichedUnidadStock,
  RackSubmarino,
  TipoUnidadStock,
} from "@/types/domain";

type FiltroAsignacion = "ALL" | "PENDIENTE" | "ASIGNADO" | "SUMERGIDO";

interface StockPanelProps {
  bodegas: Bodega[];
  unidades: EnrichedUnidadStock[];
  activeRack: RackSubmarino | null;
  justCheckedUnitId: string | null;
  onToggleUnit: (unidadId: string) => void;
}

export function StockPanel({
  bodegas,
  unidades,
  activeRack,
  justCheckedUnitId,
  onToggleUnit,
}: StockPanelProps) {
  const [filterBodega, setFilterBodega] = useState<string>("ALL");
  const [filterTipo, setFilterTipo] = useState<"ALL" | TipoUnidadStock>("ALL");
  const [filterAsignacion, setFilterAsignacion] = useState<FiltroAsignacion>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unidades
      .filter(({ unidad, lote, vino, bodega, registro }) => {
        const hasActiveReg = Boolean(registro && registro.fecha_extraccion_real === null);
        if (unidad.estado !== "LISTO_INMERSION" && unidad.estado !== "SUMERGIDO") return false;
        if (filterBodega !== "ALL" && bodega.id !== filterBodega) return false;
        if (filterTipo !== "ALL" && unidad.tipo !== filterTipo) return false;
        if (filterAsignacion === "PENDIENTE" && (hasActiveReg || unidad.estado === "SUMERGIDO"))
          return false;
        if (filterAsignacion === "ASIGNADO" && (!hasActiveReg || unidad.estado === "SUMERGIDO"))
          return false;
        if (filterAsignacion === "SUMERGIDO" && unidad.estado !== "SUMERGIDO") return false;
        if (q) {
          const hay = [
            unidad.codigo_qr,
            vino.etiqueta,
            vino.varietal,
            String(vino.añada),
            bodega.nombre,
            lote.id,
            lote.remito,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank = (x: EnrichedUnidadStock) => {
          const active = Boolean(x.registro && x.registro.fecha_extraccion_real === null);
          return x.unidad.estado === "SUMERGIDO" ? 2 : active ? 1 : 0;
        };
        return rank(a) - rank(b);
      });
  }, [unidades, filterBodega, filterTipo, filterAsignacion, searchQuery]);

  return (
    <section className="space-y-3.5" aria-label="Stock listo para inmersión">
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-950">
              1. Stock Listo para Inmersión
            </h2>
            <p className="text-xs font-semibold text-slate-700">
              Tocá una unidad para asignarla al rack activo (
              {activeRack ? activeRack.codigo_rack : "seleccioná un rack"}).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold tabular-nums">
            {filteredUnits.length}{" "}
            {filteredUnits.length === 1 ? "unidad" : "unidades"}
          </span>
        </div>

        {/* Filtros de Bodega y Búsqueda */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <label
              htmlFor="filter-bodega"
              className="block text-xs font-extrabold text-slate-700 mb-1"
            >
              Bodega
            </label>
            <select
              id="filter-bodega"
              value={filterBodega}
              onChange={(e) => setFilterBodega(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-slate-950 font-bold text-sm focus:border-[#0052CC] focus:outline-none"
            >
              <option value="ALL">Todas las bodegas ({bodegas.length})</option>
              {bodegas.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-7">
            <label
              htmlFor="search-stock"
              className="block text-xs font-extrabold text-slate-700 mb-1"
            >
              Buscar QR, vino, varietal o remito
            </label>
            <div className="relative">
              <input
                id="search-stock"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ej. QR-CAT-22, Malbec, LOT-2026-03..."
                className="w-full min-h-[48px] pl-10 pr-3 rounded-xl border-2 border-slate-400 bg-white text-slate-950 font-semibold text-sm placeholder:text-slate-500 focus:border-[#0052CC] focus:outline-none"
              />
              <Search className="w-5 h-5 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Filtros Táctiles Rápidos (>= 48px) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filtrar por tipo de unidad"
          >
            {(
              [
                { key: "ALL", label: "Todos" },
                { key: "CAJA", label: "Cajas" },
                { key: "BOTELLA", label: "Botellas" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilterTipo(opt.key)}
                className={`min-h-[48px] min-w-[48px] px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold border-2 transition-colors cursor-pointer ${
                  filterTipo === opt.key
                    ? "bg-slate-950 text-white border-slate-950"
                    : "bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filtrar por estado"
          >
            {(
              [
                { key: "ALL", label: "Ver Todo" },
                { key: "PENDIENTE", label: "Sin Rack" },
                { key: "ASIGNADO", label: "En Rack" },
                { key: "SUMERGIDO", label: "Sumergido" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilterAsignacion(opt.key)}
                className={`min-h-[48px] px-3 py-2 rounded-xl text-xs font-extrabold border-2 transition-colors cursor-pointer ${
                  filterAsignacion === opt.key
                    ? "bg-[#0052CC] text-white border-[#003A99]"
                    : "bg-white text-slate-800 border-slate-300 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tarjetas Táctiles de Stock */}
      <div className="space-y-2.5">
        {filteredUnits.length === 0 ? (
          <div className="bg-white border-2 border-slate-300 rounded-2xl p-8 text-center space-y-2">
            <p className="text-base font-extrabold text-slate-900">
              No hay unidades con esos filtros
            </p>
            <p className="text-sm text-slate-600">
              Probá limpiando la búsqueda o seleccionando otra bodega.
            </p>
          </div>
        ) : (
          filteredUnits.map(({ unidad, lote, vino, bodega, registro, rackAsignado }) => {
            const isSubmerged = unidad.estado === "SUMERGIDO";
            const hasActiveReg = Boolean(registro && registro.fecha_extraccion_real === null);
            const isAssigned = hasActiveReg && !isSubmerged;
            const hasPriorExtraction = Boolean(registro && registro.fecha_extraccion_real !== null);
            const isPop = justCheckedUnitId === unidad.id;

            const cardClasses = isSubmerged
              ? "bg-slate-100 border-2 border-slate-600 text-slate-800"
              : isAssigned
                ? "bg-emerald-50 border-2 border-emerald-700 text-emerald-950"
                : "bg-white border-2 border-slate-300 hover:border-[#0052CC] text-slate-950";

            return (
              <article
                key={unidad.id}
                className={`${cardClasses} rounded-2xl p-3 sm:p-4 transition-all shadow-sm flex items-stretch gap-3 sm:gap-4`}
              >
                {/* Checkbox Táctil Amplio (56x56px min) */}
                <button
                  type="button"
                  onClick={() => onToggleUnit(unidad.id)}
                  disabled={isSubmerged}
                  aria-pressed={isAssigned || isSubmerged}
                  aria-label={
                    isSubmerged
                      ? `${unidad.codigo_qr} sellada y sumergida`
                      : isAssigned
                        ? `Quitar asignación de ${unidad.codigo_qr}`
                        : `Asignar ${unidad.codigo_qr} al rack activo`
                  }
                  className={`w-14 min-h-[56px] shrink-0 rounded-xl border-2 flex items-center justify-center transition-all ${
                    isSubmerged
                      ? "bg-slate-700 border-slate-800 text-white cursor-not-allowed"
                      : isAssigned
                        ? `bg-emerald-700 border-emerald-900 text-white cursor-pointer hover:bg-emerald-800 ${
                            isPop ? "animate-check-pop" : ""
                          }`
                        : "bg-slate-50 border-slate-500 text-slate-400 cursor-pointer hover:border-[#0052CC] hover:bg-blue-50"
                  }`}
                >
                  {isSubmerged ? (
                    <Lock className="w-6 h-6" />
                  ) : isAssigned ? (
                    <svg
                      className="w-8 h-8"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline
                        className={isPop ? "animate-draw-check" : ""}
                        points="20 6 9 17 4 12"
                      />
                    </svg>
                  ) : (
                    <span className="w-6 h-6 rounded-md border-2 border-slate-500 bg-white" />
                  )}
                </button>

                {/* Metadatos SDD v1.1 */}
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        <span className="text-xs font-black uppercase tracking-wide px-2 py-0.5 rounded bg-slate-900 text-white">
                          {bodega.nombre}
                        </span>
                        <span
                          className={`text-xs font-extrabold px-2 py-0.5 rounded border ${
                            unidad.tipo === "CAJA"
                              ? "bg-amber-100 text-amber-950 border-amber-400"
                              : "bg-sky-100 text-sky-950 border-sky-400"
                          }`}
                        >
                          {unidad.tipo === "CAJA"
                            ? `CAJA × ${unidad.cantidad_botellas} bot.`
                            : "BOTELLA INDIV. (1)"}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-black leading-snug text-slate-950">
                        {vino.etiqueta}{" "}
                        <span className="font-bold text-slate-700">{vino.añada}</span>
                      </h3>
                      <p className="text-xs font-semibold text-slate-700 mt-0.5">
                        {vino.varietal} · {vino.volumen_ml}ml · Lote{" "}
                        <span className="font-mono font-bold">{lote.id}</span> ({lote.remito})
                      </p>
                    </div>

                    <span className="font-mono text-xs font-extrabold px-2 py-1 rounded-lg bg-slate-100 border border-slate-400 text-slate-900 shrink-0">
                      {unidad.codigo_qr}
                    </span>
                  </div>

                  {/* Badge de Rack + Sello Fecha/Hora */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t ${
                      isAssigned ? "border-emerald-300" : "border-slate-200"
                    }`}
                  >
                    {isSubmerged && rackAsignado && registro ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0F4C5C] text-white text-xs font-black">
                          <Lock className="w-3.5 h-3.5" />
                          {rackAsignado.codigo_rack} · SUMERGIDO
                        </span>
                        <span className="text-xs font-extrabold text-slate-800 font-mono tabular-nums">
                          Fondeo: {registro.fecha_inmersion}
                        </span>
                      </div>
                    ) : isAssigned && rackAsignado && registro ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-800 text-white text-xs font-black">
                            ✓ {rackAsignado.codigo_rack}
                          </span>
                          <span className="text-xs font-extrabold text-emerald-950 font-mono tabular-nums">
                            Inmersión: {registro.fecha_inmersion}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-emerald-900">
                          Tocá el check para quitar
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-600">
                            Estado:{" "}
                            <strong className="text-slate-900">LISTO_INMERSION</strong> · Sin
                            rack asignado
                          </span>
                          {hasPriorExtraction && registro?.fecha_extraccion_real && (
                            <span className="px-2 py-0.5 rounded-md bg-blue-100 border border-blue-400 text-[#0052CC] text-xs font-black">
                              Re-inmersión (rev. {registro.fecha_extraccion_real})
                            </span>
                          )}
                        </div>
                        {activeRack && (
                          <button
                            type="button"
                            onClick={() => onToggleUnit(unidad.id)}
                            className="min-h-[42px] px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-[#0052CC] text-[#0052CC] hover:text-white border-2 border-[#0052CC] text-xs font-extrabold transition-colors cursor-pointer"
                          >
                            + Cargar en {activeRack.codigo_rack}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
