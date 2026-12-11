"use client";

import { useMemo, useState } from "react";
import { Anchor, CheckSquare, PackagePlus, Settings2 } from "lucide-react";
import { AuditSyncModal } from "@/components/AuditSyncModal";
import { CavaMonitorPanel } from "@/components/CavaMonitorPanel";
import { HeaderBar } from "@/components/HeaderBar";
import { LoginScreen } from "@/components/LoginScreen";
import { QrScannerModal } from "@/components/QrScannerModal";
import { RackMapPanel } from "@/components/RackMapPanel";
import { RacksAdminPanel } from "@/components/RacksAdminPanel";
import { RecepcionPanel } from "@/components/RecepcionPanel";
import { SealConfirmationModal } from "@/components/SealConfirmationModal";
import { StockPanel } from "@/components/StockPanel";
import { UsersAdminModal } from "@/components/UsersAdminModal";
import { useAuth } from "@/hooks/useAuth";
import { useImmersionStore } from "@/hooks/useImmersionStore";

type ActiveModule = "recepcion" | "checklist" | "monitor" | "racks_admin";

export function ImmersionChecklistWorkspace() {
  const {
    user,
    authReady,
    authNotice,
    isAdmin,
    usersList,
    usersLoading,
    login,
    logout,
    refreshUsers,
    createUser,
    updateUser,
  } = useAuth();

  const {
    state,
    enrichedUnidades,
    rackMetricsMap,
    activeRack,
    pendingSyncCount,
    justCheckedUnitId,
    isSyncing,
    toast,
    dismissToast,
    createBodega,
    createCatalogoVino,
    createLoteRecepcion,
    markUnitReadyForImmersion,
    toggleUnitAssignment,
    selectActiveRack,
    toggleExpandRack,
    sealRackImmersion,
    extractSubmergedRack,
    rehabilitateUnitForImmersion,
    setRackMaintenanceStatus,
    createRack,
    updateRack,
    setRackActiveStatus,
    toggleOfflineMode,
    syncPendingOperations,
    toggleSound,
    handleQrCodeScan,
    resetDemoData,
  } = useImmersionStore({
    currentUser: user,
    onAuthExpired: (msg) => logout(msg),
  });

  const [activeModule, setActiveModule] = useState<ActiveModule>("checklist");
  const [mobileTab, setMobileTab] = useState<"stock" | "racks">("stock");
  const [sealModalRackId, setSealModalRackId] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showUsersModal, setShowUsersModal] = useState(false);

  const activeRackMetrics = activeRack ? rackMetricsMap.get(activeRack.id) ?? null : null;
  const sealModalRack = useMemo(
    () => state.racks.find((r) => r.id === sealModalRackId) ?? null,
    [state.racks, sealModalRackId]
  );
  const sealModalMetrics = sealModalRack
    ? rackMetricsMap.get(sealModalRack.id) ?? null
    : null;

  const activeRacks = useMemo(
    () => state.racks.filter((r) => r.activo !== false),
    [state.racks]
  );

  const checklistRacks = useMemo(
    () => activeRacks.filter((r) => r.estado !== "EN_MANTENIMIENTO"),
    [activeRacks]
  );

  const maintenanceRacksCount = useMemo(
    () => activeRacks.filter((r) => r.estado === "EN_MANTENIMIENTO").length,
    [activeRacks]
  );

  const effectiveModule: ActiveModule =
    activeModule === "racks_admin" && !isAdmin ? "checklist" : activeModule;

  const { pendingUnits, stagedCount, submergedCount, depositCount, submergedRacksCount } =
    useMemo(() => {
      const pending = enrichedUnidades.filter(
        (item) =>
          item.unidad.estado === "LISTO_INMERSION" &&
          (!item.registro || item.registro.fecha_extraccion_real !== null)
      );
      const staged = enrichedUnidades.filter(
        (item) =>
          item.unidad.estado === "LISTO_INMERSION" &&
          Boolean(item.registro) &&
          item.registro?.fecha_extraccion_real === null
      ).length;
      const submerged = enrichedUnidades.filter(
        (item) => item.unidad.estado === "SUMERGIDO"
      ).length;
      const deposit = enrichedUnidades.filter(
        (item) => item.unidad.estado === "EN_DEPOSITO"
      ).length;
      const subRacks = activeRacks.filter((r) => r.estado === "SUMERGIDO").length;
      return {
        pendingUnits: pending,
        stagedCount: staged,
        submergedCount: submerged,
        depositCount: deposit,
        submergedRacksCount: subRacks,
      };
    }, [enrichedUnidades, activeRacks]);

  const availableRacks = useMemo(
    () =>
      activeRacks.filter(
        (r) => r.estado !== "SUMERGIDO" && r.estado !== "EN_MANTENIMIENTO"
      ),
    [activeRacks]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#EEF2F6] text-[#0B192C] flex items-center justify-center p-4">
        <div className="bg-white border-2 border-slate-400 rounded-2xl px-6 py-5 font-black text-sm text-slate-900 shadow-sm">
          Verificando sesión segura...
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen notice={authNotice} onLogin={login} />;
  }

  const handleLogoutClick = () => {
    if (pendingSyncCount > 0) {
      const ok = window.confirm(
        `Tenés ${pendingSyncCount} operación(es) offline pendientes de sincronizar. Si salís ahora, seguirán guardadas en IndexedDB pero conviene sincronizarlas antes de cambiar de operario. ¿Cerrar sesión igual?`
      );
      if (!ok) return;
    }
    logout();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#EEF2F6] text-[#0B192C]">
      <HeaderBar
        currentUser={user}
        isOffline={state.isOffline}
        pendingSyncCount={pendingSyncCount}
        isSyncing={isSyncing}
        lastSyncAt={state.lastSyncAt}
        soundEnabled={state.soundEnabled}
        registrosCount={state.registrosInmersion.length}
        onToggleOffline={toggleOfflineMode}
        onSyncNow={() => {
          void syncPendingOperations();
        }}
        onOpenQr={() => setShowQrModal(true)}
        onOpenAudit={() => setShowAuditModal(true)}
        onOpenUsers={() => setShowUsersModal(true)}
        onToggleSound={toggleSound}
        onResetDemo={resetDemoData}
        onLogout={handleLogoutClick}
      />

      {/* Navegación Principal de Módulos SDD v1.1 (4.1 / 4.2 / 4.3) */}
      <nav
        className="bg-white border-b-2 border-slate-300 shadow-sm"
        aria-label="Módulos del sistema"
      >
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full lg:w-auto pb-0.5 lg:pb-0">
            <button
              type="button"
              onClick={() => setActiveModule("recepcion")}
              className={`min-h-[48px] px-3.5 py-2 rounded-xl font-extrabold text-xs sm:text-sm border-2 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                effectiveModule === "recepcion"
                  ? "bg-[#0C2D48] text-white border-slate-950"
                  : "bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200"
              }`}
            >
              <PackagePlus className="w-4 h-4 shrink-0" />
              <span>1. Recepción &amp; QR</span>
              {depositCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs bg-amber-300 text-slate-950 font-black tabular-nums">
                  {depositCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveModule("checklist")}
              className={`min-h-[48px] px-3.5 py-2 rounded-xl font-extrabold text-xs sm:text-sm border-2 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                effectiveModule === "checklist"
                  ? "bg-[#0052CC] text-white border-[#003A99]"
                  : "bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200"
              }`}
            >
              <CheckSquare className="w-4 h-4 shrink-0" />
              <span>2. Checklist Inmersión</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-black tabular-nums ${
                  effectiveModule === "checklist"
                    ? "bg-white/25 text-white"
                    : "bg-slate-300 text-slate-900"
                }`}
              >
                {pendingUnits.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule("monitor")}
              className={`min-h-[48px] px-3.5 py-2 rounded-xl font-extrabold text-xs sm:text-sm border-2 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                effectiveModule === "monitor"
                  ? "bg-[#0F4C5C] text-white border-cyan-950"
                  : "bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200"
              }`}
            >
              <Anchor className="w-4 h-4 shrink-0" />
              <span>3. Monitor Cava &amp; Extracción</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-black tabular-nums ${
                  effectiveModule === "monitor"
                    ? "bg-white/25 text-white"
                    : "bg-cyan-950 text-cyan-100"
                }`}
              >
                {submergedRacksCount}
              </span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveModule("racks_admin")}
                className={`min-h-[48px] px-3.5 py-2 rounded-xl font-extrabold text-xs sm:text-sm border-2 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  effectiveModule === "racks_admin"
                    ? "bg-amber-400 text-slate-950 border-slate-950"
                    : "bg-amber-50 text-slate-900 border-amber-400 hover:bg-amber-100"
                }`}
              >
                <Settings2 className="w-4 h-4 shrink-0" />
                <span>4. Gestión de Racks</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-black bg-slate-950 text-amber-300">
                  ADMIN
                </span>
              </button>
            )}
          </div>

          {/* KPIs rápidos + Rack Activo */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold tabular-nums">
            {effectiveModule === "checklist" && activeRack && activeRackMetrics && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0052CC] text-white border-2 border-[#003A99]">
                <span>Activo: {activeRack.codigo_rack}</span>
                <span className="px-1.5 py-0.5 rounded bg-white/20">
                  {activeRackMetrics.ocupado}/{activeRack.capacidad_maxima}
                </span>
              </div>
            )}
            <span className="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-900">
              Pendientes: <strong className="text-blue-800">{pendingUnits.length}</strong>
            </span>
            <span className="px-2.5 py-1.5 rounded-lg bg-emerald-100 border border-emerald-400 text-emerald-950">
              En Muelle: <strong>{stagedCount}</strong>
            </span>
            <span className="px-2.5 py-1.5 rounded-lg bg-cyan-950 text-cyan-100 border border-cyan-800">
              Sumergidas: <strong>{submergedCount}</strong>
            </span>
          </div>
        </div>

        {/* Sub-pestañas Mobile solo para el Checklist 4.2 */}
        {effectiveModule === "checklist" && (
          <div className="lg:hidden grid grid-cols-2 border-t-2 border-slate-300 bg-slate-100">
            <button
              type="button"
              onClick={() => setMobileTab("stock")}
              className={`min-h-[48px] py-3 text-sm font-extrabold border-r border-slate-300 flex items-center justify-center gap-2 cursor-pointer ${
                mobileTab === "stock"
                  ? "bg-[#0052CC] text-white"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200"
              }`}
            >
              <span>Stock Inmersión</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${
                  mobileTab === "stock"
                    ? "bg-white/25 text-white"
                    : "bg-slate-300 text-slate-900"
                }`}
              >
                {pendingUnits.length + stagedCount + submergedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("racks")}
              className={`min-h-[48px] py-3 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
                mobileTab === "racks"
                  ? "bg-[#0052CC] text-white"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200"
              }`}
            >
              <span>Mapa de Racks</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${
                  mobileTab === "racks"
                    ? "bg-white/25 text-white"
                    : "bg-slate-300 text-slate-900"
                }`}
              >
                {checklistRacks.length}
              </span>
            </button>
          </div>
        )}
      </nav>

      {/* Contenido del Módulo Activo */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-4">
        {effectiveModule === "recepcion" && (
          <RecepcionPanel
            bodegas={state.bodegas}
            catalogoVinos={state.catalogoVinos}
            lotesIngreso={state.lotesIngreso}
            enrichedUnidades={enrichedUnidades}
            onCreateBodega={createBodega}
            onCreateVino={createCatalogoVino}
            onCreateLote={createLoteRecepcion}
            onMarkReady={markUnitReadyForImmersion}
            onGoToChecklist={() => setActiveModule("checklist")}
          />
        )}

        {effectiveModule === "checklist" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div
              className={`lg:col-span-7 ${
                mobileTab === "stock" ? "block" : "hidden lg:block"
              }`}
            >
              <StockPanel
                bodegas={state.bodegas}
                unidades={enrichedUnidades}
                activeRack={activeRack}
                justCheckedUnitId={justCheckedUnitId}
                onToggleUnit={toggleUnitAssignment}
              />
            </div>

            <div
              className={`lg:col-span-5 lg:sticky lg:top-[84px] ${
                mobileTab === "racks" ? "block" : "hidden lg:block"
              }`}
            >
              <RackMapPanel
                racks={checklistRacks}
                maintenanceCount={maintenanceRacksCount}
                rackMetricsMap={rackMetricsMap}
                activeRackId={state.activeRackId}
                expandedRackIds={state.expandedRackIds}
                onSelectRack={selectActiveRack}
                onToggleExpand={toggleExpandRack}
                onRemoveUnit={toggleUnitAssignment}
                onOpenSealModal={(rackId) => setSealModalRackId(rackId)}
                onSetRackMaintenance={setRackMaintenanceStatus}
                onGoToMonitor={() => setActiveModule("monitor")}
              />
            </div>
          </div>
        )}

        {effectiveModule === "monitor" && (
          <CavaMonitorPanel
            racks={activeRacks}
            rackMetricsMap={rackMetricsMap}
            enrichedUnidades={enrichedUnidades}
            onExtractRack={extractSubmergedRack}
            onRehabilitateUnit={rehabilitateUnitForImmersion}
            onSetRackMaintenance={setRackMaintenanceStatus}
          />
        )}

        {effectiveModule === "racks_admin" && isAdmin && (
          <RacksAdminPanel
            racks={state.racks}
            rackMetricsMap={rackMetricsMap}
            onCreateRack={createRack}
            onUpdateRack={updateRack}
            onSetRackActive={setRackActiveStatus}
          />
        )}
      </main>

      {/* Toast Operativo */}
      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-xl animate-toast">
          <div
            className={`rounded-2xl px-4 py-3.5 shadow-xl border-2 font-extrabold text-sm flex items-center justify-between gap-3 ${
              toast.kind === "success"
                ? "bg-emerald-900 text-white border-emerald-400"
                : toast.kind === "error"
                  ? "bg-rose-900 text-white border-rose-400"
                  : toast.kind === "warning"
                    ? "bg-amber-400 text-slate-950 border-slate-950"
                    : "bg-slate-900 text-white border-slate-500"
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={dismissToast}
              className="px-2.5 py-1 rounded-lg bg-black/15 font-black text-xs cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}

      <SealConfirmationModal
        rack={sealModalRack}
        metrics={sealModalMetrics}
        onClose={() => setSealModalRackId(null)}
        onConfirm={(rackId, months) => {
          sealRackImmersion(rackId, months);
          setSealModalRackId(null);
        }}
      />

      <QrScannerModal
        open={showQrModal}
        pendingUnits={pendingUnits}
        availableRacks={availableRacks}
        onClose={() => setShowQrModal(false)}
        onScan={(code) => {
          const ok = handleQrCodeScan(code);
          if (ok) setActiveModule("checklist");
          return ok;
        }}
      />

      <AuditSyncModal
        open={showAuditModal}
        isOffline={state.isOffline}
        syncQueue={state.syncQueue}
        registros={state.registrosInmersion}
        unidades={state.unidades}
        racks={state.racks}
        onClose={() => setShowAuditModal(false)}
      />

      {isAdmin && (
        <UsersAdminModal
          open={showUsersModal}
          currentUser={user}
          users={usersList}
          loading={usersLoading}
          onClose={() => setShowUsersModal(false)}
          onRefresh={refreshUsers}
          onCreateUser={createUser}
          onUpdateUser={updateUser}
        />
      )}
    </div>
  );
}
