"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, X } from "lucide-react";
import { formatDateTime } from "@/lib/date";
import type {
  EstadoRackSubmarino,
  ExtractionUnitResult,
  RackCapacityMetrics,
  RackSubmarino,
  TipoExtraccion,
} from "@/types/domain";

interface ExtractionModalProps {
  rack: RackSubmarino | null;
  metrics: RackCapacityMetrics | null;
  onClose: () => void;
  onConfirm: (
    rackId: string,
    tipoExtraccion: TipoExtraccion,
    estadoDestinoRack: Extract<EstadoRackSubmarino, "DISPONIBLE" | "EN_MANTENIMIENTO">,
    resultados: ExtractionUnitResult[]
  ) => void;
}

type UnitOutcomeEstado = "EXTRAIDO" | "LISTO_INMERSION" | "MERMA";

export function ExtractionModal({
  rack,
  metrics,
  onClose,
  onConfirm,
}: ExtractionModalProps) {
  const [tipoExtraccion, setTipoExtraccion] = useState<TipoExtraccion>("DEFINITIVA");
  const [outcomes, setOutcomes] = useState<
    Record<string, { estado_final: UnitOutcomeEstado; observacion: string }>
  >({});
  const [destinoRack, setDestinoRack] = useState<"DISPONIBLE" | "EN_MANTENIMIENTO">(
    "DISPONIBLE"
  );
  const [showConfirmPopup, setShowConfirmPopup] = useState(false);

  if (!rack || !metrics) return null;

  const defaultEstado: UnitOutcomeEstado =
    tipoExtraccion === "REVISION" ? "LISTO_INMERSION" : "EXTRAIDO";

  const getOutcome = (unitId: string) =>
    outcomes[unitId] ?? { estado_final: defaultEstado, observacion: "" };

  const handleSelectTipoExtraccion = (nextTipo: TipoExtraccion) => {
    setTipoExtraccion(nextTipo);
    const nextDefault: UnitOutcomeEstado =
      nextTipo === "REVISION" ? "LISTO_INMERSION" : "EXTRAIDO";
    setOutcomes((prev) => {
      const updated: Record<string, { estado_final: UnitOutcomeEstado; observacion: string }> = {};
      for (const [id, val] of Object.entries(prev)) {
        updated[id] = {
          ...val,
          estado_final: val.estado_final === "MERMA" ? "MERMA" : nextDefault,
        };
      }
      return updated;
    });
  };

  const setUnitEstado = (unitId: string, estado_final: UnitOutcomeEstado) => {
    setOutcomes((prev) => ({
      ...prev,
      [unitId]: {
        estado_final,
        observacion: prev[unitId]?.observacion ?? "",
      },
    }));
  };

  const setUnitObs = (unitId: string, observacion: string) => {
    setOutcomes((prev) => ({
      ...prev,
      [unitId]: {
        estado_final: prev[unitId]?.estado_final ?? defaultEstado,
        observacion,
      },
    }));
  };

  const resultsList: ExtractionUnitResult[] = metrics.loadedItems.map(({ unidad }) => {
    const curr = getOutcome(unidad.id);
    return {
      unidad_id: unidad.id,
      estado_final: curr.estado_final,
      observacion: curr.observacion.trim() || undefined,
    };
  });

  const extraidasCount = resultsList.filter((r) => r.estado_final === "EXTRAIDO").length;
  const revisionCount = resultsList.filter((r) => r.estado_final === "LISTO_INMERSION").length;
  const mermasCount = resultsList.filter((r) => r.estado_final === "MERMA").length;
  const requiresSecondConfirmation =
    tipoExtraccion === "DEFINITIVA" || extraidasCount > 0 || mermasCount > 0;

  const handlePrimaryConfirmClick = () => {
    if (requiresSecondConfirmation) {
      setShowConfirmPopup(true);
      return;
    }
    onConfirm(rack.id, tipoExtraccion, destinoRack, resultsList);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="extract-modal-title"
    >
      <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-4 border-b-2 border-slate-300 bg-slate-100 flex items-start justify-between gap-3">
          <div>
            <span className="inline-block px-2.5 py-0.5 rounded bg-cyan-950 text-cyan-100 font-black text-xs uppercase mb-1">
              Flujo Inverso · Control de Calidad
            </span>
            <h3 id="extract-modal-title" className="text-lg sm:text-xl font-black text-slate-950">
              Extracción de Rack — {rack.codigo_rack}
            </h3>
            <p className="text-xs font-bold text-slate-700 mt-0.5">
              Sellá <code className="font-mono">fecha_extraccion_real</code> ({formatDateTime()}) y elegí si es extracción definitiva o para revisión/re-inmersión.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar extracción"
            className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 bg-white flex items-center justify-center text-slate-900 hover:bg-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {/* Checklist de Motivo de Extracción */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-black uppercase text-slate-800">
              1. Tipo de Extracción (Checklist)
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                role="radio"
                aria-checked={tipoExtraccion === "DEFINITIVA"}
                onClick={() => handleSelectTipoExtraccion("DEFINITIVA")}
                className={`min-h-[68px] p-3 rounded-xl border-2 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                  tipoExtraccion === "DEFINITIVA"
                    ? "bg-emerald-900 text-white border-slate-950 shadow-sm"
                    : "bg-white text-slate-900 border-slate-400 hover:bg-emerald-50"
                }`}
              >
                <span
                  className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 font-black text-xs ${
                    tipoExtraccion === "DEFINITIVA"
                      ? "bg-emerald-400 border-white text-slate-950"
                      : "bg-white border-slate-500 text-transparent"
                  }`}
                >
                  ✓
                </span>
                <div>
                  <span className="block text-sm font-black leading-tight">
                    Extracción Definitiva
                  </span>
                  <span
                    className={`block text-xs font-semibold mt-0.5 ${
                      tipoExtraccion === "DEFINITIVA" ? "text-emerald-100" : "text-slate-600"
                    }`}
                  >
                    Cierre de crianza. Pasa a <code className="font-mono">EXTRAIDO</code> (disponibilidad comercial).
                  </span>
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={tipoExtraccion === "REVISION"}
                onClick={() => handleSelectTipoExtraccion("REVISION")}
                className={`min-h-[68px] p-3 rounded-xl border-2 text-left flex items-start gap-2.5 transition-colors cursor-pointer ${
                  tipoExtraccion === "REVISION"
                    ? "bg-[#0052CC] text-white border-slate-950 shadow-sm"
                    : "bg-white text-slate-900 border-slate-400 hover:bg-blue-50"
                }`}
              >
                <span
                  className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 font-black text-xs ${
                    tipoExtraccion === "REVISION"
                      ? "bg-sky-300 border-white text-slate-950"
                      : "bg-white border-slate-500 text-transparent"
                  }`}
                >
                  ✓
                </span>
                <div>
                  <span className="block text-sm font-black leading-tight">
                    Extracción para Revisión
                  </span>
                  <span
                    className={`block text-xs font-semibold mt-0.5 ${
                      tipoExtraccion === "REVISION" ? "text-blue-100" : "text-slate-600"
                    }`}
                  >
                    Control intermedio. Vuelve a <code className="font-mono">LISTO_INMERSION</code> para re-sumergir.
                  </span>
                </div>
              </button>
            </div>
          </fieldset>

          {/* Control Unitario por Caja / Botella */}
          <div className="space-y-2.5">
            <span className="block text-xs font-black uppercase text-slate-800">
              2. Destino y Control de Calidad por Unidad
            </span>
            {metrics.loadedItems.map(({ unidad, vino, bodega }) => {
              const curr = getOutcome(unidad.id);
              const isMerma = curr.estado_final === "MERMA";
              const isRevision = curr.estado_final === "LISTO_INMERSION";
              return (
                <div
                  key={unidad.id}
                  className={`rounded-xl border-2 p-3 space-y-2.5 ${
                    isMerma
                      ? "bg-rose-50 border-rose-500"
                      : isRevision
                        ? "bg-blue-50/80 border-[#0052CC]"
                        : "bg-emerald-50/70 border-emerald-500"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-black text-slate-950">
                          {unidad.codigo_qr}
                        </span>
                        <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-white border border-slate-400 text-slate-900">
                          {unidad.tipo === "CAJA"
                            ? `Caja ×${unidad.cantidad_botellas}`
                            : "Botella ×1"}
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-slate-900 mt-0.5">
                        {bodega?.nombre} · {vino?.etiqueta} {vino?.añada}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setUnitEstado(unidad.id, "EXTRAIDO")}
                        className={`min-h-[48px] px-3 rounded-xl border-2 text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                          curr.estado_final === "EXTRAIDO"
                            ? "bg-emerald-700 text-white border-emerald-950"
                            : "bg-white text-slate-800 border-slate-400 hover:bg-emerald-50"
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>DEFINITIVA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnitEstado(unidad.id, "LISTO_INMERSION")}
                        className={`min-h-[48px] px-3 rounded-xl border-2 text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                          isRevision
                            ? "bg-[#0052CC] text-white border-slate-950"
                            : "bg-white text-slate-800 border-slate-400 hover:bg-blue-50"
                        }`}
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>REVISIÓN</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnitEstado(unidad.id, "MERMA")}
                        className={`min-h-[48px] px-3 rounded-xl border-2 text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                          isMerma
                            ? "bg-rose-700 text-white border-rose-950"
                            : "bg-white text-slate-800 border-slate-400 hover:bg-rose-50"
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4" />
                        <span>MERMA</span>
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={curr.observacion}
                    onChange={(e) => setUnitObs(unidad.id, e.target.value)}
                    placeholder={
                      isMerma
                        ? "Detallar causa de MERMA (filtración de corcho, rotura en izaje...)"
                        : isRevision
                          ? "Motivo de revisión (ej. control de lacrado/cata, vuelve a cava)"
                          : "Observación de calidad comercial (opcional)"
                    }
                    className="w-full min-h-[48px] px-3 rounded-lg border-2 border-slate-300 bg-white text-xs font-semibold text-slate-950"
                  />
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t-2 border-slate-200">
            <label
              htmlFor="rack-post-state"
              className="block text-xs font-extrabold text-slate-800 mb-1"
            >
              3. Estado del Rack tras el izaje y limpieza
            </label>
            <select
              id="rack-post-state"
              value={destinoRack}
              onChange={(e) =>
                setDestinoRack(e.target.value as "DISPONIBLE" | "EN_MANTENIMIENTO")
              }
              className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-extrabold text-sm text-slate-950"
            >
              <option value="DISPONIBLE">
                DISPONIBLE (mantiene vinculadas las unidades en Revisión en 2)
              </option>
              <option value="EN_MANTENIMIENTO">
                EN_MANTENIMIENTO (desvincula todas las unidades para otro rack)
              </option>
            </select>
            {revisionCount > 0 && (
              <p
                className={`mt-2 text-xs font-extrabold rounded-xl px-3 py-2 border-2 ${
                  destinoRack === "DISPONIBLE"
                    ? "bg-blue-50 border-[#0052CC] text-[#0052CC]"
                    : "bg-amber-50 border-amber-500 text-amber-950"
                }`}
              >
                {destinoRack === "DISPONIBLE"
                  ? `Las ${revisionCount} ${
                      revisionCount === 1 ? "unidad en Revisión quedará vinculada" : "unidades en Revisión quedarán vinculadas"
                    } a ${rack.codigo_rack} en el Checklist 2 listas para volver a sumergir.`
                  : `Como ${rack.codigo_rack} pasa a EN_MANTENIMIENTO, las ${revisionCount} ${
                      revisionCount === 1 ? "unidad en Revisión quedará desvinculada" : "unidades en Revisión quedarán desvinculadas"
                    } (Sin Rack) en el Checklist 2.`}
              </p>
            )}
          </div>
        </div>

        <div className="p-4 border-t-2 border-slate-300 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-extrabold tabular-nums">
            <span className="text-emerald-800">Comercial: {extraidasCount}</span>
            <span className="text-[#0052CC]">Revisión (2): {revisionCount}</span>
            <span className="text-rose-800">Mermas: {mermasCount}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl border-2 border-slate-400 bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-sm cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handlePrimaryConfirmClick}
              className="min-h-[48px] px-5 rounded-xl border-2 border-slate-950 bg-[#0C2D48] hover:bg-[#081F33] text-white font-black text-sm cursor-pointer"
            >
              {tipoExtraccion === "REVISION"
                ? "Confirmar Extracción para Revisión"
                : "Confirmar Extracción Definitiva"}
            </button>
          </div>
        </div>
      </div>

      {/* Pop-up de Doble Confirmación para Extracción Definitiva / Merma */}
      {showConfirmPopup && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/80 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-extract-popup-title"
        >
          <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-100 border-2 border-amber-500 text-amber-950 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h4
                  id="confirm-extract-popup-title"
                  className="text-lg font-black text-slate-950"
                >
                  Confirmar Extracción
                </h4>
                <p className="text-xs font-bold text-slate-700 mt-0.5">
                  Estás por sellar <code className="font-mono">fecha_extraccion_real</code> en{" "}
                  <strong>{rack.codigo_rack}</strong> ({formatDateTime()}). Verificá el resumen antes de continuar:
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-100 border-2 border-slate-300 p-3.5 space-y-1.5 text-xs font-extrabold tabular-nums text-slate-900">
              <div className="flex justify-between">
                <span className="text-emerald-800">Extracción Definitiva (Comercial):</span>
                <strong className="text-emerald-950">{extraidasCount} unid.</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#0052CC]">Revisión (vuelven a 2):</span>
                <strong className="text-[#0052CC]">{revisionCount} unid.</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-800">Mermas (descarte):</span>
                <strong className="text-rose-950">{mermasCount} unid.</strong>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-300">
                <span>Estado final del Rack:</span>
                <strong>{destinoRack}</strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmPopup(false)}
                className="min-h-[48px] px-4 rounded-xl border-2 border-slate-400 bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-sm cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmPopup(false);
                  onConfirm(rack.id, tipoExtraccion, destinoRack, resultsList);
                }}
                className="min-h-[48px] px-4 rounded-xl border-2 border-slate-950 bg-emerald-700 hover:bg-emerald-800 text-white font-black text-sm cursor-pointer"
              >
                Confirmar Extracción
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
