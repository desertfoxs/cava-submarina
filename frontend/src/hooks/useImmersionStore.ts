"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSeedState, OPERARIO_ACTUAL } from "@/data/seedData";
import {
  ApiOptimisticConflictError,
  ApiUnauthorizedError,
  isRemoteApiConfigured,
  patchRackEstadoApi,
  patchUnidadEstadoApi,
  patchUpdateRackApi,
  postCreateRackApi,
  postExtractRackApi,
  postLoteRecepcionApi,
  syncPendingOperationsWithApi,
} from "@/lib/apiClient";
import { addMonthsFormatted, formatDateTime } from "@/lib/date";
import { triggerFieldFeedback } from "@/lib/feedback";
import { loadPersistedState, savePersistedState } from "@/lib/storage";
import {
  formatOperarioLabel,
  type AuthUser,
  type Bodega,
  type CapacitySemaphore,
  type CatalogoVino,
  type CreateLoteRecepcionInput,
  type EnrichedUnidadStock,
  type EstadoRackSubmarino,
  type ExtractionUnitResult,
  type FieldToast,
  type LoteIngreso,
  type PersistedImmersionState,
  type RackCapacityMetrics,
  type RackSubmarino,
  type RegistroInmersion,
  type SyncOperation,
  type SyncOperationPayload,
  type TipoExtraccion,
  type TipoSyncOperacion,
  type UnidadStock,
} from "@/types/domain";

function computeRackMetrics(
  rack: RackSubmarino,
  state: PersistedImmersionState
): RackCapacityMetrics {
  const unitMap = new Map(state.unidades.map((u) => [u.id, u]));
  const loteMap = new Map(state.lotesIngreso.map((l) => [l.id, l]));
  const vinoMap = new Map(state.catalogoVinos.map((v) => [v.id, v]));
  const bodegaMap = new Map(state.bodegas.map((b) => [b.id, b]));

  const regs = state.registrosInmersion.filter(
    (r) => r.rack_id === rack.id && r.fecha_extraccion_real === null
  );
  const loadedItems = regs
    .map((registro) => {
      const unidad = unitMap.get(registro.unidad_id);
      if (!unidad) return null;
      const lote = loteMap.get(unidad.lote_id);
      const vino = lote ? vinoMap.get(lote.vino_id) ?? null : null;
      const bodega = vino ? bodegaMap.get(vino.bodega_id) ?? null : null;
      return { unidad, registro, vino, bodega };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const ocupado = loadedItems.reduce((sum, item) => sum + item.unidad.cantidad_botellas, 0);
  const cajasCount = loadedItems.filter((item) => item.unidad.tipo === "CAJA").length;
  const botellasCount = loadedItems.filter((item) => item.unidad.tipo === "BOTELLA").length;
  const porcentaje =
    rack.capacidad_maxima > 0
      ? Math.min(100, Math.round((ocupado / rack.capacidad_maxima) * 100))
      : 0;

  let semaphore: CapacitySemaphore = "GREEN";
  if (rack.estado === "SUMERGIDO") semaphore = "SUBMERGED";
  else if (ocupado >= rack.capacidad_maxima) semaphore = "RED";
  else if (porcentaje >= 80) semaphore = "YELLOW";

  const fechaFondeo =
    rack.estado === "SUMERGIDO" && loadedItems.length > 0
      ? loadedItems[0].registro.fecha_inmersion
      : null;

  const fechaExtraccionEstimada =
    rack.estado === "SUMERGIDO" && loadedItems.length > 0
      ? loadedItems[0].registro.fecha_extraccion_estimada
      : null;

  return {
    loadedItems,
    ocupado,
    cajasCount,
    botellasCount,
    porcentaje,
    semaphore,
    fechaFondeo,
    fechaExtraccionEstimada,
  };
}

function recalculateRackStatuses(state: PersistedImmersionState): RackSubmarino[] {
  return state.racks.map((rack) => {
    if (rack.estado === "SUMERGIDO" || rack.estado === "EN_MANTENIMIENTO") {
      return rack;
    }
    const metrics = computeRackMetrics(rack, state);
    return {
      ...rack,
      estado: metrics.ocupado >= rack.capacidad_maxima ? "LLENO" : "DISPONIBLE",
    };
  });
}

function appendSyncOp(
  state: PersistedImmersionState,
  tipo: TipoSyncOperacion,
  entidad_id: string,
  resumen: string,
  timestamp: string,
  operarioId: string,
  payload?: SyncOperationPayload
): { syncQueue: SyncOperation[]; lastSyncAt: string } {
  const op: SyncOperation = {
    id: `SYNC-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 90 + 10)}`,
    tipo,
    entidad_id,
    operario_id: operarioId,
    timestamp,
    client_timestamp: new Date().toISOString(),
    estado_sync: state.isOffline ? "PENDIENTE" : "SINCRONIZADO",
    resumen,
    payload,
  };
  return {
    syncQueue: [op, ...state.syncQueue],
    lastSyncAt: state.isOffline ? state.lastSyncAt : timestamp,
  };
}

export function useImmersionStore(options?: {
  currentUser?: AuthUser | null;
  onAuthExpired?: (message: string) => void;
}) {
  const currentUser = options?.currentUser ?? null;
  const onAuthExpired = options?.onAuthExpired;
  const operarioActual = currentUser ? formatOperarioLabel(currentUser) : OPERARIO_ACTUAL;
  const isReadOnly = currentUser?.rol === "LECTURA";

  const [state, setState] = useState<PersistedImmersionState>(() => createSeedState());
  const [hydrated, setHydrated] = useState(false);
  const [justCheckedUnitId, setJustCheckedUnitId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<FieldToast | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((kind: FieldToast["kind"], message: string) => {
    setToast({ id: `${Date.now()}`, kind, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  useEffect(() => {
    let active = true;
    loadPersistedState().then((saved) => {
      if (!active) return;
      if (saved) {
        setState({ ...saved, racks: recalculateRackStatuses(saved) });
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void savePersistedState(state);
  }, [state, hydrated]);

  const enrichedUnidades = useMemo<EnrichedUnidadStock[]>(() => {
    const bodegaMap = new Map(state.bodegas.map((b) => [b.id, b]));
    const vinoMap = new Map(state.catalogoVinos.map((v) => [v.id, v]));
    const loteMap = new Map(state.lotesIngreso.map((l) => [l.id, l]));
    const rackMap = new Map(state.racks.map((r) => [r.id, r]));

    // Prioriza el registro activo (sin fecha_extraccion_real) o el cerrado más reciente
    const regByUnit = new Map<string, RegistroInmersion>();
    for (const reg of state.registrosInmersion) {
      const existing = regByUnit.get(reg.unidad_id);
      if (
        !existing ||
        reg.fecha_extraccion_real === null ||
        existing.fecha_extraccion_real !== null
      ) {
        regByUnit.set(reg.unidad_id, reg);
      }
    }

    return state.unidades
      .map((unidad) => {
        const lote = loteMap.get(unidad.lote_id);
        const vino = lote ? vinoMap.get(lote.vino_id) : undefined;
        const bodega = vino ? bodegaMap.get(vino.bodega_id) : undefined;
        if (!lote || !vino || !bodega) return null;
        const registro = regByUnit.get(unidad.id) ?? null;
        const rackAsignado = registro ? rackMap.get(registro.rack_id) ?? null : null;
        return { unidad, lote, vino, bodega, registro, rackAsignado };
      })
      .filter((item): item is EnrichedUnidadStock => item !== null);
  }, [state]);

  const rackMetricsMap = useMemo(() => {
    const map = new Map<string, RackCapacityMetrics>();
    for (const rack of state.racks) {
      map.set(rack.id, computeRackMetrics(rack, state));
    }
    return map;
  }, [state]);

  const activeRack = useMemo(
    () =>
      state.racks.find(
        (r) =>
          r.id === state.activeRackId &&
          r.activo !== false &&
          r.estado !== "EN_MANTENIMIENTO" &&
          r.estado !== "SUMERGIDO"
      ) ?? null,
    [state.racks, state.activeRackId]
  );

  const pendingSyncCount = useMemo(
    () => state.syncQueue.filter((op) => op.estado_sync === "PENDIENTE").length,
    [state.syncQueue]
  );

  // ===========================================================================
  // MÓDULO 4.1: Recepción, Catalogación y Emisión de Etiquetas QR
  // ===========================================================================
  const blockIfReadOnly = useCallback((): boolean => {
    if (!isReadOnly) return false;
    triggerFieldFeedback("error", state.soundEnabled);
    showToast("warning", "Tu cuenta tiene rol LECTURA (solo consulta). No podés modificar datos.");
    return true;
  }, [isReadOnly, state.soundEnabled, showToast]);

  const createBodega = useCallback(
    (input: { nombre: string; region: string; contacto: string }): Bodega | null => {
      if (blockIfReadOnly()) return null;
      const cleanName = input.nombre.trim();
      if (!cleanName) return null;
      const dup = state.bodegas.find(
        (b) => b.nombre.toLowerCase() === cleanName.toLowerCase()
      );
      if (dup) {
        showToast("warning", `La bodega "${cleanName}" ya existe en el catálogo.`);
        return null;
      }
      const nueva: Bodega = {
        id: `BOD-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        nombre: cleanName,
        region: input.region.trim() || "Mendoza",
        contacto: input.contacto.trim() || "logistica@bodega.example",
      };
      setState((prev) => ({ ...prev, bodegas: [...prev.bodegas, nueva] }));
      triggerFieldFeedback("assign", state.soundEnabled);
      showToast("success", `Bodega "${nueva.nombre}" agregada al catálogo.`);
      return nueva;
    },
    [blockIfReadOnly, state.bodegas, state.soundEnabled, showToast]
  );

  const createCatalogoVino = useCallback(
    (input: {
      bodega_id: string;
      etiqueta: string;
      varietal: string;
      añada: number;
      volumen_ml: number;
    }): CatalogoVino | null => {
      if (blockIfReadOnly()) return null;
      const cleanLabel = input.etiqueta.trim();
      if (!cleanLabel) return null;
      const nuevo: CatalogoVino = {
        id: `VIN-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        bodega_id: input.bodega_id,
        etiqueta: cleanLabel,
        varietal: input.varietal.trim() || "Malbec",
        añada: input.añada,
        volumen_ml: input.volumen_ml,
      };
      setState((prev) => ({ ...prev, catalogoVinos: [...prev.catalogoVinos, nuevo] }));
      triggerFieldFeedback("assign", state.soundEnabled);
      showToast("success", `Vino "${nuevo.etiqueta} ${nuevo.añada}" catalogado.`);
      return nuevo;
    },
    [blockIfReadOnly, state.soundEnabled, showToast]
  );

  const createLoteRecepcion = useCallback(
    (input: CreateLoteRecepcionInput): { lote: LoteIngreso; unidades: UnidadStock[] } | null => {
      if (blockIfReadOnly()) return null;
      const vino = state.catalogoVinos.find((v) => v.id === input.vino_id);
      if (!vino) {
        showToast("error", "Seleccioná un vino válido del catálogo.");
        return null;
      }
      const bodega = state.bodegas.find((b) => b.id === vino.bodega_id);
      const prefixBod = (bodega?.nombre ?? "VIN")
        .replace(/[^A-Za-z]/g, "")
        .slice(0, 3)
        .toUpperCase();
      const yearShort = String(vino.añada).slice(-2);
      const nowStr = formatDateTime(new Date());
      const stamp = Date.now().toString(36).slice(-4).toUpperCase();

      const lote: LoteIngreso = {
        id: `LOT-2026-${stamp}`,
        vino_id: vino.id,
        fecha_ingreso: nowStr,
        remito: input.remito.trim() || `REM-${stamp}`,
        observaciones: input.observaciones.trim(),
      };

      const estadoInicial = input.marcar_listo_inmersion ? "LISTO_INMERSION" : "EN_DEPOSITO";
      const nuevasUnidades: UnidadStock[] = [];
      let idx = 0;

      for (const spec of input.unidades) {
        if (spec.cantidad_unidades <= 0) continue;
        const fmt =
          spec.tipo === "CAJA"
            ? `C${String(spec.cantidad_botellas).padStart(2, "0")}`
            : "B01";
        for (let i = 0; i < spec.cantidad_unidades; i += 1) {
          idx += 1;
          const seqStr = String(state.unidades.length + idx).padStart(3, "0");
          nuevasUnidades.push({
            id: `UNI-${stamp}-${idx}`,
            lote_id: lote.id,
            codigo_qr: `QR-${prefixBod}-${yearShort}-${fmt}-${seqStr}`,
            tipo: spec.tipo,
            cantidad_botellas: spec.tipo === "BOTELLA" ? 1 : spec.cantidad_botellas,
            estado: estadoInicial,
          });
        }
      }

      if (nuevasUnidades.length === 0) {
        showToast("warning", "Indicá al menos 1 unidad física para generar etiquetas QR.");
        return null;
      }

      const totalBotellas = nuevasUnidades.reduce((s, u) => s + u.cantidad_botellas, 0);

      setState((prev) => {
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "INGRESO_LOTE",
          lote.id,
          `Lote ${lote.id} (${lote.remito}): ${nuevasUnidades.length} unid. / ${totalBotellas} bot. [${estadoInicial}]`,
          nowStr,
          operarioActual
        );
        return {
          ...prev,
          lotesIngreso: [lote, ...prev.lotesIngreso],
          unidades: [...nuevasUnidades, ...prev.unidades],
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void postLoteRecepcionApi(input, operarioActual).catch(() => {
          // Respaldado localmente en IndexedDB
        });
      }

      triggerFieldFeedback("seal", state.soundEnabled);
      showToast(
        "success",
        `Lote ${lote.id} ingresado: ${nuevasUnidades.length} etiquetas QR generadas (${totalBotellas} bot.).`
      );
      return { lote, unidades: nuevasUnidades };
    },
    [
      blockIfReadOnly,
      operarioActual,
      state.bodegas,
      state.catalogoVinos,
      state.isOffline,
      state.soundEnabled,
      state.unidades.length,
      showToast,
    ]
  );

  const markUnitReadyForImmersion = useCallback(
    (unidadId: string) => {
      if (blockIfReadOnly()) return;
      const unidad = state.unidades.find((u) => u.id === unidadId);
      if (!unidad || unidad.estado !== "EN_DEPOSITO") return;
      const nowStr = formatDateTime(new Date());

      setState((prev) => {
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "TRANSICION_UNIDAD",
          unidad.id,
          `${unidad.codigo_qr}: EN_DEPOSITO → LISTO_INMERSION`,
          nowStr,
          operarioActual,
          { unidad_id: unidad.id }
        );
        return {
          ...prev,
          unidades: prev.unidades.map((u) =>
            u.id === unidadId ? { ...u, estado: "LISTO_INMERSION" } : u
          ),
          syncQueue,
          lastSyncAt,
        };
      });
      triggerFieldFeedback("assign", state.soundEnabled);
      showToast("success", `${unidad.codigo_qr} habilitada como LISTO_INMERSION.`);
    },
    [blockIfReadOnly, operarioActual, state.unidades, state.soundEnabled, showToast]
  );

  // ===========================================================================
  // MÓDULO 4.2: Checklist Visual de Inmersión y Mapa de Racks
  // ===========================================================================
  const toggleUnitAssignment = useCallback(
    (unidadId: string) => {
      if (blockIfReadOnly()) return;
      const unidad = state.unidades.find((u) => u.id === unidadId);
      if (!unidad) return;

      if (unidad.estado === "SUMERGIDO") {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("warning", `${unidad.codigo_qr} ya está SUMERGIDO y sellado (registro inmutable).`);
        return;
      }

      if (unidad.estado !== "LISTO_INMERSION") {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast(
          "warning",
          `${unidad.codigo_qr} está en estado ${unidad.estado}. Habilitala en Recepción primero.`
        );
        return;
      }

      const existingReg = state.registrosInmersion.find(
        (r) => r.unidad_id === unidad.id && r.fecha_extraccion_real === null
      );
      const now = new Date();
      const nowStr = formatDateTime(now);

      if (existingReg) {
        const assignedRack = state.racks.find((r) => r.id === existingReg.rack_id);
        if (assignedRack?.estado === "SUMERGIDO") {
          triggerFieldFeedback("error", state.soundEnabled);
          showToast("error", `No se puede modificar: ${assignedRack.codigo_rack} ya fue sellado.`);
          return;
        }

        const expectedRackVer = assignedRack?.version ?? 1;
        setState((prev) => {
          const nextRegistros = prev.registrosInmersion.filter(
            (r) => !(r.unidad_id === unidad.id && r.fecha_extraccion_real === null)
          );
          const bumpedRacks = prev.racks.map((r) =>
            r.id === existingReg.rack_id ? { ...r, version: (r.version ?? 1) + 1 } : r
          );
          const draft = { ...prev, racks: bumpedRacks, registrosInmersion: nextRegistros };
          const { syncQueue, lastSyncAt } = appendSyncOp(
            prev,
            "DESASIGNAR_UNIDAD",
            unidad.id,
            `${unidad.codigo_qr} retirada de ${assignedRack?.codigo_rack ?? "rack"}`,
            nowStr,
            operarioActual,
            {
              rack_id: existingReg.rack_id,
              unidad_id: unidad.id,
              expected_rack_version: expectedRackVer,
            }
          );
          return {
            ...draft,
            racks: recalculateRackStatuses(draft),
            syncQueue,
            lastSyncAt,
          };
        });

        triggerFieldFeedback("unassign", state.soundEnabled);
        showToast("info", `${unidad.codigo_qr} devuelta a stock pendiente.`);
        return;
      }

      const targetRack = state.racks.find((r) => r.id === state.activeRackId);
      if (!targetRack) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("error", "Seleccioná un Rack activo disponible antes de marcar unidades.");
        return;
      }

      if (targetRack.estado === "SUMERGIDO" || targetRack.estado === "EN_MANTENIMIENTO") {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("error", `${targetRack.codigo_rack} está ${targetRack.estado}. Elegí otro rack activo.`);
        return;
      }

      const metrics = computeRackMetrics(targetRack, state);
      const libres = targetRack.capacidad_maxima - metrics.ocupado;
      if (unidad.cantidad_botellas > libres) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast(
          "error",
          `Sin espacio en ${targetRack.codigo_rack}: quedan ${libres} bot. libres y esta unidad requiere ${unidad.cantidad_botellas}.`
        );
        return;
      }

      const newReg: RegistroInmersion = {
        id: `REG-${Date.now().toString(36).toUpperCase()}`,
        unidad_id: unidad.id,
        rack_id: targetRack.id,
        fecha_inmersion: nowStr,
        fecha_extraccion_estimada: addMonthsFormatted(now, 6),
        fecha_extraccion_real: null,
        operario_id: operarioActual,
      };

      const expectedRackVer = targetRack.version ?? 1;
      setState((prev) => {
        const bumpedRacks = prev.racks.map((r) =>
          r.id === targetRack.id ? { ...r, version: (r.version ?? 1) + 1 } : r
        );
        const draft = {
          ...prev,
          racks: bumpedRacks,
          registrosInmersion: [...prev.registrosInmersion, newReg],
        };
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "ASIGNAR_UNIDAD",
          unidad.id,
          `${unidad.codigo_qr} (${unidad.cantidad_botellas} bot.) → ${targetRack.codigo_rack}`,
          nowStr,
          operarioActual,
          {
            rack_id: targetRack.id,
            unidad_id: unidad.id,
            meses_crianza: 6,
            expected_rack_version: expectedRackVer,
          }
        );
        return {
          ...draft,
          racks: recalculateRackStatuses(draft),
          syncQueue,
          lastSyncAt,
        };
      });

      setJustCheckedUnitId(unidad.id);
      setTimeout(() => {
        setJustCheckedUnitId((curr) => (curr === unidad.id ? null : curr));
      }, 450);

      triggerFieldFeedback("assign", state.soundEnabled);
      const newOcupado = metrics.ocupado + unidad.cantidad_botellas;
      const newPct = Math.round((newOcupado / targetRack.capacidad_maxima) * 100);
      if (newOcupado >= targetRack.capacidad_maxima) {
        showToast(
          "warning",
          `${targetRack.codigo_rack} COMPLETO (${newOcupado}/${targetRack.capacidad_maxima} bot.). Listo para Sellar Inmersión.`
        );
      } else if (newPct >= 80) {
        showToast(
          "warning",
          `${unidad.codigo_qr} cargada en ${targetRack.codigo_rack} (${newPct}% — alerta capacidad >80%).`
        );
      } else {
        showToast("success", `${unidad.codigo_qr} asignada a ${targetRack.codigo_rack} · ${nowStr}`);
      }
    },
    [blockIfReadOnly, operarioActual, state, showToast]
  );

  const selectActiveRack = useCallback(
    (rackId: string) => {
      const rack = state.racks.find((r) => r.id === rackId);
      if (!rack) return;
      if (rack.estado === "SUMERGIDO" || rack.estado === "EN_MANTENIMIENTO") {
        setState((prev) => ({
          ...prev,
          expandedRackIds: prev.expandedRackIds.includes(rackId)
            ? prev.expandedRackIds.filter((id) => id !== rackId)
            : [...prev.expandedRackIds, rackId],
        }));
        showToast("info", `${rack.codigo_rack} está ${rack.estado} (solo lectura).`);
        return;
      }

      setState((prev) => ({
        ...prev,
        activeRackId: rackId,
        expandedRackIds: prev.expandedRackIds.includes(rackId)
          ? prev.expandedRackIds
          : [...prev.expandedRackIds, rackId],
      }));
    },
    [state.racks, showToast]
  );

  const toggleExpandRack = useCallback((rackId: string) => {
    setState((prev) => ({
      ...prev,
      expandedRackIds: prev.expandedRackIds.includes(rackId)
        ? prev.expandedRackIds.filter((id) => id !== rackId)
        : [...prev.expandedRackIds, rackId],
    }));
  }, []);

  const sealRackImmersion = useCallback(
    (rackId: string, months: number) => {
      if (blockIfReadOnly()) return;
      const rack = state.racks.find((r) => r.id === rackId);
      if (!rack || rack.estado === "SUMERGIDO") return;

      const metrics = computeRackMetrics(rack, state);
      if (metrics.loadedItems.length === 0) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("warning", `Cargá al menos 1 unidad en ${rack.codigo_rack} antes de sellar.`);
        return;
      }

      const now = new Date();
      const nowStr = formatDateTime(now);
      const estExtraction = addMonthsFormatted(now, months);

      const expectedRackVer = rack.version ?? 1;
      setState((prev) => {
        const affectedUnitIds = new Set(
          prev.registrosInmersion
            .filter((r) => r.rack_id === rackId && r.fecha_extraccion_real === null)
            .map((r) => r.unidad_id)
        );
        const nextRacks = prev.racks.map((r) =>
          r.id === rackId
            ? { ...r, estado: "SUMERGIDO" as const, version: (r.version ?? 1) + 1 }
            : r
        );
        const nextUnidades = prev.unidades.map((u) =>
          affectedUnitIds.has(u.id)
            ? { ...u, estado: "SUMERGIDO" as const, version: (u.version ?? 1) + 1 }
            : u
        );
        const nextRegistros = prev.registrosInmersion.map((reg) =>
          reg.rack_id === rackId && reg.fecha_extraccion_real === null
            ? {
                ...reg,
                fecha_inmersion: nowStr,
                fecha_extraccion_estimada: estExtraction,
                operario_id: operarioActual,
              }
            : reg
        );
        const nextAvail = nextRacks.find(
          (r) => r.activo !== false && (r.estado === "DISPONIBLE" || r.estado === "LLENO")
        );
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "SELLAR_INMERSION",
          rack.id,
          `${rack.codigo_rack} SELLADO → SUMERGIDO (${metrics.loadedItems.length} unid. / ${metrics.ocupado} bot.)`,
          nowStr,
          operarioActual,
          { rack_id: rack.id, meses_crianza: months, expected_rack_version: expectedRackVer }
        );

        return {
          ...prev,
          racks: nextRacks,
          unidades: nextUnidades,
          registrosInmersion: nextRegistros,
          activeRackId: nextAvail ? nextAvail.id : null,
          syncQueue,
          lastSyncAt,
        };
      });

      triggerFieldFeedback("seal", state.soundEnabled);
      showToast("success", `Inmersión sellada: ${rack.codigo_rack} marcado como SUMERGIDO (${nowStr}).`);
    },
    [blockIfReadOnly, operarioActual, state, showToast]
  );

  // ===========================================================================
  // MÓDULO 4.3: Monitor de Cava Submarina y Extracción (DEFINITIVA / REVISIÓN / MERMA)
  // ===========================================================================
  const extractSubmergedRack = useCallback(
    (
      rackId: string,
      tipoExtraccion: TipoExtraccion,
      estadoDestinoRack: Extract<EstadoRackSubmarino, "DISPONIBLE" | "EN_MANTENIMIENTO">,
      resultados: ExtractionUnitResult[]
    ) => {
      if (blockIfReadOnly()) return;
      const rack = state.racks.find((r) => r.id === rackId);
      if (!rack || rack.estado !== "SUMERGIDO") return;

      const now = new Date();
      const nowStr = formatDateTime(now);
      const estNext = addMonthsFormatted(now, 6);
      const outcomeMap = new Map(resultados.map((r) => [r.unidad_id, r]));
      const defaultEstado: "EXTRAIDO" | "LISTO_INMERSION" =
        tipoExtraccion === "REVISION" ? "LISTO_INMERSION" : "EXTRAIDO";

      const activeRegs = state.registrosInmersion.filter(
        (r) => r.rack_id === rackId && r.fecha_extraccion_real === null
      );
      let extraidas = 0;
      let enRevision = 0;
      let mermas = 0;
      const revisionUnitIds: string[] = [];
      for (const reg of activeRegs) {
        const res = outcomeMap.get(reg.unidad_id)?.estado_final ?? defaultEstado;
        if (res === "EXTRAIDO") extraidas += 1;
        else if (res === "LISTO_INMERSION") {
          enRevision += 1;
          revisionUnitIds.push(reg.unidad_id);
        } else {
          mermas += 1;
        }
      }

      const shouldRelinkToRack =
        estadoDestinoRack === "DISPONIBLE" && revisionUnitIds.length > 0;

      const expectedRackVer = rack.version ?? 1;
      setState((prev) => {
        const closedRegistros = prev.registrosInmersion.map((reg) =>
          reg.rack_id === rackId && reg.fecha_extraccion_real === null
            ? { ...reg, fecha_extraccion_real: nowStr }
            : reg
        );
        const stamp = Date.now().toString(36).toUpperCase();
        const relinkedRegistros: RegistroInmersion[] = shouldRelinkToRack
          ? revisionUnitIds.map((unidadId, idx) => ({
              id: `REG-${stamp}-${idx + 1}`,
              unidad_id: unidadId,
              rack_id: rack.id,
              fecha_inmersion: nowStr,
              fecha_extraccion_estimada: estNext,
              fecha_extraccion_real: null,
              operario_id: operarioActual,
            }))
          : [];
        const nextRegistros = [...closedRegistros, ...relinkedRegistros];

        const unitIdsInRack = new Set(activeRegs.map((r) => r.unidad_id));
        const nextUnidades = prev.unidades.map((u) => {
          if (!unitIdsInRack.has(u.id)) return u;
          const finalEstado = outcomeMap.get(u.id)?.estado_final ?? defaultEstado;
          return { ...u, estado: finalEstado, version: (u.version ?? 1) + 1 };
        });
        const baseRacks = prev.racks.map((r) =>
          r.id === rackId
            ? { ...r, estado: estadoDestinoRack, version: (r.version ?? 1) + 1 }
            : r
        );
        const draft: PersistedImmersionState = {
          ...prev,
          racks: baseRacks,
          unidades: nextUnidades,
          registrosInmersion: nextRegistros,
        };
        const nextRacks = recalculateRackStatuses(draft);

        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "EXTRAER_RACK",
          rack.id,
          `${rack.codigo_rack} EXTRAÍDO [${tipoExtraccion}] (${extraidas} comerciales, ${enRevision} revisión${
            shouldRelinkToRack ? ` vinculadas a ${rack.codigo_rack}` : ""
          }, ${mermas} mermas) → ${estadoDestinoRack}`,
          nowStr,
          operarioActual,
          { rack_id: rack.id }
        );

        const nextExpanded =
          shouldRelinkToRack && !prev.expandedRackIds.includes(rack.id)
            ? [...prev.expandedRackIds, rack.id]
            : prev.expandedRackIds;

        const fallbackActive =
          nextRacks.find(
            (r) =>
              r.activo !== false &&
              (r.estado === "DISPONIBLE" || r.estado === "LLENO")
          )?.id ?? null;

        return {
          ...draft,
          racks: nextRacks,
          expandedRackIds: nextExpanded,
          activeRackId: shouldRelinkToRack
            ? rack.id
            : prev.activeRackId === rack.id && estadoDestinoRack === "EN_MANTENIMIENTO"
              ? fallbackActive
              : prev.activeRackId ??
                (estadoDestinoRack === "DISPONIBLE" ? rack.id : fallbackActive),
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void postExtractRackApi(
          rackId,
          operarioActual,
          tipoExtraccion,
          estadoDestinoRack,
          resultados,
          expectedRackVer
        ).catch((err) => {
          if (err instanceof ApiOptimisticConflictError) {
            showToast("warning", err.message);
          }
        });
      }

      triggerFieldFeedback("seal", state.soundEnabled);
      const summaryParts: string[] = [];
      if (extraidas > 0) summaryParts.push(`${extraidas} Comercial`);
      if (enRevision > 0) {
        summaryParts.push(
          shouldRelinkToRack
            ? `${enRevision} Revisión (vinculadas a ${rack.codigo_rack} en 2)`
            : `${enRevision} Revisión (desvinculadas en 2)`
        );
      }
      if (mermas > 0) summaryParts.push(`${mermas} Merma`);
      showToast(
        "success",
        `Extracción registrada en ${rack.codigo_rack}: ${summaryParts.join(" · ")} (${nowStr}).`
      );
    },
    [
      blockIfReadOnly,
      operarioActual,
      state.isOffline,
      state.racks,
      state.registrosInmersion,
      state.soundEnabled,
      showToast,
    ]
  );

  const rehabilitateUnitForImmersion = useCallback(
    (unidadId: string) => {
      if (blockIfReadOnly()) return;
      const unidad = state.unidades.find((u) => u.id === unidadId);
      if (!unidad || unidad.estado !== "EXTRAIDO") return;
      const nowStr = formatDateTime(new Date());

      const expectedUnitVer = unidad.version ?? 1;
      setState((prev) => {
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "TRANSICION_UNIDAD",
          unidad.id,
          `${unidad.codigo_qr}: EXTRAIDO → LISTO_INMERSION (Revisión para re-inmersión)`,
          nowStr,
          operarioActual,
          { unidad_id: unidad.id }
        );
        return {
          ...prev,
          unidades: prev.unidades.map((u) =>
            u.id === unidadId
              ? { ...u, estado: "LISTO_INMERSION", version: (u.version ?? 1) + 1 }
              : u
          ),
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void patchUnidadEstadoApi(
          unidad.id,
          "LISTO_INMERSION",
          operarioActual,
          "Rehabilitada tras revisión para nueva inmersión",
          expectedUnitVer
        ).catch((err) => {
          if (err instanceof ApiOptimisticConflictError) {
            showToast("warning", err.message);
          }
        });
      }

      triggerFieldFeedback("assign", state.soundEnabled);
      showToast(
        "success",
        `${unidad.codigo_qr} volvió a LISTO_INMERSION. Ya podés volver a sumergirla desde el Checklist 2.`
      );
    },
    [blockIfReadOnly, operarioActual, state.isOffline, state.unidades, state.soundEnabled, showToast]
  );

  const setRackMaintenanceStatus = useCallback(
    (rackId: string, estado: "DISPONIBLE" | "EN_MANTENIMIENTO") => {
      if (blockIfReadOnly()) return;
      const rack = state.racks.find((r) => r.id === rackId);
      if (!rack) return;
      if (rack.estado === "SUMERGIDO") {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("error", `${rack.codigo_rack} está SUMERGIDO y no puede cambiar de estado.`);
        return;
      }
      const metrics = computeRackMetrics(rack, state);
      if (estado === "EN_MANTENIMIENTO" && metrics.loadedItems.length > 0) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast(
          "warning",
          `Retirá las ${metrics.loadedItems.length} unidades cargadas en ${rack.codigo_rack} antes de pasarlo a mantenimiento.`
        );
        return;
      }

      const nowStr = formatDateTime(new Date());
      const detalle =
        estado === "DISPONIBLE"
          ? `${rack.codigo_rack} habilitado tras mantenimiento → DISPONIBLE`
          : `${rack.codigo_rack} enviado a EN_MANTENIMIENTO`;

      const expectedRackVer = rack.version ?? 1;
      setState((prev) => {
        const nextRacks = prev.racks.map((r) =>
          r.id === rackId ? { ...r, estado, version: (r.version ?? 1) + 1 } : r
        );
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "TRANSICION_RACK",
          rack.id,
          detalle,
          nowStr,
          operarioActual,
          { rack_id: rack.id }
        );
        const nextActive =
          estado === "EN_MANTENIMIENTO" && prev.activeRackId === rackId
            ? nextRacks.find((r) => r.estado === "DISPONIBLE" || r.estado === "LLENO")?.id ?? null
            : estado === "DISPONIBLE" && !prev.activeRackId
              ? rackId
              : prev.activeRackId;

        return {
          ...prev,
          racks: nextRacks,
          activeRackId: nextActive,
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void patchRackEstadoApi(rackId, estado, operarioActual, detalle, expectedRackVer).catch(
          (err) => {
            if (err instanceof ApiOptimisticConflictError) {
              showToast("warning", err.message);
            }
          }
        );
      }

      triggerFieldFeedback(estado === "DISPONIBLE" ? "assign" : "unassign", state.soundEnabled);
      showToast(
        estado === "DISPONIBLE" ? "success" : "info",
        estado === "DISPONIBLE"
          ? `${rack.codigo_rack} habilitado como DISPONIBLE. Ya podés usarlo en el Checklist 2.`
          : `${rack.codigo_rack} marcado EN_MANTENIMIENTO.`
      );
    },
    [blockIfReadOnly, operarioActual, state, showToast]
  );

  const blockIfNotAdmin = useCallback((): boolean => {
    if (currentUser?.rol === "ADMIN") return false;
    triggerFieldFeedback("error", state.soundEnabled);
    showToast("warning", "Solo un usuario con rol ADMIN puede administrar racks.");
    return true;
  }, [currentUser?.rol, state.soundEnabled, showToast]);

  const createRack = useCallback(
    (input: {
      codigo_rack: string;
      nombre: string;
      capacidad_maxima: number;
      estado: "DISPONIBLE" | "EN_MANTENIMIENTO";
    }): RackSubmarino | null => {
      if (blockIfNotAdmin()) return null;
      const cleanCode = input.codigo_rack.trim().toUpperCase();
      const cleanName = input.nombre.trim();
      if (!cleanCode || !cleanName || input.capacidad_maxima <= 0) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("warning", "Completá código, nombre y una capacidad válida mayor a 0.");
        return null;
      }
      if (state.racks.some((r) => r.codigo_rack.toUpperCase() === cleanCode)) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("warning", `Ya existe un rack con código "${cleanCode}".`);
        return null;
      }

      const nowStr = formatDateTime(new Date());
      const nuevo: RackSubmarino = {
        id: `RCK-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        codigo_rack: cleanCode,
        nombre: cleanName,
        capacidad_maxima: Math.floor(input.capacidad_maxima),
        estado: input.estado,
        activo: true,
        desactivado_en: null,
        version: 1,
      };

      setState((prev) => {
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "ABM_RACK",
          nuevo.id,
          `Alta Rack ${nuevo.codigo_rack} (${nuevo.capacidad_maxima} bot.) [${nuevo.estado}]`,
          nowStr,
          operarioActual,
          { rack_id: nuevo.id }
        );
        return {
          ...prev,
          racks: [...prev.racks, nuevo],
          activeRackId:
            prev.activeRackId ?? (nuevo.estado === "DISPONIBLE" ? nuevo.id : null),
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void postCreateRackApi({
          codigo_rack: cleanCode,
          nombre: cleanName,
          capacidad_maxima: Math.floor(input.capacidad_maxima),
          estado: input.estado,
        }).catch(() => {
          // Respaldado localmente en IndexedDB
        });
      }

      triggerFieldFeedback("seal", state.soundEnabled);
      showToast("success", `Rack ${nuevo.codigo_rack} creado (${nuevo.capacidad_maxima} bot.).`);
      return nuevo;
    },
    [blockIfNotAdmin, operarioActual, state.isOffline, state.racks, state.soundEnabled, showToast]
  );

  const updateRack = useCallback(
    (
      rackId: string,
      input: { codigo_rack: string; nombre: string; capacidad_maxima: number }
    ): boolean => {
      if (blockIfNotAdmin()) return false;
      const rack = state.racks.find((r) => r.id === rackId);
      if (!rack) return false;
      if (rack.estado === "SUMERGIDO") {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("error", `${rack.codigo_rack} está SUMERGIDO y no puede editarse.`);
        return false;
      }

      const cleanCode = input.codigo_rack.trim().toUpperCase();
      const cleanName = input.nombre.trim();
      const newCap = Math.floor(input.capacidad_maxima);
      if (!cleanCode || !cleanName || newCap <= 0) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("warning", "Completá código, nombre y capacidad válida.");
        return false;
      }
      if (
        state.racks.some(
          (r) => r.id !== rackId && r.codigo_rack.toUpperCase() === cleanCode
        )
      ) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("warning", `Ya existe otro rack con código "${cleanCode}".`);
        return false;
      }

      const metrics = computeRackMetrics(rack, state);
      if (newCap < metrics.ocupado) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast(
          "error",
          `No podés bajar la capacidad a ${newCap} bot. porque ${rack.codigo_rack} tiene ${metrics.ocupado} bot. cargadas.`
        );
        return false;
      }

      const expectedRackVer = rack.version ?? 1;
      const nowStr = formatDateTime(new Date());
      setState((prev) => {
        const updatedRacks = prev.racks.map((r) =>
          r.id === rackId
            ? {
                ...r,
                codigo_rack: cleanCode,
                nombre: cleanName,
                capacidad_maxima: newCap,
                version: (r.version ?? 1) + 1,
              }
            : r
        );
        const draft: PersistedImmersionState = { ...prev, racks: updatedRacks };
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "ABM_RACK",
          rackId,
          `Modificación Rack ${cleanCode} (${cleanName} · ${newCap} bot.)`,
          nowStr,
          operarioActual,
          { rack_id: rackId, expected_rack_version: expectedRackVer }
        );
        return {
          ...draft,
          racks: recalculateRackStatuses(draft),
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void patchUpdateRackApi(rackId, {
          codigo_rack: cleanCode,
          nombre: cleanName,
          capacidad_maxima: newCap,
          expected_version: expectedRackVer,
        }).catch((err) => {
          if (err instanceof ApiOptimisticConflictError) {
            showToast("warning", err.message);
          }
        });
      }

      triggerFieldFeedback("assign", state.soundEnabled);
      showToast("success", `Rack ${cleanCode} actualizado (${newCap} bot.).`);
      return true;
    },
    [blockIfNotAdmin, operarioActual, state, showToast]
  );

  const setRackActiveStatus = useCallback(
    (rackId: string, activo: boolean): boolean => {
      if (blockIfNotAdmin()) return false;
      const rack = state.racks.find((r) => r.id === rackId);
      if (!rack) return false;
      if (rack.estado === "SUMERGIDO") {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast("error", `${rack.codigo_rack} está SUMERGIDO y no puede darse de baja.`);
        return false;
      }
      const metrics = computeRackMetrics(rack, state);
      if (!activo && metrics.ocupado > 0) {
        triggerFieldFeedback("error", state.soundEnabled);
        showToast(
          "warning",
          `Retirá las ${metrics.ocupado} botellas cargadas en ${rack.codigo_rack} antes de darlo de baja.`
        );
        return false;
      }

      const expectedRackVer = rack.version ?? 1;
      const nowStr = formatDateTime(new Date());
      setState((prev) => {
        const nextRacks = prev.racks.map((r) =>
          r.id === rackId
            ? {
                ...r,
                activo,
                desactivado_en: activo ? null : nowStr,
                version: (r.version ?? 1) + 1,
              }
            : r
        );
        const nextActiveRackId =
          !activo && prev.activeRackId === rackId
            ? nextRacks.find(
                (r) =>
                  r.activo !== false &&
                  (r.estado === "DISPONIBLE" || r.estado === "LLENO")
              )?.id ?? null
            : activo && !prev.activeRackId && rack.estado !== "EN_MANTENIMIENTO"
              ? rackId
              : prev.activeRackId;
        const { syncQueue, lastSyncAt } = appendSyncOp(
          prev,
          "ABM_RACK",
          rackId,
          activo
            ? `Rack ${rack.codigo_rack} reactivado`
            : `Baja lógica de Rack ${rack.codigo_rack} (historial preservado)`,
          nowStr,
          operarioActual,
          { rack_id: rackId }
        );
        return {
          ...prev,
          racks: nextRacks,
          activeRackId: nextActiveRackId,
          syncQueue,
          lastSyncAt,
        };
      });

      if (!state.isOffline && isRemoteApiConfigured()) {
        void patchUpdateRackApi(rackId, { activo, expected_version: expectedRackVer }).catch(
          (err) => {
            if (err instanceof ApiOptimisticConflictError) {
              showToast("warning", err.message);
            }
          }
        );
      }

      triggerFieldFeedback(activo ? "assign" : "unassign", state.soundEnabled);
      showToast(
        activo ? "success" : "info",
        activo
          ? `Rack ${rack.codigo_rack} reactivado y disponible en el Checklist 2.`
          : `Rack ${rack.codigo_rack} dado de baja lógica (se oculta en el Checklist 2 y conserva su historial).`
      );
      return true;
    },
    [blockIfNotAdmin, operarioActual, state, showToast]
  );

  // ===========================================================================
  // OFFLINE-FIRST, SINCRONIZACIÓN BATCH Y QR
  // ===========================================================================
  const toggleOfflineMode = useCallback(() => {
    setState((prev) => {
      const nextOffline = !prev.isOffline;
      const pending = prev.syncQueue.filter((q) => q.estado_sync === "PENDIENTE").length;
      if (nextOffline) {
        showToast("warning", "Modo Offline activado. Los cambios se guardan en IndexedDB local.");
      } else if (pending > 0) {
        showToast("info", `Conexión recuperada. ${pending} operaciones listas para sincronizar.`);
      } else {
        showToast("success", "Conexión Online restaurada. Todo sincronizado.");
      }
      return { ...prev, isOffline: nextOffline };
    });
  }, [showToast]);

  const syncPendingOperations = useCallback(async () => {
    if (state.isOffline) {
      showToast("warning", "Sin conexión. Pasá a modo Online para sincronizar la cola.");
      return;
    }
    const pendingOps = state.syncQueue.filter((q) => q.estado_sync === "PENDIENTE");
    if (pendingOps.length === 0 || isSyncing) return;

    setIsSyncing(true);
    try {
      let conflicts = 0;
      if (isRemoteApiConfigured()) {
        const resp = await syncPendingOperationsWithApi(pendingOps, operarioActual);
        conflicts =
          resp?.results.filter((r) => r.resultado === "CONFLICT_RESOLVED").length ?? 0;
      } else {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      const nowStr = formatDateTime(new Date());
      setState((prev) => ({
        ...prev,
        syncQueue: prev.syncQueue.map((op) => ({ ...op, estado_sync: "SINCRONIZADO" })),
        lastSyncAt: nowStr,
      }));
      triggerFieldFeedback(conflicts > 0 ? "error" : "seal", state.soundEnabled);
      showToast(
        conflicts > 0 ? "warning" : "success",
        conflicts > 0
          ? `Sincronizado con ${conflicts} conflicto(s) optimista(s) resuelto(s) en servidor (${nowStr}).`
          : `${pendingOps.length} cambios sincronizados ${
              isRemoteApiConfigured() ? "con API PostgreSQL" : "en modo local"
            } (${nowStr}).`
      );
    } catch (err) {
      triggerFieldFeedback("error", state.soundEnabled);
      if (err instanceof ApiUnauthorizedError && onAuthExpired) {
        onAuthExpired(
          "Tu sesión expiró al sincronizar. Volvé a iniciar sesión; tus operaciones offline siguen intactas en IndexedDB."
        );
        return;
      }
      showToast(
        "error",
        err instanceof Error ? err.message : "No se pudo sincronizar con la API remota."
      );
    } finally {
      setIsSyncing(false);
    }
  }, [
    onAuthExpired,
    operarioActual,
    state.isOffline,
    state.syncQueue,
    state.soundEnabled,
    isSyncing,
    showToast,
  ]);

  const toggleSound = useCallback(() => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, []);

  const handleQrCodeScan = useCallback(
    (rawCode: string): boolean => {
      const trimmed = rawCode.trim().toUpperCase();
      if (!trimmed) return false;

      const matchedRack = state.racks.find(
        (r) => r.activo !== false && r.codigo_rack.toUpperCase() === trimmed
      );
      if (matchedRack) {
        selectActiveRack(matchedRack.id);
        if (matchedRack.estado !== "SUMERGIDO" && matchedRack.estado !== "EN_MANTENIMIENTO") {
          triggerFieldFeedback("assign", state.soundEnabled);
          showToast("success", `QR Rack detectado: ${matchedRack.codigo_rack} seleccionado como activo.`);
        }
        return true;
      }

      const matchedUnit = state.unidades.find((u) => u.codigo_qr.toUpperCase() === trimmed);
      if (matchedUnit) {
        toggleUnitAssignment(matchedUnit.id);
        return true;
      }

      triggerFieldFeedback("error", state.soundEnabled);
      showToast("error", `Código QR "${trimmed}" no encontrado en el inventario actual.`);
      return false;
    },
    [state.racks, state.unidades, state.soundEnabled, selectActiveRack, toggleUnitAssignment, showToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createSeedState();
    setState(fresh);
    showToast("info", "Datos de demostración restaurados.");
  }, [showToast]);

  return {
    state,
    hydrated,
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
  };
}
