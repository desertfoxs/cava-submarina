"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, User, X } from "lucide-react";
import { fetchAuditoriaApi, isRemoteApiConfigured } from "@/lib/apiClient";
import type {
  AuditoriaTransicion,
  RackSubmarino,
  RegistroInmersion,
  SyncOperation,
  UnidadStock,
} from "@/types/domain";

interface AuditSyncModalProps {
  open: boolean;
  isOffline: boolean;
  syncQueue: SyncOperation[];
  registros: RegistroInmersion[];
  unidades: UnidadStock[];
  racks: RackSubmarino[];
  onClose: () => void;
}

export function AuditSyncModal({
  open,
  isOffline,
  syncQueue,
  registros,
  unidades,
  racks,
  onClose,
}: AuditSyncModalProps) {
  const [filterOperario, setFilterOperario] = useState("");
  const [remoteTransiciones, setRemoteTransiciones] = useState<AuditoriaTransicion[]>([]);

  useEffect(() => {
    if (!open || isOffline || !isRemoteApiConfigured()) return;
    let active = true;
    fetchAuditoriaApi(50, filterOperario)
      .then((data) => {
        if (active) setRemoteTransiciones(data.transiciones);
      })
      .catch(() => {
        // En modo offline/demo mostrar respaldo local sin error
      });
    return () => {
      active = false;
    };
  }, [open, isOffline, filterOperario]);

  const unitMap = useMemo(() => new Map(unidades.map((u) => [u.id, u])), [unidades]);
  const rackMap = useMemo(() => new Map(racks.map((r) => [r.id, r])), [racks]);

  const query = filterOperario.trim().toLowerCase();
  const filteredSyncQueue = useMemo(
    () =>
      query
        ? syncQueue.filter((op) => (op.operario_id ?? "").toLowerCase().includes(query))
        : syncQueue,
    [syncQueue, query]
  );

  const filteredRegistros = useMemo(
    () =>
      query
        ? registros.filter((reg) => reg.operario_id.toLowerCase().includes(query))
        : registros,
    [registros, query]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-modal-title"
    >
      <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-4 border-b-2 border-slate-300 flex items-center justify-between gap-2 bg-slate-100">
          <div>
            <h3 id="audit-modal-title" className="text-lg font-black text-slate-950">
              Auditoría por Responsable, Trazabilidad y Cola Offline
            </h3>
            <p className="text-xs font-bold text-slate-700">
              Cada transacción queda firmada con el usuario autenticado · Sin borrado físico
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar auditoría"
            className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 bg-white flex items-center justify-center text-slate-900 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filtro por Responsable */}
        <div className="px-4 py-3 border-b-2 border-slate-200 bg-white">
          <div className="relative">
            <input
              type="text"
              value={filterOperario}
              onChange={(e) => setFilterOperario(e.target.value)}
              placeholder="Filtrar logs por responsable (ej. OP-MUE-04, Salgado, ADM-01...)"
              className="w-full min-h-[48px] pl-10 pr-3 rounded-xl border-2 border-slate-400 bg-slate-50 text-sm font-bold text-slate-950 focus:border-[#0052CC] focus:bg-white focus:outline-none"
            />
            <Search className="w-5 h-5 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-5">
          {/* Cola Local Offline */}
          <div>
            <h4 className="text-sm font-black text-slate-950 mb-2">
              Cola de Operaciones Locales ({filteredSyncQueue.length})
            </h4>
            {filteredSyncQueue.length === 0 ? (
              <p className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                No hay operaciones registradas con ese filtro.
              </p>
            ) : (
              <div className="space-y-1.5">
                {filteredSyncQueue.slice(0, 20).map((op) => (
                  <div
                    key={op.id}
                    className="p-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div>
                        <span className="font-mono font-black text-slate-900">{op.tipo}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-bold text-slate-800">{op.resumen}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0052CC]">
                        <User className="w-3.5 h-3.5" />
                        <span>Responsable: {op.operario_id ?? "Sin asignar (histórico)"}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-slate-600 tabular-nums">{op.timestamp}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-extrabold ${
                          op.estado_sync === "PENDIENTE"
                            ? "bg-amber-300 text-slate-950"
                            : "bg-emerald-100 text-emerald-950"
                        }`}
                      >
                        {op.estado_sync}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Auditoría del Servidor (cuando hay API conectada) */}
          {remoteTransiciones.length > 0 && (
            <div>
              <h4 className="text-sm font-black text-slate-950 mb-2">
                Bitácora Inmutable del Servidor ({remoteTransiciones.length})
              </h4>
              <div className="overflow-x-auto border-2 border-slate-300 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#0C2D48] text-white">
                    <tr>
                      <th className="p-2.5 font-extrabold">Entidad</th>
                      <th className="p-2.5 font-extrabold">Transición</th>
                      <th className="p-2.5 font-extrabold">Responsable</th>
                      <th className="p-2.5 font-extrabold">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-semibold text-slate-900">
                    {remoteTransiciones.slice(0, 25).map((t) => (
                      <tr key={t.id} className="bg-white">
                        <td className="p-2.5 font-mono font-bold">
                          {t.entidad} · {t.entidad_id}
                        </td>
                        <td className="p-2.5 font-mono">
                          {t.estado_anterior ?? "—"} → <strong>{t.estado_nuevo}</strong>
                        </td>
                        <td className="p-2.5 font-extrabold text-[#0052CC]">{t.operario_id}</td>
                        <td className="p-2.5">{t.detalle}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tabla RegistroInmersion */}
          <div>
            <h4 className="text-sm font-black text-slate-950 mb-2">
              Tabla RegistroInmersion ({filteredRegistros.length})
            </h4>
            <div className="overflow-x-auto border-2 border-slate-300 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="p-2.5 font-extrabold">QR Unidad</th>
                    <th className="p-2.5 font-extrabold">Rack</th>
                    <th className="p-2.5 font-extrabold">Fecha Inmersión</th>
                    <th className="p-2.5 font-extrabold">Extracción Real</th>
                    <th className="p-2.5 font-extrabold">Responsable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-semibold text-slate-900">
                  {filteredRegistros.map((reg) => {
                    const u = unitMap.get(reg.unidad_id);
                    const r = rackMap.get(reg.rack_id);
                    return (
                      <tr key={reg.id} className="bg-white">
                        <td className="p-2.5 font-mono font-bold">{u?.codigo_qr ?? reg.unidad_id}</td>
                        <td className="p-2.5 font-bold">{r?.codigo_rack ?? reg.rack_id}</td>
                        <td className="p-2.5 font-mono tabular-nums">{reg.fecha_inmersion}</td>
                        <td className="p-2.5 font-mono tabular-nums">
                          {reg.fecha_extraccion_real ?? "Activa"}
                        </td>
                        <td className="p-2.5 font-extrabold text-[#0052CC]">{reg.operario_id}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
