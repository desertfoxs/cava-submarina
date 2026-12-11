import { Type } from "class-transformer";
import { Body, Controller, Get, Inject, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import {
  CavaRepository,
  REPOSITORY_TOKEN,
} from "../../database/repository.interface";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Roles } from "../auth/auth.decorators";

class SyncPayloadDto {
  @ApiPropertyOptional({ example: "UNI-03" })
  @IsOptional()
  @IsString()
  unidad_id?: string;

  @ApiProperty({ example: "RCK-01" })
  @IsString()
  @IsNotEmpty()
  rack_id!: string;

  @ApiPropertyOptional({ example: 6 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  meses_crianza?: number;
}

class SyncOperationDto {
  @ApiProperty({ example: "SYNC-OFFLINE-001" })
  @IsString()
  @IsNotEmpty()
  client_op_id!: string;

  @ApiProperty({ enum: ["ASIGNAR_UNIDAD", "DESASIGNAR_UNIDAD", "SELLAR_INMERSION"] })
  @IsEnum(["ASIGNAR_UNIDAD", "DESASIGNAR_UNIDAD", "SELLAR_INMERSION"])
  tipo!: "ASIGNAR_UNIDAD" | "DESASIGNAR_UNIDAD" | "SELLAR_INMERSION";

  @ApiProperty({ example: "2026-12-02T10:15:00.000Z" })
  @IsISO8601()
  client_timestamp!: string;

  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiProperty({ type: SyncPayloadDto })
  @ValidateNested()
  @Type(() => SyncPayloadDto)
  payload!: SyncPayloadDto;
}

export class SyncBatchDto {
  @ApiProperty({ type: [SyncOperationDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SyncOperationDto)
  operaciones!: SyncOperationDto[];
}

@ApiTags("5. Sincronización Offline-First y Auditoría")
@ApiBearerAuth()
@Controller("api/v1")
export class SyncAndAuditController {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  @Post("sync/batch")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Sincronización idempotente en lote de operaciones offline ordenadas por timestamp",
  })
  syncBatch(@Body() dto: SyncBatchDto, @CurrentUser() user: AuthenticatedUser) {
    return this.repo.processSyncBatch(
      dto.operaciones.map((op) => ({
        ...op,
        operario_id: user.etiqueta_auditoria,
      }))
    );
  }

  @Get("sync/snapshot")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary: "Descargar snapshot completo para hidratación inicial de la PWA Offline-First",
  })
  getSnapshot() {
    return this.repo.getSnapshot();
  }

  @Get("auditoria")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary: "Consultar historial inmutable de transiciones de estado y RegistroInmersion",
  })
  @ApiQuery({ name: "limit", required: false })
  @ApiQuery({ name: "operario_id", required: false })
  getAuditoria(
    @Query("limit") limit?: string,
    @Query("operario_id") operarioId?: string
  ) {
    const parsed = limit ? Math.min(200, Math.max(1, Number(limit) || 50)) : 50;
    return this.repo.getAuditoria(parsed, operarioId);
  }
}
