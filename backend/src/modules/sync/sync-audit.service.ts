import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
} from "@nestjs/common";
import {
  CavaRepository,
  REPOSITORY_TOKEN,
} from "../../database/repository.interface";
import type {
  AuditoriaTransicion,
  RegistroInmersion,
  SistemaSnapshot,
  SyncOperacionInput,
  SyncOperacionResult,
} from "../../domain/entities";
import { InmersionService } from "../inmersion/inmersion.service";

function extractErrorMessage(err: unknown): string {
  if (err instanceof HttpException) {
    const resp = err.getResponse();
    if (typeof resp === "string") return resp;
    if (
      resp &&
      typeof resp === "object" &&
      "message" in resp &&
      typeof (resp as { message: unknown }).message === "string"
    ) {
      return (resp as { message: string }).message;
    }
  }
  if (err instanceof Error) return err.message;
  return "Error desconocido al procesar operación offline.";
}

@Injectable()
export class SyncAuditService {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository,
    private readonly inmersionService: InmersionService
  ) {}

  async processSyncBatch(ops: SyncOperacionInput[]): Promise<{
    results: SyncOperacionResult[];
    snapshot: SistemaSnapshot;
  }> {
    const ordered = [...ops].sort((a, b) =>
      a.client_timestamp.localeCompare(b.client_timestamp)
    );
    const results: SyncOperacionResult[] = [];

    for (const op of ordered) {
      const existing = await this.repo.findProcessedSyncOp(op.client_op_id);
      if (existing) {
        results.push({
          client_op_id: op.client_op_id,
          resultado: "DUPLICATE_IGNORED",
          detalle: `Operación ya procesada anteriormente (${existing.resultado}): ${existing.detalle}`,
          server_timestamp: existing.server_timestamp,
        });
        continue;
      }

      let result: SyncOperacionResult;
      try {
        if (op.tipo === "ASIGNAR_UNIDAD") {
          if (!op.payload.unidad_id) {
            throw new BadRequestException(
              "ASIGNAR_UNIDAD requiere payload.unidad_id."
            );
          }
          const assigned = await this.inmersionService.assignUnidadToRack({
            rack_id: op.payload.rack_id,
            unidad_id: op.payload.unidad_id,
            operario_id: op.operario_id,
            fecha_inmersion: op.client_timestamp,
            meses_crianza: op.payload.meses_crianza,
            expected_rack_version: op.payload.expected_rack_version,
          });
          result = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Unidad ${op.payload.unidad_id} asignada a ${assigned.rack.codigo_rack} (v${assigned.rack.version}).`,
            server_timestamp: new Date().toISOString(),
          };
        } else if (op.tipo === "DESASIGNAR_UNIDAD") {
          if (!op.payload.unidad_id) {
            throw new BadRequestException(
              "DESASIGNAR_UNIDAD requiere payload.unidad_id."
            );
          }
          const unassigned = await this.inmersionService.unassignUnidadFromRack(
            op.payload.rack_id,
            op.payload.unidad_id,
            op.operario_id,
            op.payload.expected_rack_version
          );
          result = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Unidad ${op.payload.unidad_id} retirada de ${unassigned.rack.codigo_rack} (v${unassigned.rack.version}).`,
            server_timestamp: new Date().toISOString(),
          };
        } else if (op.tipo === "SELLAR_INMERSION") {
          const sealed = await this.inmersionService.sealRack({
            rack_id: op.payload.rack_id,
            operario_id: op.operario_id,
            meses_crianza: op.payload.meses_crianza ?? 6,
            fecha_inmersion: op.client_timestamp,
            expected_version: op.payload.expected_rack_version,
          });
          result = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Rack ${sealed.rack.codigo_rack} sellado con ${sealed.unidades_selladas} unidades.`,
            server_timestamp: new Date().toISOString(),
          };
        } else {
          throw new BadRequestException(
            `Tipo de operación offline no soportado: ${String(op.tipo)}`
          );
        }
      } catch (err: unknown) {
        const isConflict = err instanceof ConflictException;
        result = {
          client_op_id: op.client_op_id,
          resultado: isConflict ? "CONFLICT_RESOLVED" : "REJECTED",
          detalle: extractErrorMessage(err),
          server_timestamp: new Date().toISOString(),
        };
      }

      await this.repo.saveProcessedSyncOp(op, result);
      results.push(result);
    }

    const snapshot = await this.getSnapshot();
    return { results, snapshot };
  }

  async getSnapshot(): Promise<SistemaSnapshot> {
    const [
      bodegas,
      catalogoVinos,
      lotesIngreso,
      unidades,
      racks,
      registrosInmersion,
    ] = await Promise.all([
      this.repo.listBodegas(),
      this.repo.listCatalogoVinos(),
      this.repo.listLotes(),
      this.repo.listUnidades(),
      this.inmersionService.listRacksConCapacidad(false),
      this.repo.listRegistrosNoAnulados(),
    ]);

    return {
      bodegas,
      catalogoVinos,
      lotesIngreso,
      unidades,
      racks,
      registrosInmersion,
      server_timestamp: new Date().toISOString(),
    };
  }

  async getAuditoria(
    limit = 50,
    operarioId?: string
  ): Promise<{
    transiciones: AuditoriaTransicion[];
    registros: RegistroInmersion[];
  }> {
    return this.repo.getAuditoria(limit, operarioId);
  }
}
