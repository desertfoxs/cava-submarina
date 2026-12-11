import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { CavaRepository, REPOSITORY_TOKEN } from "../../database/repository.interface";
import type { AuthenticatedUser, RolUsuarioSistema } from "../../domain/entities";
import { IS_PUBLIC_KEY, ROLES_KEY } from "./auth.decorators";
import {
  buildAuthenticatedUser,
  TOKEN_VERIFIER_TOKEN,
  TokenVerifier,
} from "./token-verifier";

interface RequestWithUser {
  headers?: { authorization?: string };
  user?: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(TOKEN_VERIFIER_TOKEN) private readonly verifier: TokenVerifier,
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const authHeader = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException("Autenticación requerida. Iniciá sesión para continuar.");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException("Token Bearer vacío.");
    }

    const payload = await this.verifier.verify(token);
    const dbUser = await this.repo.findUserById(payload.sub);
    if (!dbUser || !dbUser.activo) {
      throw new UnauthorizedException("Usuario inactivo o no autorizado.");
    }

    req.user = buildAuthenticatedUser(dbUser);
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredRoles = this.reflector.getAllAndOverride<RolUsuarioSistema[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    if (!req.user) {
      throw new UnauthorizedException("Sesión no autenticada.");
    }
    if (!requiredRoles.includes(req.user.rol)) {
      throw new ForbiddenException(
        `Tu rol (${req.user.rol}) no tiene permisos para ejecutar esta operación.`
      );
    }
    return true;
  }
}
