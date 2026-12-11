"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { RackCapacityMetrics, RackSubmarino } from "@/types/domain";

interface RacksAdminPanelProps {
  racks: RackSubmarino[];
  rackMetricsMap: Map<string, RackCapacityMetrics>;
  onCreateRack: (input: {
    codigo_rack: string;
    nombre: string;
    capacidad_maxima: number;
    estado: "DISPONIBLE" | "EN_MANTENIMIENTO";
  }) => RackSubmarino | null;
  onUpdateRack: (
    rackId: string,
    input: { codigo_rack: string; nombre: string; capacidad_maxima: number }
  ) => boolean;
  onSetRackActive: (rackId: string, activo: boolean) => boolean;
}

type RackFilter = "ACTIVOS" | "BAJA" | "TODOS";

export function RacksAdminPanel({
  racks,
  rackMetricsMap,
  onCreateRack,
  onUpdateRack,
  onSetRackActive,
}: RacksAdminPanelProps) {
  const [codigo, setCodigo] = useState("");
  const [nombre, setNombre] = useState("");
  const [capacidad, setCapacidad] = useState(36);
  const [estadoInicial, setEstadoInicial] = useState<"DISPONIBLE" | "EN_MANTENIMIENTO">(
    "DISPONIBLE"
  );

  const [filter, setFilter] = useState<RackFilter>("ACTIVOS");
  const [editingRackId, setEditingRackId] = useState<string | null>(null);
  const [editCodigo, setEditCodigo] = useState("");
  const [editNombre, setEditNombre] = useState("");
  const [editCapacidad, setEditCapacidad] = useState(36);
  const [confirmDeactivateRack, setConfirmDeactivateRack] = useState<RackSubmarino | null>(null);

  const stats = useMemo(() => {
    const activos = racks.filter((r) => r.activo !== false);
    const baja = racks.filter((r) => r.activo === false);
    const sumergidos = activos.filter((r) => r.estado === "SUMERGIDO");
    const mantenimiento = activos.filter((r) => r.estado === "EN_MANTENIMIENTO");
    const capacidadTotal = activos.reduce((sum, r) => sum + r.capacidad_maxima, 0);
    return {
      activos: activos.length,
      baja: baja.length,
      sumergidos: sumergidos.length,
      mantenimiento: mantenimiento.length,
      capacidadTotal,
    };
  }, [racks]);

  const filteredRacks = useMemo(() => {
    if (filter === "ACTIVOS") return racks.filter((r) => r.activo !== false);
    if (filter === "BAJA") return racks.filter((r) => r.activo === false);
    return racks;
  }, [racks, filter]);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const created = onCreateRack({
      codigo_rack: codigo,
      nombre,
      capacidad_maxima: capacidad,
      estado: estadoInicial,
    });
    if (created) {
      setCodigo("");
      setNombre("");
      setCapacidad(36);
      setEstadoInicial("DISPONIBLE");
    }
  };

  const startEdit = (rack: RackSubmarino) => {
    setEditingRackId(rack.id);
    setEditCodigo(rack.codigo_rack);
    setEditNombre(rack.nombre);
    setEditCapacidad(rack.capacidad_maxima);
  };

  const handleSaveEdit = (e: FormEvent, rackId: string) => {
    e.preventDefault();
    const ok = onUpdateRack(rackId, {
      codigo_rack: editCodigo,
      nombre: editNombre,
      capacidad_maxima: editCapacidad,
    });
    if (ok) {
      setEditingRackId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabecera ABM Exclusivo ADMIN */}
      <section className="bg-white border-2 border-amber-500 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-700" />
            <span>4. Gestión de Racks Submarinos (ABM · Solo ADMIN)</span>
          </h2>
          <p className="text-xs font-semibold text-slate-700 mt-0.5">
            Alta, edición de capacidad logística y baja lógica de jaulas submarinas. Los racks sumergidos o con carga están protegidos; nunca se borra historial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold tabular-nums">
          <span className="px-3 py-2 rounded-xl bg-emerald-100 border-2 border-emerald-500 text-emerald-950">
            Activos: {stats.activos}
          </span>
          <span className="px-3 py-2 rounded-xl bg-[#0F4C5C] text-white">
            Sumergidos: {stats.sumergidos}
          </span>
          <span className="px-3 py-2 rounded-xl bg-slate-100 border-2 border-slate-400 text-slate-900">
            Capacidad Activa: {stats.capacidadTotal} bot.
          </span>
          {stats.baja > 0 && (
            <span className="px-3 py-2 rounded-xl bg-rose-100 border-2 border-rose-400 text-rose-950">
              Dados de baja: {stats.baja}
            </span>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Columna Izquierda: Formulario de Alta */}
        <section className="lg:col-span-5 bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div>
            <h3 className="text-base font-black text-slate-950 flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#0052CC]" />
              <span>Alta de Nuevo Rack</span>
            </h3>
            <p className="text-xs font-semibold text-slate-700 mt-0.5">
              Definí el código QR único de la jaula y su capacidad máxima en botellas equivalentes.
            </p>
          </div>

          <form onSubmit={handleCreate} className="space-y-3.5">
            <div>
              <label
                htmlFor="new-rack-code"
                className="block text-xs font-extrabold text-slate-800 mb-1"
              >
                Código de Rack (QR único)
              </label>
              <input
                id="new-rack-code"
                type="text"
                required
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Ej. RACK-C01"
                className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-mono text-sm font-bold uppercase text-slate-950 focus:border-[#0052CC] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-rack-name"
                className="block text-xs font-extrabold text-slate-800 mb-1"
              >
                Nombre / Descripción Logística
              </label>
              <input
                id="new-rack-name"
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Jaula Inox C01 — Estiba Reserva"
                className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950 focus:border-[#0052CC] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-rack-cap"
                  className="block text-xs font-extrabold text-slate-800 mb-1"
                >
                  Capacidad Máxima (botellas)
                </label>
                <input
                  id="new-rack-cap"
                  type="number"
                  required
                  min={1}
                  max={5000}
                  value={capacidad}
                  onChange={(e) => setCapacidad(Math.max(1, Number(e.target.value)))}
                  className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-base font-black tabular-nums text-slate-950 focus:border-[#0052CC] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-rack-state"
                  className="block text-xs font-extrabold text-slate-800 mb-1"
                >
                  Estado Inicial
                </label>
                <select
                  id="new-rack-state"
                  value={estadoInicial}
                  onChange={(e) =>
                    setEstadoInicial(e.target.value as "DISPONIBLE" | "EN_MANTENIMIENTO")
                  }
                  className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-extrabold text-slate-950 focus:border-[#0052CC] focus:outline-none"
                >
                  <option value="DISPONIBLE">DISPONIBLE</option>
                  <option value="EN_MANTENIMIENTO">EN_MANTENIMIENTO</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[52px] rounded-xl bg-[#0C2D48] hover:bg-[#081F33] text-white border-2 border-slate-950 font-black text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span>Crear Rack Submarino</span>
            </button>
          </form>
        </section>

        {/* Columna Derecha: Listado, Modificación y Baja Lógica */}
        <section className="lg:col-span-7 bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-slate-950">
              Racks Registrados ({filteredRacks.length})
            </h3>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar racks">
              {(
                [
                  { key: "ACTIVOS", label: `Activos (${stats.activos})` },
                  { key: "BAJA", label: `Dados de Baja (${stats.baja})` },
                  { key: "TODOS", label: `Todos (${racks.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFilter(opt.key)}
                  className={`min-h-[48px] px-3 rounded-xl border-2 text-xs font-black cursor-pointer transition-colors ${
                    filter === opt.key
                      ? "bg-slate-950 text-white border-slate-950"
                      : "bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredRacks.length === 0 ? (
            <p className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-6 text-center">
              No hay racks en esta vista.
            </p>
          ) : (
            <div className="space-y-3">
              {filteredRacks.map((rack) => {
                const metrics = rackMetricsMap.get(rack.id);
                const ocupado = metrics?.ocupado ?? 0;
                const isActive = rack.activo !== false;
                const isSubmerged = rack.estado === "SUMERGIDO";
                const isEditing = editingRackId === rack.id;
                const canDeactivate = isActive && !isSubmerged && ocupado === 0;

                return (
                  <article
                    key={rack.id}
                    className={`rounded-2xl border-2 p-4 space-y-3 ${
                      !isActive
                        ? "bg-slate-100 border-slate-400 opacity-85"
                        : isSubmerged
                          ? "bg-cyan-50/40 border-[#0F4C5C]"
                          : "bg-white border-slate-300"
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleSaveEdit(e, rack.id)}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black uppercase text-[#0052CC]">
                            Editando {rack.id}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingRackId(null)}
                            aria-label="Cancelar edición"
                            className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 bg-white flex items-center justify-center text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-xs font-extrabold text-slate-700 mb-1">
                              Código
                            </label>
                            <input
                              type="text"
                              required
                              value={editCodigo}
                              onChange={(e) => setEditCodigo(e.target.value)}
                              className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-mono text-sm font-bold uppercase text-slate-950"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-extrabold text-slate-700 mb-1">
                              Nombre
                            </label>
                            <input
                              type="text"
                              required
                              value={editNombre}
                              onChange={(e) => setEditNombre(e.target.value)}
                              className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-end justify-between gap-3">
                          <div className="w-48">
                            <label className="block text-xs font-extrabold text-slate-700 mb-1">
                              Capacidad Máx. (mín. {Math.max(1, ocupado)})
                            </label>
                            <input
                              type="number"
                              required
                              min={Math.max(1, ocupado)}
                              max={5000}
                              value={editCapacidad}
                              onChange={(e) =>
                                setEditCapacidad(Math.max(1, Number(e.target.value)))
                              }
                              className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-base font-black tabular-nums text-slate-950"
                            />
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingRackId(null)}
                              className="min-h-[48px] px-4 rounded-xl border-2 border-slate-400 bg-white hover:bg-slate-100 text-slate-900 font-extrabold text-xs cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              className="min-h-[48px] px-4 rounded-xl border-2 border-slate-950 bg-[#0052CC] hover:bg-[#003E99] text-white font-black text-xs cursor-pointer"
                            >
                              Guardar Cambios
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-base font-black text-slate-950">
                                {rack.codigo_rack}
                              </span>
                              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                                {rack.id}
                              </span>
                              <span
                                className="text-xs font-mono font-extrabold px-2 py-0.5 rounded bg-blue-50 border border-blue-300 text-[#0052CC]"
                                title="Versión de concurrencia optimista (OCC)"
                              >
                                v{rack.version ?? 1}
                              </span>
                              {isActive ? (
                                <span
                                  className={`text-xs font-black px-2 py-0.5 rounded border ${
                                    isSubmerged
                                      ? "bg-[#0F4C5C] text-white border-[#08303B]"
                                      : rack.estado === "EN_MANTENIMIENTO"
                                        ? "bg-amber-100 text-amber-950 border-amber-500"
                                        : "bg-emerald-100 text-emerald-950 border-emerald-500"
                                  }`}
                                >
                                  {rack.estado}
                                </span>
                              ) : (
                                <span className="text-xs font-black px-2 py-0.5 rounded bg-rose-100 border border-rose-500 text-rose-950">
                                  DADO DE BAJA
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-slate-800 mt-0.5">{rack.nombre}</p>
                            <p className="text-xs font-extrabold text-slate-700 tabular-nums mt-1">
                              Capacidad: <strong className="text-slate-950">{rack.capacidad_maxima} bot.</strong> · Ocupación actual:{" "}
                              <strong className="text-[#0052CC]">{ocupado} bot.</strong>
                              {!isActive && rack.desactivado_en && (
                                <span className="ml-2 text-rose-800">
                                  · Baja: {rack.desactivado_en}
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {!isActive ? (
                              <button
                                type="button"
                                onClick={() => onSetRackActive(rack.id, true)}
                                className="min-h-[48px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white border-2 border-emerald-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" />
                                <span>Reactivar Rack</span>
                              </button>
                            ) : isSubmerged ? (
                              <span className="min-h-[48px] px-3 rounded-xl bg-slate-200 border-2 border-slate-400 text-slate-800 font-extrabold text-xs flex items-center gap-1.5">
                                <Lock className="w-4 h-4" />
                                <span>Sumergido · Protegido</span>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEdit(rack)}
                                  className="min-h-[48px] px-3.5 rounded-xl bg-blue-50 hover:bg-[#0052CC] text-[#0052CC] hover:text-white border-2 border-[#0052CC] font-black text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Pencil className="w-4 h-4" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!canDeactivate}
                                  onClick={() => setConfirmDeactivateRack(rack)}
                                  title={
                                    ocupado > 0
                                      ? "Retirá las unidades cargadas en el Checklist 2 antes de dar de baja"
                                      : "Dar de baja lógica (preserva historial)"
                                  }
                                  className={`min-h-[48px] px-3.5 rounded-xl border-2 font-black text-xs flex items-center gap-1.5 transition-colors ${
                                    canDeactivate
                                      ? "bg-rose-50 hover:bg-rose-700 text-rose-900 hover:text-white border-rose-500 cursor-pointer"
                                      : "bg-slate-100 text-slate-500 border-slate-300 cursor-not-allowed"
                                  }`}
                                >
                                  <Archive className="w-4 h-4" />
                                  <span>Dar de Baja</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {isActive && !isSubmerged && ocupado > 0 && (
                          <p className="text-xs font-bold text-amber-950 bg-amber-50 border border-amber-400 rounded-lg px-2.5 py-1.5">
                            Este rack tiene {ocupado} bot. estibadas en muelle: podés editar nombre o aumentar capacidad, pero debés vaciarlo antes de darlo de baja.
                          </p>
                        )}
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Pop-up de Confirmación de Baja Lógica */}
      {confirmDeactivateRack && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-rack-baja-title"
        >
          <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-100 border-2 border-rose-500 text-rose-900 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h4
                  id="confirm-rack-baja-title"
                  className="text-lg font-black text-slate-950"
                >
                  Confirmar Baja Lógica de Rack
                </h4>
                <p className="text-xs font-bold text-slate-700 mt-1">
                  ¿Dar de baja <strong>{confirmDeactivateRack.codigo_rack}</strong> ({confirmDeactivateRack.nombre})? Dejará de aparecer en el Checklist 2, pero todo su historial de inmersiones queda preservado y podrás reactivarlo cuando quieras.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeactivateRack(null)}
                className="min-h-[48px] px-4 rounded-xl border-2 border-slate-400 bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetRackActive(confirmDeactivateRack.id, false);
                  setConfirmDeactivateRack(null);
                }}
                className="min-h-[48px] px-4 rounded-xl border-2 border-slate-950 bg-rose-700 hover:bg-rose-800 text-white font-black text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirmar Baja</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
