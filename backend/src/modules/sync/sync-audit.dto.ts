import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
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

export class SyncPayloadDto {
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

  @ApiPropertyOptional({
    example: 1,
    description:
      "Versión esperada del rack al encolar la operación offline (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_rack_version?: number;
}

export class SyncOperationDto {
  @ApiProperty({ example: "SYNC-OFFLINE-001" })
  @IsString()
  @IsNotEmpty()
  client_op_id!: string;

  @ApiProperty({
    enum: ["ASIGNAR_UNIDAD", "DESASIGNAR_UNIDAD", "SELLAR_INMERSION"],
  })
  @IsEnum(["ASIGNAR_UNIDAD", "DESASIGNAR_UNIDAD", "SELLAR_INMERSION"])
  tipo!: "ASIGNAR_UNIDAD" | "DESASIGNAR_UNIDAD" | "SELLAR_INMERSION";

  @ApiProperty({ example: "2026-12-02T10:15:00.000Z" })
  @IsISO8601()
  client_timestamp!: string;

  @ApiPropertyOptional({
    example: "OP-MUE-04 (M. Salgado)",
    description: "Se sobrescribe en servidor con el usuario autenticado",
  })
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
