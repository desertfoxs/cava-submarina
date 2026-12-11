import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import type { EstadoUnidadStock, TipoUnidadStock } from "../../domain/entities";

export class CreateBodegaDto {
  @ApiProperty({ example: "Bodega Norton" })
  @IsString()
  @IsNotEmpty()
  nombre!: string;

  @ApiProperty({ example: "Luján de Cuyo, Mendoza" })
  @IsString()
  @IsNotEmpty()
  region!: string;

  @ApiProperty({ example: "logistica@norton.example" })
  @IsString()
  @IsNotEmpty()
  contacto!: string;
}

export class CreateCatalogoVinoDto {
  @ApiProperty({ example: "BOD-01" })
  @IsString()
  @IsNotEmpty()
  bodega_id!: string;

  @ApiProperty({ example: "Malbec Gran Reserva Submarino" })
  @IsString()
  @IsNotEmpty()
  etiqueta!: string;

  @ApiProperty({ example: "Malbec" })
  @IsString()
  @IsNotEmpty()
  varietal!: string;

  @ApiProperty({ example: 2023 })
  @IsInt()
  @Min(1900)
  @Max(2100)
  añada!: number;

  @ApiProperty({ example: 750 })
  @IsInt()
  @Min(100)
  @Max(15000)
  volumen_ml!: number;
}

export class UnidadBatchItemDto {
  @ApiProperty({ enum: ["BOTELLA", "CAJA"] })
  @IsEnum(["BOTELLA", "CAJA"])
  tipo!: TipoUnidadStock;

  @ApiProperty({ example: 6, description: "1 para BOTELLA; 6 o 12 para CAJA" })
  @IsInt()
  @Min(1)
  @Max(24)
  cantidad_botellas!: number;

  @ApiProperty({ example: 2, description: "Cantidad de unidades físicas a emitir con QR" })
  @IsInt()
  @Min(1)
  @Max(200)
  cantidad_unidades!: number;
}

export class CreateLoteIngresoDto {
  @ApiProperty({ example: "VIN-01" })
  @IsString()
  @IsNotEmpty()
  vino_id!: string;

  @ApiProperty({ example: "REM-00501" })
  @IsString()
  @IsNotEmpty()
  remito!: string;

  @ApiPropertyOptional({ example: "Lacrado marino verificado en depósito" })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  marcar_listo_inmersion?: boolean;

  @ApiProperty({ type: [UnidadBatchItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => UnidadBatchItemDto)
  unidades!: UnidadBatchItemDto[];
}

export class TransitionUnidadEstadoDto {
  @ApiProperty({
    enum: ["EN_DEPOSITO", "LISTO_INMERSION", "SUMERGIDO", "EXTRAIDO", "MERMA"],
  })
  @IsEnum(["EN_DEPOSITO", "LISTO_INMERSION", "SUMERGIDO", "EXTRAIDO", "MERMA"])
  estado!: EstadoUnidadStock;

  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiPropertyOptional({ example: "Control de lacrado aprobado para muelle" })
  @IsOptional()
  @IsString()
  detalle?: string;

  @ApiPropertyOptional({
    example: 1,
    description: "Versión esperada de la unidad para control de concurrencia optimista (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_version?: number;
}
