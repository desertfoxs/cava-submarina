import { Type } from "class-transformer";
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from "@nestjs/swagger";
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from "class-validator";
import {
  CavaRepository,
  REPOSITORY_TOKEN,
} from "../../database/repository.interface";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Roles } from "../auth/auth.decorators";

class ExtractionUnitOutcomeDto {
  @ApiProperty({ example: "UNI-21" })
  @IsString()
  @IsNotEmpty()
  unidad_id!: string;

  @ApiProperty({ enum: ["EXTRAIDO", "LISTO_INMERSION", "MERMA"] })
  @IsEnum(["EXTRAIDO", "LISTO_INMERSION", "MERMA"])
  estado_final!: "EXTRAIDO" | "LISTO_INMERSION" | "MERMA";

  @ApiPropertyOptional({ example: "Filtración detectada en corcho" })
  @IsOptional()
  @IsString()
  observacion?: string;
}

export class ExtractRackDto {
  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiPropertyOptional({ enum: ["DEFINITIVA", "REVISION"], default: "DEFINITIVA" })
  @IsOptional()
  @IsEnum(["DEFINITIVA", "REVISION"])
  tipo_extraccion?: "DEFINITIVA" | "REVISION";

  @ApiPropertyOptional({ enum: ["DISPONIBLE", "EN_MANTENIMIENTO"], default: "DISPONIBLE" })
  @IsOptional()
  @IsEnum(["DISPONIBLE", "EN_MANTENIMIENTO"])
  estado_destino_rack?: "DISPONIBLE" | "EN_MANTENIMIENTO";

  @ApiProperty({ type: [ExtractionUnitOutcomeDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExtractionUnitOutcomeDto)
  resultados_unidades!: ExtractionUnitOutcomeDto[];
}

@ApiTags("4.3 Monitor de Cava Submarina y Extracción")
@ApiBearerAuth()
@Controller("api/v1/cava")
export class CavaController {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  @Get("monitor")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary: "Tablero de racks SUMERGIDO con días bajo agua y alertas de extracción",
  })
  getMonitor() {
    return this.repo.getCavaMonitor();
  }

  @Post("racks/:rackId/extraer")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Registrar extracción de un rack sumergido (definitiva comercial, revisión para re-inmersión o merma)",
  })
  extractRack(
    @Param("rackId") rackId: string,
    @Body() dto: ExtractRackDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.repo.extractRack({
      rack_id: rackId,
      operario_id: user.etiqueta_auditoria,
      tipo_extraccion: dto.tipo_extraccion,
      estado_destino_rack: dto.estado_destino_rack,
      resultados_unidades: dto.resultados_unidades,
    });
  }
}
