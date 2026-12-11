"use client";

import {
  AlertTriangle,
  ClipboardList,
  Eye,
  LogOut,
  QrCode,
  RefreshCw,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Waves,
} from "lucide-react";
import type { AuthUser } from "@/types/domain";

interface HeaderBarProps {
  currentUser: AuthUser;
  isOffline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  lastSyncAt: string;
  soundEnabled: boolean;
  registrosCount: number;
  onToggleOffline: () => void;
  onSyncNow: () => void;
  onOpenQr: () => void;
  onOpenAudit: () => void;
  onOpenUsers: () => void;
  onToggleSound: () => void;
  onResetDemo: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  currentUser,
  isOffline,
  pendingSyncCount,
  isSyncing,
  lastSyncAt,
  soundEnabled,
  registrosCount,
  onToggleOffline,
  onSyncNow,
  onOpenQr,
  onOpenAudit,
  onOpenUsers,
  onToggleSound,
  onResetDemo,
  onLogout,
}: HeaderBarProps) {
  const isAdmin = currentUser.rol === "ADMIN";
  const isReadOnly = currentUser.rol === "LECTURA";

  const roleBadgeClasses =
    currentUser.rol === "ADMIN"
      ? "bg-amber-300 text-slate-950 border-amber-500"
      : currentUser.rol === "OPERARIO"
        ? "bg-emerald-300 text-slate-950 border-emerald-500"
        : "bg-sky-200 text-slate-950 border-sky-400";

  return (
    <header className="sticky top-0 z-30 bg-[#0C2D48] text-white border-b-4 border-[#061A2B] shadow-md">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-11 h-11 rounded-xl bg-sky-500/20 border-2 border-sky-300/60 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Waves className="w-6 h-6 text-sky-200" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight leading-tight truncate">
                CAVA SUBMARINA · Checklist de Inmersión
              </h1>
              <span
                className={`px-2 py-0.5 rounded-md border text-xs font-black uppercase ${roleBadgeClasses}`}
              >
                {currentUser.rol}
              </span>
            </div>
            <p className="text-xs text-sky-200 font-medium truncate">
              {currentUser.codigo_operario} ({currentUser.nombre_completo}) · @{currentUser.username} · Últ. sync: {lastSyncAt}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-toggle-offline"
            type="button"
            onClick={onToggleOffline}
            className={`min-h-[48px] min-w-[48px] px-3.5 py-2 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 border-2 transition-colors cursor-pointer ${
              isOffline
                ? "bg-amber-400 text-slate-950 border-amber-200 hover:bg-amber-300"
                : "bg-emerald-700 text-white border-emerald-400 hover:bg-emerald-600"
            }`}
            title="Simular pérdida o recuperación de señal en muelle/embarcación"
          >
            <span
              className={`w-3 h-3 rounded-full ${
                isOffline ? "bg-slate-950" : "bg-emerald-200"
              }`}
            />
            <span>{isOffline ? "MODO OFFLINE" : "ONLINE"}</span>
            {pendingSyncCount > 0 && (
              <span
                className={`ml-1 px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                  isOffline
                    ? "bg-slate-950 text-amber-300"
                    : "bg-amber-300 text-slate-950"
                }`}
              >
                {pendingSyncCount} pend.
              </span>
            )}
          </button>

          {!isOffline && pendingSyncCount > 0 && !isReadOnly && (
            <button
              id="btn-sync-now"
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold text-xs sm:text-sm border-2 border-white flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
              <span>
                {isSyncing ? "Sincronizando..." : `Sincronizar (${pendingSyncCount})`}
              </span>
            </button>
          )}

          {!isReadOnly && (
            <button
              id="btn-open-qr"
              type="button"
              onClick={onOpenQr}
              className="min-h-[48px] min-w-[48px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border-2 border-white/30 font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
              title="Escanear código QR con cámara o ingreso manual"
            >
              <QrCode className="w-5 h-5" />
              <span className="hidden sm:inline">Escanear QR</span>
            </button>
          )}

          <button
            id="btn-open-audit"
            type="button"
            onClick={onOpenAudit}
            className="min-h-[48px] min-w-[48px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border-2 border-white/30 font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
            title="Ver auditoría por responsable y cola Offline"
          >
            <ClipboardList className="w-5 h-5" />
            <span className="hidden md:inline">Auditoría ({registrosCount})</span>
          </button>

          {isAdmin && (
            <button
              id="btn-open-users"
              type="button"
              onClick={onOpenUsers}
              className="min-h-[48px] min-w-[48px] px-3 py-2 rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 border-2 border-amber-500 font-black text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
              title="Administrar usuarios, roles y contraseñas"
            >
              <Users className="w-5 h-5" />
              <span className="hidden md:inline">Usuarios</span>
            </button>
          )}

          <button
            id="btn-toggle-sound"
            type="button"
            onClick={onToggleSound}
            className="min-h-[48px] min-w-[48px] px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border-2 border-white/30 flex items-center justify-center cursor-pointer"
            title={
              soundEnabled
                ? "Silenciar confirmación sonora"
                : "Activar confirmación sonora"
            }
            aria-label="Alternar confirmación sonora"
          >
            {soundEnabled ? (
              <Volume2 className="w-5 h-5" />
            ) : (
              <VolumeX className="w-5 h-5 text-slate-300" />
            )}
          </button>

          {isAdmin && (
            <button
              id="btn-reset-demo"
              type="button"
              onClick={onResetDemo}
              className="min-h-[48px] min-w-[48px] px-2.5 py-2 rounded-xl bg-white/10 hover:bg-rose-700 text-white border-2 border-white/30 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
              title="Restaurar datos de prueba iniciales"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden xl:inline">Reiniciar</span>
            </button>
          )}

          <button
            id="btn-logout"
            type="button"
            onClick={onLogout}
            className="min-h-[48px] min-w-[48px] px-3 py-2 rounded-xl bg-rose-700/90 hover:bg-rose-600 text-white border-2 border-rose-300 font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            title="Cerrar sesión o cambiar de operario"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </div>

      {isReadOnly && (
        <div className="bg-sky-200 text-slate-950 border-t-2 border-slate-950 px-4 py-2">
          <div className="max-w-[1440px] mx-auto flex items-center gap-2 text-xs sm:text-sm font-extrabold">
            <Eye className="w-5 h-5 shrink-0" />
            <span>
              MODO SOLO LECTURA ({currentUser.rol}) — Podés consultar inventario, racks sumergidos y auditoría, pero no realizar modificaciones.
            </span>
          </div>
        </div>
      )}

      {isOffline && (
        <div className="bg-amber-400 text-slate-950 border-t-2 border-slate-950 px-4 py-2">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-extrabold">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>
                MODO OFFLINE — Sin señal de red. Almacenando checklist en IndexedDB local (
                {pendingSyncCount}{" "}
                {pendingSyncCount === 1 ? "cambio pendiente" : "cambios pendientes"} de
                sincronización).
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleOffline}
              className="underline font-black cursor-pointer"
            >
              Reconectar red
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
