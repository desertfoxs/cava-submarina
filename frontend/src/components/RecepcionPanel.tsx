"use client";

import { FormEvent, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, PackagePlus, Plus, Printer, QrCode } from "lucide-react";
import { QrLabelSheetModal } from "@/components/QrLabelSheetModal";
import type {
  Bodega,
  CatalogoVino,
  CreateLoteRecepcionInput,
  EnrichedUnidadStock,
  LoteIngreso,
  UnidadStock,
} from "@/types/domain";

interface RecepcionPanelProps {
  bodegas: Bodega[];
  catalogoVinos: CatalogoVino[];
  lotesIngreso: LoteIngreso[];
  enrichedUnidades: EnrichedUnidadStock[];
  onCreateBodega: (input: { nombre: string; region: string; contacto: string }) => Bodega | null;
  onCreateVino: (input: {
    bodega_id: string;
    etiqueta: string;
    varietal: string;
    añada: number;
    volumen_ml: number;
  }) => CatalogoVino | null;
  onCreateLote: (
    input: CreateLoteRecepcionInput
  ) => { lote: LoteIngreso; unidades: UnidadStock[] } | null;
  onMarkReady: (unidadId: string) => void;
  onGoToChecklist: () => void;
}

export function RecepcionPanel({
  bodegas,
  catalogoVinos,
  lotesIngreso,
  enrichedUnidades,
  onCreateBodega,
  onCreateVino,
  onCreateLote,
  onMarkReady,
  onGoToChecklist,
}: RecepcionPanelProps) {
  const [selectedVinoId, setSelectedVinoId] = useState<string>(catalogoVinos[0]?.id ?? "");
  const [remito, setRemito] = useState<string>("REM-00501");
  const [observaciones, setObservaciones] = useState<string>(
    "Lacrado marino doble y control de corcho aprobado"
  );
  const [cajas12, setCajas12] = useState<number>(1);
  const [cajas6, setCajas6] = useState<number>(1);
  const [botellasIndiv, setBotellasIndiv] = useState<number>(0);
  const [marcarListo, setMarcarListo] = useState<boolean>(true);

  // Alta rápida inline de Bodega / Vino
  const [showNewBodega, setShowNewBodega] = useState(false);
  const [newBodNombre, setNewBodNombre] = useState("");
  const [newBodRegion, setNewBodRegion] = useState("Valle de Uco, Mendoza");
  const [newBodContacto, setNewBodContacto] = useState("");

  const [showNewVino, setShowNewVino] = useState(false);
  const [newVinoBodegaId, setNewVinoBodegaId] = useState(bodegas[0]?.id ?? "");
  const [newVinoEtiqueta, setNewVinoEtiqueta] = useState("");
  const [newVinoVarietal, setNewVinoVarietal] = useState("Malbec");
  const [newVinoAnada, setNewVinoAnada] = useState(2023);
  const [newVinoVolumen, setNewVinoVolumen] = useState(750);

  // Planilla QR para imprimir
  const [printSheet, setPrintSheet] = useState<{
    lote: LoteIngreso;
    unidades: UnidadStock[];
  } | null>(null);

  const bodegaMap = useMemo(() => new Map(bodegas.map((b) => [b.id, b])), [bodegas]);
  const vinoMap = useMemo(() => new Map(catalogoVinos.map((v) => [v.id, v])), [catalogoVinos]);

  const unidadesEnDeposito = useMemo(
    () => enrichedUnidades.filter((item) => item.unidad.estado === "EN_DEPOSITO"),
    [enrichedUnidades]
  );

  const totalBotellasPreview = cajas12 * 12 + cajas6 * 6 + botellasIndiv;
  const totalUnidadesPreview = cajas12 + cajas6 + botellasIndiv;

  const handleSubmitLote = (e: FormEvent) => {
    e.preventDefault();
    const unidadesSpec: CreateLoteRecepcionInput["unidades"] = [];
    if (cajas12 > 0) {
      unidadesSpec.push({ tipo: "CAJA", cantidad_botellas: 12, cantidad_unidades: cajas12 });
    }
    if (cajas6 > 0) {
      unidadesSpec.push({ tipo: "CAJA", cantidad_botellas: 6, cantidad_unidades: cajas6 });
    }
    if (botellasIndiv > 0) {
      unidadesSpec.push({
        tipo: "BOTELLA",
        cantidad_botellas: 1,
        cantidad_unidades: botellasIndiv,
      });
    }

    const result = onCreateLote({
      vino_id: selectedVinoId || catalogoVinos[0]?.id || "",
      remito,
      observaciones,
      marcar_listo_inmersion: marcarListo,
      unidades: unidadesSpec,
    });

    if (result) {
      setPrintSheet(result);
      const nextNum = Math.floor(Math.random() * 400 + 510);
      setRemito(`REM-00${nextNum}`);
    }
  };

  const handleCreateBodega = (e: FormEvent) => {
    e.preventDefault();
    const created = onCreateBodega({
      nombre: newBodNombre,
      region: newBodRegion,
      contacto: newBodContacto || "logistica@bodega.example",
    });
    if (created) {
      setNewVinoBodegaId(created.id);
      setNewBodNombre("");
      setNewBodContacto("");
      setShowNewBodega(false);
    }
  };

  const handleCreateVino = (e: FormEvent) => {
    e.preventDefault();
    const created = onCreateVino({
      bodega_id: newVinoBodegaId || bodegas[0]?.id || "",
      etiqueta: newVinoEtiqueta,
      varietal: newVinoVarietal,
      añada: newVinoAnada,
      volumen_ml: newVinoVolumen,
    });
    if (created) {
      setSelectedVinoId(created.id);
      setNewVinoEtiqueta("");
      setShowNewVino(false);
    }
  };

  const sheetVino = printSheet ? vinoMap.get(printSheet.lote.vino_id) ?? null : null;
  const sheetBodega = sheetVino ? bodegaMap.get(sheetVino.bodega_id) ?? null : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Columna Izquierda: Formulario de Ingreso en Tierra */}
      <section className="lg:col-span-6 space-y-4">
        <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-[#0052CC]" />
                <span>1. Recepción de Lote y Emisión de QR</span>
              </h2>
              <p className="text-xs font-semibold text-slate-700 mt-0.5">
                Registrá el ingreso a depósito en tierra y generá etiquetas QR impermeables por caja o botella.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setShowNewBodega((v) => !v)}
                className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border-2 border-slate-400 text-xs font-extrabold text-slate-900 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Bodega</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNewVino((v) => !v)}
                className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border-2 border-slate-400 text-xs font-extrabold text-slate-900 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Vino</span>
              </button>
            </div>
          </div>

          {/* Alta rápida de Bodega */}
          {showNewBodega && (
            <form
              onSubmit={handleCreateBodega}
              className="p-3.5 rounded-xl bg-blue-50 border-2 border-[#0052CC] space-y-2.5"
            >
              <h3 className="text-xs font-black uppercase text-[#0052CC]">
                Nueva Bodega Productora
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newBodNombre}
                  onChange={(e) => setNewBodNombre(e.target.value)}
                  placeholder="Nombre de la bodega"
                  className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                />
                <input
                  type="text"
                  required
                  value={newBodRegion}
                  onChange={(e) => setNewBodRegion(e.target.value)}
                  placeholder="Región (ej. Gualtallary)"
                  className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newBodContacto}
                  onChange={(e) => setNewBodContacto(e.target.value)}
                  placeholder="Contacto logístico (email / tel)"
                  className="flex-1 min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                />
                <button
                  type="submit"
                  className="min-h-[48px] px-4 rounded-xl bg-[#0052CC] text-white font-black text-xs sm:text-sm cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          )}

          {/* Alta rápida de CatalogoVino */}
          {showNewVino && (
            <form
              onSubmit={handleCreateVino}
              className="p-3.5 rounded-xl bg-blue-50 border-2 border-[#0052CC] space-y-2.5"
            >
              <h3 className="text-xs font-black uppercase text-[#0052CC]">
                Nueva Ficha en CatalogoVino
              </h3>
              <select
                value={newVinoBodegaId}
                onChange={(e) => setNewVinoBodegaId(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
              >
                {bodegas.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newVinoEtiqueta}
                  onChange={(e) => setNewVinoEtiqueta(e.target.value)}
                  placeholder="Etiqueta (ej. Reserva Cava)"
                  className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                />
                <input
                  type="text"
                  required
                  value={newVinoVarietal}
                  onChange={(e) => setNewVinoVarietal(e.target.value)}
                  placeholder="Varietal (ej. Malbec)"
                  className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={1980}
                  max={2035}
                  value={newVinoAnada}
                  onChange={(e) => setNewVinoAnada(Number(e.target.value))}
                  className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                  aria-label="Añada"
                />
                <input
                  type="number"
                  min={375}
                  max={6000}
                  step={25}
                  value={newVinoVolumen}
                  onChange={(e) => setNewVinoVolumen(Number(e.target.value))}
                  className="min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-sm font-bold text-slate-950"
                  aria-label="Volumen ml"
                />
                <button
                  type="submit"
                  className="min-h-[48px] px-3 rounded-xl bg-[#0052CC] text-white font-black text-xs sm:text-sm cursor-pointer"
                >
                  Catalogar
                </button>
              </div>
            </form>
          )}

          {/* Formulario Principal de LoteIngreso */}
          <form onSubmit={handleSubmitLote} className="space-y-3.5">
            <div>
              <label
                htmlFor="recepcion-vino"
                className="block text-xs font-extrabold text-slate-800 mb-1"
              >
                Vino del Catálogo (Bodega · Etiqueta · Cosecha)
              </label>
              <select
                id="recepcion-vino"
                value={selectedVinoId}
                onChange={(e) => setSelectedVinoId(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-slate-950 font-bold text-sm focus:border-[#0052CC] focus:outline-none"
              >
                {catalogoVinos.map((v) => {
                  const bod = bodegaMap.get(v.bodega_id);
                  return (
                    <option key={v.id} value={v.id}>
                      {bod?.nombre ?? ""} — {v.etiqueta} ({v.varietal} {v.añada}, {v.volumen_ml}ml)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="recepcion-remito"
                  className="block text-xs font-extrabold text-slate-800 mb-1"
                >
                  N° de Remito
                </label>
                <input
                  id="recepcion-remito"
                  type="text"
                  required
                  value={remito}
                  onChange={(e) => setRemito(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white font-mono text-sm font-bold text-slate-950 focus:border-[#0052CC] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="recepcion-obs"
                  className="block text-xs font-extrabold text-slate-800 mb-1"
                >
                  Observaciones de Recepción
                </label>
                <textarea
                  id="recepcion-obs"
                  rows={3}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Ej. Lacrado marino doble, control de corcho aprobado, condiciones de embalaje..."
                  className="w-full min-h-[96px] px-3 py-2.5 rounded-xl border-2 border-slate-400 bg-white text-sm font-semibold leading-relaxed text-slate-950 resize-y focus:border-[#0052CC] focus:outline-none"
                />
              </div>
            </div>

            {/* Cantidades por Formato */}
            <div className="bg-slate-100 border-2 border-slate-300 rounded-xl p-3 space-y-2.5">
              <span className="block text-xs font-black uppercase text-slate-800">
                Unidades físicas a etiquetar con QR
              </span>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="qty-c12"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    Cajas ×12
                  </label>
                  <input
                    id="qty-c12"
                    type="number"
                    min={0}
                    max={50}
                    value={cajas12}
                    onChange={(e) => setCajas12(Math.max(0, Number(e.target.value)))}
                    className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-center text-base font-black tabular-nums text-slate-950"
                  />
                </div>
                <div>
                  <label
                    htmlFor="qty-c6"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    Cajas ×6
                  </label>
                  <input
                    id="qty-c6"
                    type="number"
                    min={0}
                    max={50}
                    value={cajas6}
                    onChange={(e) => setCajas6(Math.max(0, Number(e.target.value)))}
                    className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-center text-base font-black tabular-nums text-slate-950"
                  />
                </div>
                <div>
                  <label
                    htmlFor="qty-b1"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    Bot. Indiv.
                  </label>
                  <input
                    id="qty-b1"
                    type="number"
                    min={0}
                    max={50}
                    value={botellasIndiv}
                    onChange={(e) => setBotellasIndiv(Math.max(0, Number(e.target.value)))}
                    className="w-full min-h-[48px] px-3 rounded-xl border-2 border-slate-400 bg-white text-center text-base font-black tabular-nums text-slate-950"
                  />
                </div>
              </div>
              <p className="text-xs font-extrabold text-slate-800 tabular-nums">
                Total a emitir: <span className="text-[#0052CC]">{totalUnidadesPreview} etiquetas QR</span> ({totalBotellasPreview} botellas equivalentes)
              </p>
            </div>

            <label className="flex items-center gap-3 p-3 rounded-xl border-2 border-slate-300 bg-white min-h-[48px] cursor-pointer">
              <input
                type="checkbox"
                checked={marcarListo}
                onChange={(e) => setMarcarListo(e.target.checked)}
                className="w-5 h-5 accent-[#0052CC]"
              />
              <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                Habilitar directamente como <code className="font-mono text-emerald-800">LISTO_INMERSION</code> (aparece de inmediato en el Checklist 2)
              </span>
            </label>

            <button
              type="submit"
              disabled={totalUnidadesPreview === 0}
              className={`w-full min-h-[52px] rounded-xl font-black text-sm sm:text-base border-2 flex items-center justify-center gap-2 transition-colors ${
                totalUnidadesPreview === 0
                  ? "bg-slate-200 text-slate-500 border-slate-300 cursor-not-allowed"
                  : "bg-[#0C2D48] hover:bg-[#081F33] text-white border-slate-950 cursor-pointer"
              }`}
            >
              <QrCode className="w-5 h-5" />
              <span>Registrar Ingreso y Generar Etiquetas QR</span>
            </button>
          </form>
        </div>
      </section>

      {/* Columna Derecha: Depósito en Tierra + Lotes Recientes */}
      <section className="lg:col-span-6 space-y-4">
        {/* Unidades en EN_DEPOSITO esperando habilitación */}
        <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-950">
                Stock en Depósito en Tierra ({unidadesEnDeposito.length})
              </h3>
              <p className="text-xs font-semibold text-slate-700">
                Unidades en estado <code className="font-mono">EN_DEPOSITO</code> listas para aprobar hacia muelle.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToChecklist}
              className="min-h-[44px] px-3 rounded-xl bg-blue-50 hover:bg-[#0052CC] text-[#0052CC] hover:text-white border-2 border-[#0052CC] text-xs font-extrabold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>Ir al Checklist</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {unidadesEnDeposito.length === 0 ? (
            <p className="text-xs font-bold text-slate-600 py-3 text-center bg-slate-50 rounded-xl border border-slate-200">
              No quedan unidades retenidas en depósito. Todo el stock recibido ya pasó a muelle.
            </p>
          ) : (
            <div className="space-y-2">
              {unidadesEnDeposito.map(({ unidad, vino, bodega, lote }) => (
                <div
                  key={unidad.id}
                  className="p-3 rounded-xl border-2 border-slate-300 bg-slate-50 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-black text-slate-950">
                        {unidad.codigo_qr}
                      </span>
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-slate-200 text-slate-900">
                        {unidad.tipo === "CAJA" ? `Caja ×${unidad.cantidad_botellas}` : "Botella ×1"}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 mt-0.5">
                      {bodega.nombre} · {vino.etiqueta} {vino.añada} ({lote.remito})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMarkReady(unidad.id)}
                    className="min-h-[48px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Pasar a Listo Inmersión</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Historial de Lotes Ingresados con Reimpresión de Etiquetas QR */}
        <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 space-y-3 shadow-sm">
          <h3 className="text-base font-black text-slate-950">
            Lotes Recibidos ({lotesIngreso.length})
          </h3>
          <div className="space-y-2">
            {lotesIngreso.slice(0, 8).map((lote) => {
              const vino = vinoMap.get(lote.vino_id);
              const bodega = vino ? bodegaMap.get(vino.bodega_id) : null;
              const unitsOfLot = enrichedUnidades
                .filter((u) => u.unidad.lote_id === lote.id)
                .map((u) => u.unidad);
              const totalBot = unitsOfLot.reduce((s, u) => s + u.cantidad_botellas, 0);

              return (
                <div
                  key={lote.id}
                  className="p-3 rounded-xl border-2 border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-black text-slate-950">
                        {lote.id}
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-800">
                        {lote.remito}
                      </span>
                      <span className="text-xs font-mono text-slate-600 tabular-nums">
                        {lote.fecha_ingreso}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 mt-0.5">
                      {bodega?.nombre} · {vino?.etiqueta} {vino?.añada}
                    </p>
                    <p className="text-xs font-semibold text-slate-600">
                      {unitsOfLot.length} unid. ({totalBot} bot.) · {lote.observaciones || "Sin observaciones"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrintSheet({ lote, unidades: unitsOfLot })}
                    disabled={unitsOfLot.length === 0}
                    className="min-h-[48px] px-3 rounded-xl bg-slate-100 hover:bg-slate-900 text-slate-900 hover:text-white border-2 border-slate-400 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Ver / Imprimir QR</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <QrLabelSheetModal
        open={Boolean(printSheet)}
        lote={printSheet?.lote ?? null}
        vino={sheetVino}
        bodega={sheetBodega}
        unidades={printSheet?.unidades ?? []}
        onClose={() => setPrintSheet(null)}
      />
    </div>
  );
}
