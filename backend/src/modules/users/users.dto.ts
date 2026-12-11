import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import type { RolUsuarioSistema } from "../../domain/entities";

export class CreateUserDto {
  @ApiProperty({ example: "rpereyra", description: "Nombre de usuario corto (minúsculas, sin espacios)" })
  @IsString()
  @MinLength(3)
  @Matches(/^[a-z0-9._-]+$/i, {
    message: "El username solo puede contener letras, números, punto, guion y guion bajo.",
  })
  username!: string;

  @ApiProperty({ example: "OP-MUE-05", description: "Código visible en logs y trazabilidad" })
  @IsString()
  @IsNotEmpty()
  codigo_operario!: string;

  @ApiProperty({ example: "Roberto Pereyra" })
  @IsString()
  @IsNotEmpty()
  nombre_completo!: string;

  @ApiProperty({ enum: ["ADMIN", "OPERARIO", "LECTURA"], default: "OPERARIO" })
  @IsEnum(["ADMIN", "OPERARIO", "LECTURA"])
  rol!: RolUsuarioSistema;

  @ApiProperty({ example: "claveSegura2026" })
  @IsString()
  @MinLength(6, { message: "La contraseña inicial debe tener al menos 6 caracteres." })
  password!: string;

  @ApiPropertyOptional({ description: "UUID sub para futuro mapeo con Keycloak (OIDC)" })
  @IsOptional()
  @IsString()
  external_subject_id?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ example: "Roberto Pereyra" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  nombre_completo?: string;

  @ApiPropertyOptional({ enum: ["ADMIN", "OPERARIO", "LECTURA"] })
  @IsOptional()
  @IsEnum(["ADMIN", "OPERARIO", "LECTURA"])
  rol?: RolUsuarioSistema;

  @ApiPropertyOptional({ description: "Baja lógica (false) o reactivación (true)" })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @ApiPropertyOptional({ description: "Nueva contraseña (blanqueo por ADMIN)" })
  @IsOptional()
  @IsString()
  @MinLength(6, { message: "La nueva contraseña debe tener al menos 6 caracteres." })
  password?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  debe_cambiar_password?: boolean;

  @ApiPropertyOptional({ description: "UUID sub para futuro mapeo con Keycloak (OIDC)" })
  @IsOptional()
  @IsString()
  external_subject_id?: string | null;
}
