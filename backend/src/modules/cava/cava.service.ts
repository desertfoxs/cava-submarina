import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  CavaRepository,
  REPOSITORY_TOKEN,
} from "../../database/repository.interface";
import type { CavaMonitorItem, RackConCapacidad } from "../../domain/entities";
import { nextEntityId } from "../../domain/id.util";
import { OptimisticLockConflictException } from "../../domain/optimistic-lock.exception";
import { RackSubmarinoModel } from "../../domain/rack-submarino.model";
import { addMonthsIso } from "../../domain/state-machine";
import { InmersionService } from "../inmersion/inmersion.service";

export interface ExtractRackInput {
  rack_id: string;
  operario_id: string;
  tipo_extraccion?: "DEFINITIVA" | "REVISION";
  estado_destino_rack?: "DISPONIBLE" | "EN_MANTENIMIENTO";
  expected_version?: number;
  resultados_unidades: Array<{
    unidad_id: string;
    estado_final: "EXTRAIDO" | "LISTO_INMERSION" | "MERMA";
    observacion?: string;
  }>;
}

export interface ExtractRackResult {
  rack: RackConCapacidad;
  extraidas: number;
  en_revision: number;
  mermas: number;
  revinculadas: number;
  fecha_extraccion_real: string;
}

@Injectable()
export class CavaService {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository,
    private readonly inmersionService: InmersionService
  ) {}

  async getCavaMonitor(): Promise<CavaMonitorItem[]> {
    const racks = await this.inmersionService.listRacksConCapacidad(false);
    const now = Date.now();

    return racks
      .filter((r) => r.estado === "SUMERGIDO")
      .map((r) => {
        const firstReg = r.unidades[0]?.registro;
        const fechaInm = firstReg?.fecha_inmersion ?? new Date().toISOString();
        const fechaEst =
          firstReg?.fecha_extraccion_estimada ?? addMonthsIso(fechaInm, 6);
        const diasBajoAgua = Math.max(
          0,
          Math.floor((now - new Date(fechaInm).getTime()) / 86400000)
        );
        const diasRestantes = Math.ceil(
          (new Date(fechaEst).getTime() - now) / 86400000
        );

        const alerta_extraccion: CavaMonitorItem["alerta_extraccion"] =
          diasRestantes <= 0
            ? "LISTA_PARA_EXTRACCION"
            : diasRestantes <= 15
              ? "PROXIMA_EXTRACCION"
              : "EN_CURSO";

        return {
          rack: RackSubmarinoModel.from(r).toPlain(),
          ocupado: r.ocupado,
          cantidad_unidades: r.unidades.length,
          fecha_inmersion: fechaInm,
          fecha_extraccion_estimada: fechaEst,
          dias_bajo_agua: diasBajoAgua,
          dias_restantes: diasRestantes,
          alerta_extraccion,
        };
      });
  }

  async extractRack(input: ExtractRackInput): Promise<ExtractRackResult> {
    return this.repo.runInTransaction(input.operario_id, async (tx) => {
      const rawRack = await tx.findRackById(input.rack_id);
      if (!rawRack) {
        throw new NotFoundException(
          `RackSubmarino ${input.rack_id} no encontrado.`
        );
      }

      const rack = RackSubmarinoModel.from(rawRack);
      const versionToMatch = rack.assertVersion(input.expected_version);
      rack.assertPermiteExtraccion();

      const activeRegs = await tx.listActiveRegistrosByRackId(input.rack_id);
      const tipoExtraccion = input.tipo_extraccion ?? "DEFINITIVA";
      const destinoRack = input.estado_destino_rack ?? "DISPONIBLE";
      const defaultEstadoUnidad =
        tipoExtraccion === "REVISION" ? "LISTO_INMERSION" : "EXTRAIDO";
      const outcomeMap = new Map(
        input.resultados_unidades.map((r) => [r.unidad_id, r])
      );

      const updatedRack = await tx.updateRackCAS(input.rack_id, versionToMatch, {
        estado: destinoRack,
      });
      if (!updatedRack) {
        const latest = await tx.findRackById(input.rack_id);
        throw new OptimisticLockConflictException(
          "RackSubmarino",
          input.rack_id,
          versionToMatch,
          latest?.version ?? rack.version
        );
      }

      const fechaExtraccionReal = new Date().toISOString();
      await tx.closeActiveRegistrosExtraction(
        input.rack_id,
        fechaExtraccionReal
      );

      const extraidoIds: string[] = [];
      const revisionIds: string[] = [];
      const mermaIds: string[] = [];

      for (const reg of activeRegs) {
        const outcome = outcomeMap.get(reg.unidad_id);
        const estadoFinal = outcome?.estado_final ?? defaultEstadoUnidad;

        if (estadoFinal === "EXTRAIDO") {
          extraidoIds.push(reg.unidad_id);
        } else if (estadoFinal === "LISTO_INMERSION") {
          revisionIds.push(reg.unidad_id);
        } else {
          mermaIds.push(reg.unidad_id);
        }

        await tx.appendAudit({
          entidad: "unidad_stock",
          entidad_id: reg.unidad_id,
          estado_anterior: "SUMERGIDO",
          estado_nuevo: estadoFinal,
          operario_id: input.operario_id,
          detalle:
            outcome?.observacion?.trim() ||
            (estadoFinal === "LISTO_INMERSION"
              ? `Extracción para revisión de ${updatedRack.codigo_rack}`
              : `Extracción ${tipoExtraccion.toLowerCase()} de ${updatedRack.codigo_rack} -> ${estadoFinal}`),
        });
      }

      if (extraidoIds.length > 0) {
        await tx.bulkUpdateUnidadesEstado(extraidoIds, "EXTRAIDO");
      }
      if (revisionIds.length > 0) {
        await tx.bulkUpdateUnidadesEstado(revisionIds, "LISTO_INMERSION");
      }
      if (mermaIds.length > 0) {
        await tx.bulkUpdateUnidadesEstado(mermaIds, "MERMA");
      }

      // Regla de dominio: si el rack vuelve DISPONIBLE, las unidades marcadas para revisión
      // permanecen revinculadas al mismo rack en el Checklist de Inmersión. Si pasa a EN_MANTENIMIENTO, se desvinculan.
      let revinculadas = 0;
      if (destinoRack === "DISPONIBLE" && revisionIds.length > 0) {
        for (const uid of revisionIds) {
          const newReg = await tx.insertRegistroInmersion({
            id: nextEntityId("REG"),
            unidad_id: uid,
            rack_id: input.rack_id,
            fecha_inmersion: fechaExtraccionReal,
            fecha_extraccion_estimada: addMonthsIso(fechaExtraccionReal, 6),
            fecha_extraccion_real: null,
            operario_id: input.operario_id,
            anulado_en: null,
          });
          await tx.appendAudit({
            entidad: "registro_inmersion",
            entidad_id: newReg.id,
            estado_anterior: null,
            estado_nuevo: "REVINCULADO_EN_MUELLE",
            operario_id: input.operario_id,
            detalle: `Unidad ${uid} revinculada a ${updatedRack.codigo_rack} tras extracción para revisión`,
          });
          revinculadas += 1;
        }
      }

      const loadedAfter =
        (await tx.listActiveLoadedItemsByRackIds([input.rack_id])).get(
          input.rack_id
        ) ?? [];
      const ocupadoAfter = loadedAfter.reduce(
        (acc, it) => acc + it.unidad.cantidad_botellas,
        0
      );

      let finalRack = updatedRack;
      const nextEstado =
        RackSubmarinoModel.from(updatedRack).calcularEstadoMuelle(ocupadoAfter);
      if (nextEstado !== updatedRack.estado) {
        await tx.syncRackStatusSilent(input.rack_id, nextEstado);
        finalRack = { ...updatedRack, estado: nextEstado };
      }

      await tx.appendAudit({
        entidad: "rack_submarino",
        entidad_id: finalRack.id,
        estado_anterior: "SUMERGIDO",
        estado_nuevo: finalRack.estado,
        operario_id: input.operario_id,
        detalle: `Extracción ${tipoExtraccion} de ${finalRack.codigo_rack}: ${extraidoIds.length} extraídas, ${revisionIds.length} en revisión (${revinculadas} revinculadas), ${mermaIds.length} mermas`,
      });

      return {
        rack: this.inmersionService.buildRackConCapacidad(finalRack, loadedAfter),
        extraidas: extraidoIds.length,
        en_revision: revisionIds.length,
        mermas: mermaIds.length,
        revinculadas,
        fecha_extraccion_real: fechaExtraccionReal,
      };
    });
  }
}
