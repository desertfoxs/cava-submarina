import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class AssignUnidadDto {
  @ApiProperty({ example: "UNI-03" })
  @IsString()
  @IsNotEmpty()
  unidad_id!: string;

  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiPropertyOptional({ example: "2026-12-02T10:30:00.000Z" })
  @IsOptional()
  @IsISO8601()
  fecha_inmersion?: string;

  @ApiPropertyOptional({ example: 6, default: 6 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  meses_crianza?: number;

  @ApiPropertyOptional({
    example: 1,
    description: "Versión esperada del rack para control de concurrencia optimista (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_version?: number;
}

export class SealRackDto {
  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiProperty({ example: 6, description: "Meses estimados bajo el agua" })
  @IsInt()
  @Min(1)
  @Max(60)
  meses_crianza!: number;

  @ApiPropertyOptional({ example: "2026-12-02T11:00:00.000Z" })
  @IsOptional()
  @IsISO8601()
  fecha_inmersion?: string;

  @ApiPropertyOptional({
    example: 2,
    description: "Versión esperada del rack para control de concurrencia optimista (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_version?: number;
}

export class UpdateRackEstadoDto {
  @ApiProperty({ enum: ["DISPONIBLE", "EN_MANTENIMIENTO"] })
  @IsEnum(["DISPONIBLE", "EN_MANTENIMIENTO"])
  estado!: "DISPONIBLE" | "EN_MANTENIMIENTO";

  @ApiPropertyOptional({ example: "OP-MUE-04 (M. Salgado)", description: "Se sobrescribe en servidor con el usuario autenticado" })
  @IsOptional()
  @IsString()
  operario_id?: string;

  @ApiPropertyOptional({ example: "Limpieza e inspección de grilletes completada" })
  @IsOptional()
  @IsString()
  detalle?: string;

  @ApiPropertyOptional({
    example: 2,
    description: "Versión esperada del rack para control de concurrencia optimista (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_version?: number;
}

export class CreateRackDto {
  @ApiProperty({ example: "RACK-C01", description: "Código logístico único del rack" })
  @IsString()
  @IsNotEmpty()
  codigo_rack!: string;

  @ApiProperty({ example: "Jaula Inox C01 — Estiba Reserva" })
  @IsString()
  @IsNotEmpty()
  nombre!: string;

  @ApiProperty({ example: 48, description: "Capacidad máxima en botellas equivalentes" })
  @IsInt()
  @Min(1)
  @Max(5000)
  capacidad_maxima!: number;

  @ApiPropertyOptional({ enum: ["DISPONIBLE", "EN_MANTENIMIENTO"], default: "DISPONIBLE" })
  @IsOptional()
  @IsEnum(["DISPONIBLE", "EN_MANTENIMIENTO"])
  estado?: "DISPONIBLE" | "EN_MANTENIMIENTO";
}

export class UpdateRackDto {
  @ApiPropertyOptional({ example: "RACK-C01" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  codigo_rack?: string;

  @ApiPropertyOptional({ example: "Jaula Inox C01 — Estiba Modificada" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nombre?: string;

  @ApiPropertyOptional({ example: 60 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  capacidad_maxima?: number;

  @ApiPropertyOptional({ description: "false = baja lógica (solo si vacío y no sumergido), true = reactivar" })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @ApiPropertyOptional({
    example: 2,
    description: "Versión esperada del rack para control de concurrencia optimista (OCC)",
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expected_version?: number;
}
