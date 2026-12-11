import { Body, Controller, Get, HttpCode, Post, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Public } from "./auth.decorators";
import { ChangePasswordDto, LoginDto } from "./auth.dto";
import { AuthService } from "./auth.service";

@ApiTags("0. Autenticación y Sesión")
@Controller("api/v1/auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Iniciar sesión con nombre de usuario corto y clave (emite JWT válido 7 días)",
  })
  login(
    @Body() dto: LoginDto,
    @Req() req: { ip?: string; socket?: { remoteAddress?: string } }
  ) {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    return this.authService.login(dto, clientIp);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Obtener perfil y rol del usuario autenticado actual" })
  me(@CurrentUser() current: AuthenticatedUser) {
    return this.authService.getCurrentProfile(current);
  }

  @Post("cambiar-password")
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cambiar contraseña del usuario autenticado actual" })
  changePassword(
    @CurrentUser() current: AuthenticatedUser,
    @Body() dto: ChangePasswordDto
  ) {
    return this.authService.changePassword(current, dto);
  }
}
