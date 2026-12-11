import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import { SyncBatchDto } from "./sync-audit.dto";
import { SyncAuditService } from "./sync-audit.service";

@ApiTags("5. Sincronización Offline-First y Auditoría")
@ApiBearerAuth()
@Controller("api/v1")
export class SyncAndAuditController {
  constructor(private readonly syncAuditService: SyncAuditService) {}

  @Post("sync/batch")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Sincronización idempotente en lote de operaciones offline ordenadas por timestamp",
  })
  syncBatch(
    @Body() dto: SyncBatchDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.syncAuditService.processSyncBatch(
      dto.operaciones.map((op) => ({
        ...op,
        operario_id: user.etiqueta_auditoria,
      }))
    );
  }

  @Get("sync/snapshot")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary:
      "Descargar snapshot completo para hidratación inicial de la PWA Offline-First",
  })
  getSnapshot() {
    return this.syncAuditService.getSnapshot();
  }

  @Get("auditoria")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary:
      "Consultar historial inmutable de transiciones de estado y RegistroInmersion",
  })
  @ApiQuery({ name: "limit", required: false })
  @ApiQuery({ name: "operario_id", required: false })
  getAuditoria(
    @Query("limit") limit?: string,
    @Query("operario_id") operarioId?: string
  ) {
    const parsed = limit ? Math.min(200, Math.max(1, Number(limit) || 50)) : 50;
    return this.syncAuditService.getAuditoria(parsed, operarioId);
  }
}
