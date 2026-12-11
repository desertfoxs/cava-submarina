import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CavaRepository, REPOSITORY_TOKEN } from "../../database/repository.interface";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Public } from "./auth.decorators";
import { ChangePasswordDto, LoginDto } from "./auth.dto";
import { hashPassword, verifyPassword } from "./password.util";
import { TOKEN_VERIFIER_TOKEN, TokenVerifier } from "./token-verifier";

interface RateLimitBucket {
  failures: number;
  resetAt: number;
}

const MAX_FAILED_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

@ApiTags("0. Autenticación y Sesión")
@Controller("api/v1/auth")
export class AuthController {
  private readonly loginBuckets = new Map<string, RateLimitBucket>();

  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository,
    @Inject(TOKEN_VERIFIER_TOKEN) private readonly verifier: TokenVerifier
  ) {}

  private checkRateLimit(key: string): void {
    const now = Date.now();
    const bucket = this.loginBuckets.get(key);
    if (!bucket) return;
    if (now >= bucket.resetAt) {
      this.loginBuckets.delete(key);
      return;
    }
    if (bucket.failures >= MAX_FAILED_ATTEMPTS) {
      throw new HttpException(
        "Demasiados intentos fallidos. Esperá unos minutos antes de volver a intentar.",
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    const existing = this.loginBuckets.get(key);
    if (!existing || now >= existing.resetAt) {
      this.loginBuckets.set(key, { failures: 1, resetAt: now + WINDOW_MS });
    } else {
      existing.failures += 1;
    }
  }

  @Public()
  @Post("login")
  @HttpCode(200)
  @ApiOperation({
    summary: "Iniciar sesión con nombre de usuario corto y clave (emite JWT válido 7 días)",
  })
  async login(
    @Body() dto: LoginDto,
    @Req() req: { ip?: string; socket?: { remoteAddress?: string } }
  ) {
    const cleanUsername = dto.username.trim().toLowerCase();
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const rateKey = `${clientIp}:${cleanUsername}`;
    this.checkRateLimit(rateKey);

    const user = await this.repo.findUserByUsername(cleanUsername);
    if (!user || !user.activo || !verifyPassword(dto.password, user.password_hash)) {
      this.recordFailure(rateKey);
      throw new UnauthorizedException("Usuario o contraseña incorrectos, o cuenta desactivada.");
    }

    this.loginBuckets.delete(rateKey);
    const updatedUser = await this.repo.recordUserLogin(user.id);
    const { token, expires_at, ttl_seconds } = this.verifier.sign(updatedUser);

    return {
      access_token: token,
      token_type: "Bearer",
      expires_at,
      ttl_seconds,
      user: updatedUser,
    };
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Obtener perfil y rol del usuario autenticado actual" })
  async me(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.repo.findUserById(current.id);
    if (!user || !user.activo) {
      throw new UnauthorizedException("Sesión no válida.");
    }
    return { user };
  }

  @Post("cambiar-password")
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cambiar contraseña del usuario autenticado actual" })
  async changePassword(
    @CurrentUser() current: AuthenticatedUser,
    @Body() dto: ChangePasswordDto
  ) {
    const record = await this.repo.findUserByUsername(current.username);
    if (!record || !verifyPassword(dto.password_actual, record.password_hash)) {
      throw new BadRequestException("La contraseña actual no es correcta.");
    }
    const newHash = hashPassword(dto.password_nueva);
    const updated = await this.repo.updateUser(
      record.id,
      { password_hash: newHash, debe_cambiar_password: false },
      current.etiqueta_auditoria
    );
    return { user: updated };
  }
}
