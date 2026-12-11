import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import { CreateUserDto, UpdateUserDto } from "./users.dto";
import { UsersService } from "./users.service";

@ApiTags("6. Administración de Usuarios (Solo ADMIN)")
@ApiBearerAuth()
@Roles("ADMIN")
@Controller("api/v1/usuarios")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: "Listar usuarios del sistema (sin hashes de contraseña)" })
  listUsers() {
    return this.usersService.listUsers();
  }

  @Post()
  @ApiOperation({ summary: "Crear un nuevo usuario (ADMIN / OPERARIO / LECTURA)" })
  createUser(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.usersService.createUser(dto, actor.etiqueta_auditoria);
  }

  @Patch(":id")
  @ApiOperation({
    summary:
      "Actualizar rol, blanquear contraseña o activar/desactivar usuario (baja lógica)",
  })
  updateUser(
    @Param("id") id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser
  ) {
    return this.usersService.updateUser(id, dto, actor);
  }
}
