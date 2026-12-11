import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CavaRepository, REPOSITORY_TOKEN } from "../../database/repository.interface";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import { hashPassword } from "../auth/password.util";
import { CreateUserDto, UpdateUserDto } from "./users.dto";

@ApiTags("6. Administración de Usuarios (Solo ADMIN)")
@ApiBearerAuth()
@Roles("ADMIN")
@Controller("api/v1/usuarios")
export class UsersController {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  @Get()
  @ApiOperation({ summary: "Listar usuarios del sistema (sin hashes de contraseña)" })
  listUsers() {
    return this.repo.listUsers();
  }

  @Post()
  @ApiOperation({ summary: "Crear un nuevo usuario (ADMIN / OPERARIO / LECTURA)" })
  createUser(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.repo.createUser(
      {
        username: dto.username.trim().toLowerCase(),
        codigo_operario: dto.codigo_operario.trim().toUpperCase(),
        nombre_completo: dto.nombre_completo.trim(),
        rol: dto.rol,
        password_hash: hashPassword(dto.password),
        external_subject_id: dto.external_subject_id?.trim() || null,
      },
      actor.etiqueta_auditoria
    );
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Actualizar rol, blanquear contraseña o activar/desactivar usuario (baja lógica)",
  })
  updateUser(
    @Param("id") id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser
  ) {
    if (id === actor.id) {
      if (dto.activo === false) {
        throw new BadRequestException("No podés desactivar tu propia cuenta de administrador.");
      }
      if (dto.rol && dto.rol !== "ADMIN") {
        throw new BadRequestException("No podés quitarte tu propio rol ADMIN.");
      }
    }

    return this.repo.updateUser(
      id,
      {
        nombre_completo: dto.nombre_completo?.trim(),
        rol: dto.rol,
        activo: dto.activo,
        password_hash: dto.password ? hashPassword(dto.password) : undefined,
        debe_cambiar_password: dto.debe_cambiar_password,
        external_subject_id: dto.external_subject_id,
      },
      actor.etiqueta_auditoria
    );
  }
}
