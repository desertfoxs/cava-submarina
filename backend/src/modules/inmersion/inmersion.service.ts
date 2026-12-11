import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  CavaRepository,
  type CavaTxStore,
  type RackLoadedUnitRow,
  REPOSITORY_TOKEN,
} from "../../database/repository.interface";
import type {
  RackConCapacidad,
  RackSubmarino,
  RegistroInmersion,
} from "../../domain/entities";
import { nextEntityId } from "../../domain/id.util";
import { OptimisticLockConflictException } from "../../domain/optimistic-lock.exception";
import { RackSubmarinoModel } from "../../domain/rack-submarino.model";
import { addMonthsIso } from "../../domain/state-machine";
import { UnidadStockModel } from "../../domain/unidad-stock.model";

export interface CreateRackInput {
  codigo_rack: string;
  nombre: string;
  capacidad_maxima: number;
  estado?: "DISPONIBLE" | "EN_MANTENIMIENTO";
}

export interface UpdateRackInput {
  codigo_rack?: string;
  nombre?: string;
  capacidad_maxima?: number;
  activo?: boolean;
  expected_version?: number;
}

export interface AssignUnidadInput {
  rack_id: string;
  unidad_id: string;
  operario_id: string;
  fecha_inmersion?: string;
  meses_crianza?: number;
  expected_rack_version?: number;
}

export interface SealRackInput {
  rack_id: string;
  operario_id: string;
  meses_crianza: number;
  fecha_inmersion?: string;
  expected_version?: number;
}

@Injectable()
export class InmersionService {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  buildRackConCapacidad(
    rack: RackSubmarino,
    loadedItems: RackLoadedUnitRow[]
  ): RackConCapacidad {
    return RackSubmarinoModel.from(rack).toProjection(loadedItems);
  }

  async hydrateRackInStore(
    store: CavaTxStore,
    rack: RackSubmarino
  ): Promise<RackConCapacidad> {
    const byRack = await store.listActiveLoadedItemsByRackIds([rack.id]);
    return this.buildRackConCapacidad(rack, byRack.get(rack.id) ?? []);
  }

  /**
   * Lista todos los racks con su ocupación y unidades en 2 queries totales (sin N+1).
   */
  async listRacksConCapacidad(
    includeInactive = false
  ): Promise<RackConCapacidad[]> {
    const racks = await this.repo.listRacks(includeInactive);
    if (racks.length === 0) return [];
    const byRack = await this.repo.listActiveLoadedItemsByRackIds(
      racks.map((r) => r.id)
    );
    return racks.map((r) =>
      this.buildRackConCapacidad(r, byRack.get(r.id) ?? [])
    );
  }

  async getRackConCapacidad(rackId: string): Promise<RackConCapacidad> {
    const rack = await this.repo.findRackById(rackId);
    if (!rack) {
      throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
    }
    return this.hydrateRackInStore(this.repo, rack);
  }

  async createRack(
    input: CreateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad> {
    const nuevoRack = RackSubmarinoModel.crearNuevo(input);

    return this.repo.runInTransaction(actorOperarioId, async (tx) => {
      const duplicate = await tx.findRackByCodigo(nuevoRack.codigoRack);
      if (duplicate) {
        throw new ConflictException(
          `Ya existe un rack con código "${nuevoRack.codigoRack}".`
        );
      }

      const created = await tx.insertRack(nuevoRack.toPlain());
      await tx.appendAudit({
        entidad: "rack_submarino",
        entidad_id: created.id,
        estado_anterior: null,
        estado_nuevo: created.estado,
        operario_id: actorOperarioId,
        detalle: `Alta de rack ${created.codigo_rack} (${created.nombre}, cap. ${created.capacidad_maxima} bot.)`,
      });

      return this.buildRackConCapacidad(created, []);
    });
  }

  async updateRack(
    rackId: string,
    input: UpdateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad> {
    return this.repo.runInTransaction(actorOperarioId, async (tx) => {
      const rawRack = await tx.findRackById(rackId);
      if (!rawRack) {
        throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
      }

      const rack = RackSubmarinoModel.from(rawRack);
      const versionToMatch = rack.assertVersion(input.expected_version);

      const loaded =
        (await tx.listActiveLoadedItemsByRackIds([rackId])).get(rackId) ?? [];
      const ocupado = loaded.reduce(
        (acc, it) => acc + it.unidad.cantidad_botellas,
        0
      );

      const resolvedPatch = rack.validarActualizacionAbm(input, ocupado);

      if (resolvedPatch.codigo_rack !== undefined) {
        const dup = await tx.findRackByCodigo(resolvedPatch.codigo_rack);
        if (dup && dup.id !== rackId) {
          throw new ConflictException(
            `Ya existe otro rack con código "${resolvedPatch.codigo_rack}".`
          );
        }
      }

      const updated = await tx.updateRackCAS(
        rackId,
        versionToMatch,
        resolvedPatch
      );
      if (!updated) {
        const latest = await tx.findRackById(rackId);
        throw new OptimisticLockConflictException(
          "RackSubmarino",
          rackId,
          versionToMatch,
          latest?.version ?? rack.version
        );
      }

      await tx.appendAudit({
        entidad: "rack_submarino",
        entidad_id: updated.id,
        estado_anterior: !rack.activo ? "INACTIVO" : rack.estado,
        estado_nuevo: updated.activo === false ? "INACTIVO" : updated.estado,
        operario_id: actorOperarioId,
        detalle:
          input.activo === false
            ? `Baja lógica de rack ${updated.codigo_rack}`
            : input.activo === true && !rack.activo
              ? `Reactivación de rack ${updated.codigo_rack}`
              : `Actualización ABM de rack ${updated.codigo_rack} (cap. ${updated.capacidad_maxima} bot.)`,
      });

      return this.buildRackConCapacidad(updated, loaded);
    });
  }

  async assignUnidadToRack(
    input: AssignUnidadInput
  ): Promise<{ registro: RegistroInmersion; rack: RackConCapacidad }> {
    return this.repo.runInTransaction(input.operario_id, async (tx) => {
      const rawRack = await tx.findRackById(input.rack_id);
      if (!rawRack) {
        throw new NotFoundException(
          `RackSubmarino ${input.rack_id} no encontrado.`
        );
      }

      const rack = RackSubmarinoModel.from(rawRack);
      const versionToMatch = rack.assertVersion(input.expected_rack_version);

      const rawUnidad = await tx.findUnidadById(input.unidad_id);
      if (!rawUnidad) {
        throw new NotFoundException(
          `UnidadStock ${input.unidad_id} no encontrada.`
        );
      }
      const unidad = UnidadStockModel.from(rawUnidad);

      const loadedBefore =
        (await tx.listActiveLoadedItemsByRackIds([input.rack_id])).get(
          input.rack_id
        ) ?? [];
      const ocupadoActual = loadedBefore.reduce(
        (acc, it) => acc + it.unidad.cantidad_botellas,
        0
      );

      const nuevoEstadoRack = rack.validarAsignacion(unidad, ocupadoActual);

      const activeForUnit = await tx.findActiveRegistroByUnidadId(
        input.unidad_id
      );
      if (activeForUnit) {
        throw new ConflictException(
          `La unidad ${unidad.codigoQr} ya está asignada activamente al rack ${activeForUnit.rack_id}.`
        );
      }

      const updatedRack = await tx.updateRackCAS(input.rack_id, versionToMatch, {
        estado: nuevoEstadoRack,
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

      const fechaInmersion = input.fecha_inmersion ?? new Date().toISOString();
      const registro = await tx.insertRegistroInmersion({
        id: nextEntityId("REG"),
        unidad_id: input.unidad_id,
        rack_id: input.rack_id,
        fecha_inmersion: fechaInmersion,
        fecha_extraccion_estimada: addMonthsIso(
          fechaInmersion,
          input.meses_crianza ?? 6
        ),
        fecha_extraccion_real: null,
        operario_id: input.operario_id,
        anulado_en: null,
      });

      await tx.appendAudit({
        entidad: "registro_inmersion",
        entidad_id: registro.id,
        estado_anterior: null,
        estado_nuevo: "ASIGNADO_A_RACK",
        operario_id: input.operario_id,
        detalle: `Unidad ${unidad.codigoQr} (${unidad.cantidadBotellas} bot.) asignada a ${updatedRack.codigo_rack}`,
      });

      if (rack.estado !== updatedRack.estado) {
        await tx.appendAudit({
          entidad: "rack_submarino",
          entidad_id: updatedRack.id,
          estado_anterior: rack.estado,
          estado_nuevo: updatedRack.estado,
          operario_id: input.operario_id,
          detalle: `Estado actualizado por carga en ${updatedRack.codigo_rack}`,
        });
      }

      const hydrated = await this.hydrateRackInStore(tx, updatedRack);
      return { registro, rack: hydrated };
    });
  }

  async unassignUnidadFromRack(
    rackId: string,
    unidadId: string,
    operarioId: string,
    expectedRackVersion?: number
  ): Promise<{ rack: RackConCapacidad }> {
    return this.repo.runInTransaction(operarioId, async (tx) => {
      const rawRack = await tx.findRackById(rackId);
      if (!rawRack) {
        throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
      }

      const rack = RackSubmarinoModel.from(rawRack);
      const versionToMatch = rack.assertVersion(expectedRackVersion);
      rack.assertPermiteDesasignacion();

      const updatedRack = await tx.updateRackCAS(rackId, versionToMatch, {});
      if (!updatedRack) {
        const latest = await tx.findRackById(rackId);
        throw new OptimisticLockConflictException(
          "RackSubmarino",
          rackId,
          versionToMatch,
          latest?.version ?? rack.version
        );
      }

      const annulled = await tx.annulActiveRegistro(rackId, unidadId);
      if (!annulled) {
        throw new NotFoundException(
          `No existe asignación activa de ${unidadId} en ${rack.codigoRack}.`
        );
      }

      const loadedAfter =
        (await tx.listActiveLoadedItemsByRackIds([rackId])).get(rackId) ?? [];
      const ocupadoAfter = loadedAfter.reduce(
        (acc, it) => acc + it.unidad.cantidad_botellas,
        0
      );

      let finalRack = updatedRack;
      const nextEstado =
        RackSubmarinoModel.from(updatedRack).calcularEstadoMuelle(ocupadoAfter);
      if (nextEstado !== updatedRack.estado) {
        await tx.syncRackStatusSilent(rackId, nextEstado);
        finalRack = { ...updatedRack, estado: nextEstado };
      }

      await tx.appendAudit({
        entidad: "registro_inmersion",
        entidad_id: annulled.id,
        estado_anterior: "ASIGNADO_A_RACK",
        estado_nuevo: "ANULADO_EN_MUELLE",
        operario_id: operarioId,
        detalle: `Unidad ${unidadId} retirada de ${finalRack.codigo_rack} antes del fondeo`,
      });

      return { rack: this.buildRackConCapacidad(finalRack, loadedAfter) };
    });
  }

  async sealRack(input: SealRackInput): Promise<{
    rack: RackConCapacidad;
    unidades_selladas: number;
    fecha_fondeo: string;
  }> {
    return this.repo.runInTransaction(input.operario_id, async (tx) => {
      const rawRack = await tx.findRackById(input.rack_id);
      if (!rawRack) {
        throw new NotFoundException(
          `RackSubmarino ${input.rack_id} no encontrado.`
        );
      }

      const rack = RackSubmarinoModel.from(rawRack);
      const versionToMatch = rack.assertVersion(input.expected_version);
      const activeRegs = await tx.listActiveRegistrosByRackId(input.rack_id);
      rack.assertPermiteSellado(activeRegs.length);

      const sealedRack = await tx.updateRackCAS(input.rack_id, versionToMatch, {
        estado: "SUMERGIDO",
      });
      if (!sealedRack) {
        const latest = await tx.findRackById(input.rack_id);
        throw new OptimisticLockConflictException(
          "RackSubmarino",
          input.rack_id,
          versionToMatch,
          latest?.version ?? rack.version
        );
      }

      const fechaFondeo = input.fecha_inmersion ?? new Date().toISOString();
      const fechaExtraccionEstimada = addMonthsIso(
        fechaFondeo,
        input.meses_crianza
      );

      await tx.updateActiveRegistrosForSeal(
        input.rack_id,
        fechaFondeo,
        fechaExtraccionEstimada,
        input.operario_id
      );

      const unitIds = activeRegs.map((r) => r.unidad_id);
      await tx.bulkUpdateUnidadesEstado(unitIds, "SUMERGIDO");

      await tx.appendAudit({
        entidad: "rack_submarino",
        entidad_id: sealedRack.id,
        estado_anterior: rack.estado,
        estado_nuevo: "SUMERGIDO",
        operario_id: input.operario_id,
        detalle: `Sellado de inmersión de ${sealedRack.codigo_rack} (${unitIds.length} unidades, crianza estimada ${input.meses_crianza} meses)`,
      });

      for (const uid of unitIds) {
        await tx.appendAudit({
          entidad: "unidad_stock",
          entidad_id: uid,
          estado_anterior: "LISTO_INMERSION",
          estado_nuevo: "SUMERGIDO",
          operario_id: input.operario_id,
          detalle: `Unidad sellada en ${sealedRack.codigo_rack} (${input.meses_crianza} meses)`,
        });
      }

      const hydrated = await this.hydrateRackInStore(tx, sealedRack);
      return {
        rack: hydrated,
        unidades_selladas: unitIds.length,
        fecha_fondeo: fechaFondeo,
      };
    });
  }

  async updateRackEstado(
    rackId: string,
    nuevoEstado: "DISPONIBLE" | "EN_MANTENIMIENTO",
    operarioId: string,
    detalle?: string,
    expectedVersion?: number
  ): Promise<RackConCapacidad> {
    return this.repo.runInTransaction(operarioId, async (tx) => {
      const rawRack = await tx.findRackById(rackId);
      if (!rawRack) {
        throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
      }

      const rack = RackSubmarinoModel.from(rawRack);
      const versionToMatch = rack.assertVersion(expectedVersion);

      const loaded =
        (await tx.listActiveLoadedItemsByRackIds([rackId])).get(rackId) ?? [];
      const ocupado = loaded.reduce(
        (acc, it) => acc + it.unidad.cantidad_botellas,
        0
      );

      const resolvedEstado = rack.resolverCambioEstadoMuelle(
        nuevoEstado,
        loaded.length,
        ocupado
      );

      const updated = await tx.updateRackCAS(rackId, versionToMatch, {
        estado: resolvedEstado,
      });
      if (!updated) {
        const latest = await tx.findRackById(rackId);
        throw new OptimisticLockConflictException(
          "RackSubmarino",
          rackId,
          versionToMatch,
          latest?.version ?? rack.version
        );
      }

      await tx.appendAudit({
        entidad: "rack_submarino",
        entidad_id: updated.id,
        estado_anterior: rack.estado,
        estado_nuevo: updated.estado,
        operario_id: operarioId,
        detalle:
          detalle?.trim() ||
          (resolvedEstado === "EN_MANTENIMIENTO"
            ? `Rack ${updated.codigo_rack} enviado a mantenimiento`
            : `Rack ${updated.codigo_rack} habilitado para nueva inmersión`),
      });

      return this.buildRackConCapacidad(updated, loaded);
    });
  }
}
