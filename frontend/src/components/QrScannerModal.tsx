"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, RefreshCw, SwitchCamera, X } from "lucide-react";
import type { EnrichedUnidadStock, RackSubmarino } from "@/types/domain";

interface QrScannerModalProps {
  open: boolean;
  pendingUnits: EnrichedUnidadStock[];
  availableRacks: RackSubmarino[];
  onClose: () => void;
  onScan: (code: string) => boolean;
}

type CameraStatus = "starting" | "active" | "paused" | "error";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export function QrScannerModal({
  open,
  pendingUnits,
  availableRacks,
  onClose,
  onScan,
}: QrScannerModalProps) {
  const [code, setCode] = useState("");
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastDetected, setLastDetected] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const cooldownUntilRef = useRef<number>(0);

  useEffect(() => {
    onScanRef.current = onScan;
    onCloseRef.current = onClose;
  }, [onScan, onClose]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open || !cameraEnabled) {
      stopStream();
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let detector: BarcodeDetectorLike | null = null;

    if (typeof window !== "undefined" && typeof window.BarcodeDetector === "function") {
      try {
        detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
    }

    const handleDetectedText = (rawValue: string) => {
      const cleaned = rawValue.trim();
      if (!cleaned) return;
      const now = Date.now();
      if (now < cooldownUntilRef.current) return;
      cooldownUntilRef.current = now + 1500;
      setLastDetected(cleaned);

      const matched = onScanRef.current(cleaned);
      if (matched) {
        stopStream();
        onCloseRef.current();
      }
    };

    const scanFrame = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        try {
          if (detector) {
            const barcodes = await detector.detect(video);
            if (!cancelled && barcodes.length > 0 && barcodes[0]?.rawValue) {
              handleDetectedText(barcodes[0].rawValue);
            }
          } else {
            let canvas = canvasRef.current;
            if (!canvas) {
              canvas = document.createElement("canvas");
              canvasRef.current = canvas;
            }
            const width = video.videoWidth;
            const height = video.videoHeight;
            if (canvas.width !== width || canvas.height !== height) {
              canvas.width = width;
              canvas.height = height;
            }
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, width, height);
              const imageData = ctx.getImageData(0, 0, width, height);
              const qrResult = jsQR(imageData.data, width, height, {
                inversionAttempts: "dontInvert",
              });
              if (!cancelled && qrResult?.data) {
                handleDetectedText(qrResult.data);
              }
            }
          }
        } catch {
          // Continuar intentando en el siguiente cuadro
        }
      }
      if (!cancelled) {
        timerId = setTimeout(() => {
          void scanFrame();
        }, 140);
      }
    };

    const startCamera = async () => {
      setCameraStatus("starting");
      setCameraError(null);
      setLastDetected(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (!cancelled) {
          setCameraStatus("error");
          setCameraError(
            "El navegador no expone la cámara en este contexto. En celulares por red local se requiere HTTPS (o usar localhost en PC)."
          );
        }
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Fallback genérico para webcams de PC que no aceptan facingMode
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (!cancelled) {
          setCameraStatus("active");
          void scanFrame();
        }
      } catch (err) {
        if (cancelled) return;
        setCameraStatus("error");
        const domErr = err as { name?: string };
        if (domErr?.name === "NotAllowedError" || domErr?.name === "PermissionDeniedError") {
          setCameraError(
            "Permiso de cámara denegado. Habilitá el acceso a la cámara en el navegador y tocá Reintentar."
          );
        } else if (domErr?.name === "NotFoundError" || domErr?.name === "DevicesNotFoundError") {
          setCameraError(
            "No se detectó ninguna cámara conectada en este dispositivo. Podés ingresar el código manualmente abajo."
          );
        } else {
          setCameraError(
            "No se pudo iniciar la cámara (puede estar en uso por otra aplicación). Podés reintentar o ingresar el código manualmente."
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      stopStream();
    };
  }, [open, cameraEnabled, facingMode, retryToken, stopStream]);

  if (!open) return null;

  const handleClose = () => {
    stopStream();
    onClose();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (onScan(code)) {
      setCode("");
      handleClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="bg-white border-4 border-slate-950 rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Cabecera */}
        <div className="p-4 border-b-2 border-slate-300 bg-slate-100 flex items-center justify-between gap-2">
          <div>
            <h3 id="qr-modal-title" className="text-lg font-black text-slate-950 flex items-center gap-2">
              <Camera className="w-5 h-5 text-[#0052CC]" />
              <span>Escáner QR con Cámara</span>
            </h3>
            <p className="text-xs font-bold text-slate-700">
              Apuntá al QR de una unidad (<code className="font-mono">codigo_qr</code>) o de un rack (<code className="font-mono">codigo_rack</code>).
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar escáner QR"
            className="min-h-[48px] min-w-[48px] rounded-xl border-2 border-slate-400 bg-white flex items-center justify-center text-slate-900 hover:bg-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {/* Visor de Cámara en Vivo */}
          <div className="space-y-2">
            <div className="relative w-full aspect-[4/3] bg-slate-950 rounded-2xl border-2 border-slate-900 overflow-hidden flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`w-full h-full object-cover ${
                  cameraEnabled && cameraStatus === "active" ? "block" : "hidden"
                }`}
              />

              {/* Marco guía de enfoque QR */}
              {cameraEnabled && cameraStatus === "active" && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
                  <div className="w-48 h-48 sm:w-56 sm:h-56 border-4 border-emerald-400 rounded-2xl shadow-[0_0_0_9999px_rgba(11,25,44,0.38)]" />
                  <span className="mt-3 px-3 py-1 rounded-full bg-slate-950/85 text-emerald-300 text-xs font-black tracking-wide">
                    Buscando código QR...
                  </span>
                </div>
              )}

              {cameraEnabled && cameraStatus === "starting" && (
                <div className="text-center p-5 space-y-2 text-white">
                  <Camera className="w-9 h-9 mx-auto text-sky-300 animate-pulse" />
                  <p className="text-sm font-black">Activando cámara...</p>
                  <p className="text-xs font-semibold text-slate-300">
                    Aceptá el permiso del navegador si aparece en pantalla.
                  </p>
                </div>
              )}

              {!cameraEnabled && (
                <div className="text-center p-5 space-y-2 text-white">
                  <CameraOff className="w-9 h-9 mx-auto text-slate-400" />
                  <p className="text-sm font-black">Cámara en pausa</p>
                  <p className="text-xs font-semibold text-slate-300">
                    Tocá &ldquo;Activar Cámara&rdquo; para reanudar el escaneo.
                  </p>
                </div>
              )}

              {cameraEnabled && cameraStatus === "error" && (
                <div className="text-center p-5 space-y-2.5 text-white max-w-sm">
                  <CameraOff className="w-9 h-9 mx-auto text-amber-400" />
                  <p className="text-sm font-black text-amber-300">
                    No se pudo habilitar la cámara
                  </p>
                  <p className="text-xs font-semibold text-slate-200 leading-relaxed">
                    {cameraError}
                  </p>
                </div>
              )}
            </div>

            {lastDetected && (
              <p className="text-xs font-extrabold text-amber-950 bg-amber-100 border-2 border-amber-500 rounded-xl px-3 py-2 font-mono">
                Último QR leído: {lastDetected}
              </p>
            )}

            {/* Controles Táctiles de Cámara (>= 48px) */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (cameraStatus === "error") {
                    setRetryToken((n) => n + 1);
                  } else {
                    setCameraEnabled((prev) => {
                      const next = !prev;
                      if (!next) setCameraStatus("paused");
                      return next;
                    });
                  }
                }}
                className="min-h-[48px] px-3 rounded-xl border-2 border-slate-900 bg-slate-100 hover:bg-slate-200 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {cameraStatus === "error" ? (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Reintentar Cámara</span>
                  </>
                ) : cameraEnabled ? (
                  <>
                    <CameraOff className="w-4 h-4" />
                    <span>Pausar Cámara</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>Activar Cámara</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCameraEnabled(true);
                  setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
                }}
                className="min-h-[48px] px-3 rounded-xl border-2 border-[#0052CC] bg-blue-50 hover:bg-blue-100 text-[#0052CC] font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <SwitchCamera className="w-4 h-4" />
                <span>{facingMode === "environment" ? "Cámara Frontal" : "Cámara Trasera"}</span>
              </button>
            </div>
          </div>

          {/* Ingreso manual (respaldo offline / sin cámara) */}
          <div className="pt-3 border-t-2 border-slate-200 space-y-2.5">
            <span className="block text-xs font-extrabold uppercase text-slate-700">
              Ingreso manual de código QR
            </span>
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ej. QR-CAT-22-C06-003 o RACK-A02"
                className="flex-1 min-h-[48px] px-3 rounded-xl border-2 border-slate-500 font-mono text-sm font-bold text-slate-950 focus:border-[#0052CC] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[48px] min-w-[64px] px-4 rounded-xl bg-[#0052CC] hover:bg-[#003E99] text-white font-black text-sm cursor-pointer"
              >
                Leer
              </button>
            </form>
          </div>

          {/* Escaneo rápido de prueba */}
          <div className="space-y-1.5">
            <span className="block text-xs font-extrabold uppercase text-slate-600">
              Escaneo rápido de prueba:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {pendingUnits.slice(0, 5).map(({ unidad }) => (
                <button
                  key={unidad.id}
                  type="button"
                  onClick={() => {
                    if (onScan(unidad.codigo_qr)) handleClose();
                  }}
                  className="min-h-[48px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 border-2 border-slate-300 font-mono text-xs font-extrabold text-slate-950 cursor-pointer"
                >
                  {unidad.codigo_qr}
                </button>
              ))}
              {availableRacks.map((rack) => (
                <button
                  key={rack.id}
                  type="button"
                  onClick={() => {
                    if (onScan(rack.codigo_rack)) handleClose();
                  }}
                  className="min-h-[48px] px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-200 border-2 border-[#0052CC] font-mono text-xs font-extrabold text-[#0052CC] cursor-pointer"
                >
                  {rack.codigo_rack}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
