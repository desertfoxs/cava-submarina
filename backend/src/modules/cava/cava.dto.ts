import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";

export class ExtractionUnitOutcomeDto {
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
  @ApiPropertyOptional({
    example: "OP-MUE-04 (M. Salgado)",
    description: "Se sobrescribe en servidor con el usuario autenticado",
  })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiPropertyOptional({
    enum: ["DEFINITIVA", "REVISION"],
    default: "DEFINITIVA",
  })
  @IsOptional()
  @IsEnum(["DEFINITIVA", "REVISION"])
  tipo_extraccion?: "DEFINITIVA" | "REVISION";

  @ApiPropertyOptional({
    enum: ["DISPONIBLE", "EN_MANTENIMIENTO"],
    default: "DISPONIBLE",
  })
  @IsOptional()
  @IsEnum(["DISPONIBLE", "EN_MANTENIMIENTO"])
  estado_destino_rack?: "DISPONIBLE" | "EN_MANTENIMIENTO";

  @ApiPropertyOptional({
    example: 2,
    description:
      "Versión esperada del rack para control de concurrencia optimista (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_version?: number;

  @ApiProperty({ type: [ExtractionUnitOutcomeDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExtractionUnitOutcomeDto)
  resultados_unidades!: ExtractionUnitOutcomeDto[];
}
