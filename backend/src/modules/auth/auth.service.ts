import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { CavaRepository, REPOSITORY_TOKEN } from "../../database/repository.interface";
import type { AuthenticatedUser } from "../../domain/entities";
import { hashPassword, verifyPassword } from "./password.util";
import { TOKEN_VERIFIER_TOKEN, TokenVerifier } from "./token-verifier";

interface RateLimitBucket {
  failures: number;
  resetAt: number;
}

const MAX_FAILED_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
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

  async login(input: { username: string; password: string }, clientIp: string) {
    const cleanUsername = input.username.trim().toLowerCase();
    const rateKey = `${clientIp}:${cleanUsername}`;
    this.checkRateLimit(rateKey);

    const user = await this.repo.findUserByUsername(cleanUsername);
    if (!user || !user.activo || !verifyPassword(input.password, user.password_hash)) {
      this.recordFailure(rateKey);
      throw new UnauthorizedException(
        "Usuario o contraseña incorrectos, o cuenta desactivada."
      );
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

  async getCurrentProfile(current: AuthenticatedUser) {
    const user = await this.repo.findUserById(current.id);
    if (!user || !user.activo) {
      throw new UnauthorizedException("Sesión no válida.");
    }
    return { user };
  }

  async changePassword(
    current: AuthenticatedUser,
    input: { password_actual: string; password_nueva: string }
  ) {
    const record = await this.repo.findUserByUsername(current.username);
    if (!record || !verifyPassword(input.password_actual, record.password_hash)) {
      throw new BadRequestException("La contraseña actual no es correcta.");
    }

    const newHash = hashPassword(input.password_nueva);
    const updated = await this.repo.runInTransaction(
      current.etiqueta_auditoria,
      async (tx) => {
        const res = await tx.updateUserFields(record.id, {
          password_hash: newHash,
          debe_cambiar_password: false,
        });
        await tx.appendAudit({
          entidad: "usuario_sistema",
          entidad_id: res.id,
          estado_anterior: `${record.activo ? "ACTIVO" : "INACTIVO"}:${record.rol}`,
          estado_nuevo: `${res.activo ? "ACTIVO" : "INACTIVO"}:${res.rol}`,
          operario_id: current.etiqueta_auditoria,
          detalle: `Cambio de contraseña propio del usuario ${res.username}`,
        });
        return res;
      }
    );

    return { user: updated };
  }
}
