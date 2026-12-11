import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  CavaRepository,
  REPOSITORY_TOKEN,
  type UnidadFilters,
} from "../../database/repository.interface";
import type {
  Bodega,
  CatalogoVino,
  EstadoUnidadStock,
  LoteIngreso,
  TipoUnidadStock,
  UnidadStock,
} from "../../domain/entities";
import { nextEntityId } from "../../domain/id.util";
import { OptimisticLockConflictException } from "../../domain/optimistic-lock.exception";
import { UnidadStockModel } from "../../domain/unidad-stock.model";

export interface CreateBodegaInput {
  nombre: string;
  region: string;
  contacto: string;
}

export interface CreateCatalogoVinoInput {
  bodega_id: string;
  etiqueta: string;
  varietal: string;
  añada: number;
  volumen_ml: number;
}

export interface CreateLoteInput {
  vino_id: string;
  remito: string;
  observaciones?: string;
  operario_id: string;
  marcar_listo_inmersion?: boolean;
  unidades: Array<{
    tipo: TipoUnidadStock;
    cantidad_botellas: number;
    cantidad_unidades: number;
  }>;
}

@Injectable()
export class RecepcionService {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  async listBodegas(): Promise<Bodega[]> {
    return this.repo.listBodegas();
  }

  async createBodega(input: CreateBodegaInput): Promise<Bodega> {
    const cleanNombre = input.nombre.trim();
    const existing = await this.repo.findBodegaByNombre(cleanNombre);
    if (existing) {
      throw new ConflictException(`La bodega "${cleanNombre}" ya existe.`);
    }

    return this.repo.insertBodega({
      id: nextEntityId("BOD"),
      nombre: cleanNombre,
      region: input.region.trim(),
      contacto: input.contacto.trim(),
    });
  }

  async listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]> {
    return this.repo.listCatalogoVinos(bodegaId);
  }

  async createCatalogoVino(input: CreateCatalogoVinoInput): Promise<CatalogoVino> {
    const bodega = await this.repo.findBodegaById(input.bodega_id);
    if (!bodega) {
      throw new NotFoundException(`Bodega ${input.bodega_id} no encontrada.`);
    }

    return this.repo.insertCatalogoVino({
      id: nextEntityId("VIN"),
      bodega_id: input.bodega_id,
      etiqueta: input.etiqueta.trim(),
      varietal: input.varietal.trim(),
      añada: input.añada,
      volumen_ml: input.volumen_ml,
    });
  }

  async listLotes(): Promise<LoteIngreso[]> {
    return this.repo.listLotes();
  }

  async createLoteConUnidades(
    input: CreateLoteInput
  ): Promise<{ lote: LoteIngreso; unidades: UnidadStock[] }> {
    for (const item of input.unidades) {
      UnidadStockModel.validarFormato(item.tipo, item.cantidad_botellas);
    }

    return this.repo.runInTransaction(input.operario_id, async (tx) => {
      const vino = await tx.findCatalogoVinoById(input.vino_id);
      if (!vino) {
        throw new NotFoundException(`Vino ${input.vino_id} no encontrado.`);
      }

      const bodega = await tx.findBodegaById(vino.bodega_id);
      const lote: LoteIngreso = {
        id: nextEntityId("LOT-2026"),
        vino_id: input.vino_id,
        fecha_ingreso: new Date().toISOString(),
        remito: input.remito.trim(),
        observaciones: (input.observaciones ?? "").trim(),
      };

      const insertedLote = await tx.insertLote(lote);
      const estadoInicial: EstadoUnidadStock =
        input.marcar_listo_inmersion === false
          ? "EN_DEPOSITO"
          : "LISTO_INMERSION";

      const toInsert: UnidadStock[] = [];
      for (const item of input.unidades) {
        for (let i = 0; i < item.cantidad_unidades; i++) {
          const uid = nextEntityId("UNI");
          toInsert.push({
            id: uid,
            lote_id: insertedLote.id,
            codigo_qr: UnidadStockModel.generarCodigoQr(
              bodega?.nombre,
              vino.añada,
              item.tipo,
              item.cantidad_botellas,
              uid
            ),
            tipo: item.tipo,
            cantidad_botellas: item.cantidad_botellas,
            estado: estadoInicial,
            version: 1,
          });
        }
      }

      const unidades = await tx.insertUnidades(toInsert);
      for (const u of unidades) {
        await tx.appendAudit({
          entidad: "unidad_stock",
          entidad_id: u.id,
          estado_anterior: null,
          estado_nuevo: u.estado,
          operario_id: input.operario_id,
          detalle: `Emisión QR ${u.codigo_qr} en remito ${insertedLote.remito}`,
        });
      }

      return { lote: insertedLote, unidades };
    });
  }

  async listUnidades(filters?: UnidadFilters): Promise<UnidadStock[]> {
    return this.repo.listUnidades(filters);
  }

  async transitionUnidadEstado(
    id: string,
    nuevoEstado: EstadoUnidadStock,
    operarioId: string,
    detalle?: string,
    expectedVersion?: number
  ): Promise<UnidadStock> {
    return this.repo.runInTransaction(operarioId, async (tx) => {
      const rawUnidad = await tx.findUnidadById(id);
      if (!rawUnidad) {
        throw new NotFoundException(`UnidadStock ${id} no encontrada.`);
      }

      const unidad = UnidadStockModel.from(rawUnidad);
      const versionToMatch = unidad.assertVersion(expectedVersion);
      unidad.assertPuedeTransicionarA(nuevoEstado);

      const updated = await tx.updateUnidadEstadoCAS(
        id,
        nuevoEstado,
        versionToMatch
      );
      if (!updated) {
        const latest = await tx.findUnidadById(id);
        throw new OptimisticLockConflictException(
          "UnidadStock",
          id,
          versionToMatch,
          latest?.version ?? unidad.version
        );
      }

      await tx.appendAudit({
        entidad: "unidad_stock",
        entidad_id: updated.id,
        estado_anterior: unidad.estado,
        estado_nuevo: updated.estado,
        operario_id: operarioId,
        detalle: detalle ?? `Transición manual de estado a ${updated.estado}`,
      });

      return updated;
    });
  }
}
