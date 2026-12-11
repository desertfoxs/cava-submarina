import { IsNotEmpty, IsString, MinLength } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class LoginDto {
  @ApiProperty({ example: "msalgado", description: "Nombre de usuario corto" })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ example: "operario123" })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: "operario123" })
  @IsString()
  @IsNotEmpty()
  password_actual!: string;

  @ApiProperty({ example: "nuevaClave2026" })
  @IsString()
  @MinLength(6, { message: "La nueva contraseña debe tener al menos 6 caracteres." })
  password_nueva!: string;
}
