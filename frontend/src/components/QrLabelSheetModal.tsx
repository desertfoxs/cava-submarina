"use client";

import { useMemo } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { Printer, X } from "lucide-react";
import type { Bodega, CatalogoVino, LoteIngreso, UnidadStock } from "@/types/domain";

interface QrLabelSheetModalProps {
  open: boolean;
  lote: LoteIngreso | null;
  vino: CatalogoVino | null;
  bodega: Bodega | null;
  unidades: UnidadStock[];
  onClose: () => void;
}

/**
 * Genera una matriz QR estándar ISO/IEC 18004 real y escaneable por cualquier cámara
 * con corrección de errores nivel M y zona silenciosa (quiet zone) para etiquetas impermeables.
 */
function buildRealQrData(code: string): { size: number; path: string } {
  const qr = QRCode.create(code, { errorCorrectionLevel: "M" });
  const modules = qr.modules;
  const count = modules.size;
  const margin = 2;
  const totalSize = count + margin * 2;
  const parts: string[] = [];

  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (modules.get(r, c)) {
        parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }

  return { size: totalSize, path: parts.join("") };
}

function QrSvg({ code, large = false }: { code: string; large?: boolean }) {
  const { size, path } = useMemo(() => buildRealQrData(code), [code]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={`${
        large ? "w-56 h-56 border-4 rounded-2xl" : "w-24 h-24 border-2 rounded-lg"
      } bg-white border-slate-950 shrink-0`}
      role="img"
      aria-label={`Código QR ${code}`}
    >
      <rect width={size} height={size} fill="#FFFFFF" />
      <path d={path} fill="#0B192C" />
    </svg>
  );
}

function QrLabelCard({
  unidad,
  lote,
  vino,
  bodega,
  forPrint = false,
}: {
  unidad: UnidadStock;
  lote: LoteIngreso;
  vino: CatalogoVino | null;
  bodega: Bodega | null;
  forPrint?: boolean;
}) {
  if (forPrint) {
    return (
      <div className="w-full max-w-[160mm] bg-white border-4 border-slate-950 rounded-3xl p-8 flex flex-col items-center text-center gap-6">
        <QrSvg code={unidad.codigo_qr} large />
        <div className="w-full space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <span className="px-3.5 py-1.5 rounded-lg bg-slate-950 text-white text-base font-black uppercase tracking-wide">
              {bodega?.nombre ?? "Bodega"}
            </span>
            <span className="px-3.5 py-1.5 rounded-lg bg-amber-100 border-2 border-amber-500 text-amber-950 text-base font-black">
              {unidad.tipo === "CAJA" ? `CAJA ×${unidad.cantidad_botellas}` : "BOTELLA ×1"}
            </span>
          </div>
          <p className="text-2xl font-black text-slate-950 leading-tight">
            {vino ? `${vino.etiqueta} ${vino.añada}` : unidad.lote_id}
          </p>
          <p className="text-base font-bold text-slate-800">
            {vino?.varietal} · {vino?.volumen_ml ?? 750}ml · Remito {lote.remito}
          </p>
          <div className="pt-1">
            <p className="font-mono text-xl font-black text-[#0052CC] bg-blue-50 border-2 border-blue-400 px-4 py-2 rounded-xl inline-block">
              {unidad.codigo_qr}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border-2 border-slate-900 rounded-xl p-3 flex items-center gap-3 shadow-xs">
      <QrSvg code={unidad.codigo_qr} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded bg-slate-950 text-white text-xs font-black uppercase">
            {bodega?.nombre ?? "Bodega"}
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-500 text-amber-950 text-xs font-extrabold">
            {unidad.tipo === "CAJA" ? `CAJA ×${unidad.cantidad_botellas}` : "BOTELLA ×1"}
          </span>
        </div>
        <p className="text-sm font-black text-slate-950 leading-tight">
          {vino ? `${vino.etiqueta} ${vino.añada}` : unidad.lote_id}
        </p>
        <p className="text-xs font-bold text-slate-700">
          {vino?.varietal} · {vino?.volumen_ml ?? 750}ml · Remito {lote.remito}
        </p>
        <p className="font-mono text-xs font-black text-[#0052CC] bg-blue-50 border border-blue-300 px-2 py-1 rounded-md inline-block">
          {unidad.codigo_qr}
        </p>
      </div>
    </div>
  );
}

export function QrLabelSheetModal({
  open,
  lote,
  vino,
  bodega,
  unidades,
  onClose,
}: QrLabelSheetModalProps) {
  if (!open || !lote || unidades.length === 0) return null;

  const printPortal =
    typeof document !== "undefined"
      ? createPortal(
          <div className="qr-print-portal" aria-hidden="true">
            {unidades.map((u) => (
              <div key={u.id} className="qr-print-page">
                <QrLabelCard unidad={u} lote={lote} vino={vino} bodega={bodega} forPrint />
              </div>
            ))}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-sheet-title"
      >
        <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
          <div className="p-4 border-b-2 border-slate-300 bg-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="qr-sheet-title" className="text-lg font-black text-slate-950">
                Etiquetas QR Impermeables — Lote {lote.id}
              </h3>
              <p className="text-xs font-bold text-slate-700">
                {unidades.length}{" "}
                {unidades.length === 1
                  ? "etiqueta lista (1 hoja PDF)"
                  : `etiquetas listas (${unidades.length} hojas PDF, 1 por QR)`}{" "}
                · Remito {lote.remito}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[48px] px-4 rounded-xl bg-[#0C2D48] hover:bg-[#081F33] text-white font-black text-sm flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>
                  Imprimir ({unidades.length} {unidades.length === 1 ? "hoja" : "hojas"})
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar planilla QR"
                className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 bg-white flex items-center justify-center text-slate-900 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50">
            {unidades.map((u) => (
              <QrLabelCard key={u.id} unidad={u} lote={lote} vino={vino} bodega={bodega} />
            ))}
          </div>
        </div>
      </div>
      {printPortal}
    </>
  );
}
