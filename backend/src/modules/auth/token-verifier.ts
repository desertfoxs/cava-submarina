import crypto from "node:crypto";
import { UnauthorizedException } from "@nestjs/common";
import {
  formatOperarioAuditoria,
  type AuthenticatedUser,
  type RolUsuarioSistema,
  type UsuarioSistemaPublico,
} from "../../domain/entities";

export const TOKEN_VERIFIER_TOKEN = Symbol("TOKEN_VERIFIER");

export interface VerifiedTokenPayload {
  /** Subject (ID interno USR-xx o UUID sub de Keycloak en el futuro) */
  sub: string;
  preferred_username: string;
  name: string;
  codigo_operario: string;
  rol: RolUsuarioSistema;
  iat: number;
  exp: number;
}

/**
 * Abstracción desacoplada para verificación de tokens.
 * Hoy implementa LocalJwtVerifier (HS256); en producción con Keycloak se reemplaza
 * por un KeycloakJwksVerifier (RS256 contra JWKS del Realm) sin tocar controladores.
 */
export interface TokenVerifier {
  sign(user: UsuarioSistemaPublico): { token: string; expires_at: string; ttl_seconds: number };
  verify(token: string): Promise<VerifiedTokenPayload>;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  return Buffer.from(normalized, "base64").toString("utf8");
}

const DEFAULT_DEV_SECRET = "cava_submarina_dev_jwt_secret_cambiar_en_produccion_2026";
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 días para operación Offline-First

export class LocalJwtVerifier implements TokenVerifier {
  private readonly secret: string;
  private readonly ttlSeconds: number;

  constructor(secret?: string, ttlSeconds?: number) {
    this.secret =
      secret?.trim() || process.env.JWT_SECRET?.trim() || DEFAULT_DEV_SECRET;
    const envTtl = Number(process.env.JWT_TTL_SECONDS);
    this.ttlSeconds =
      ttlSeconds ?? (Number.isFinite(envTtl) && envTtl >= 60 ? envTtl : DEFAULT_TTL_SECONDS);
  }

  sign(user: UsuarioSistemaPublico): { token: string; expires_at: string; ttl_seconds: number } {
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + this.ttlSeconds;
    const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payloadObj: VerifiedTokenPayload = {
      sub: user.id,
      preferred_username: user.username,
      name: user.nombre_completo,
      codigo_operario: user.codigo_operario,
      rol: user.rol,
      iat,
      exp,
    };
    const payload = base64UrlEncode(JSON.stringify(payloadObj));
    const signingInput = `${header}.${payload}`;
    const signature = base64UrlEncode(
      crypto.createHmac("sha256", this.secret).update(signingInput).digest()
    );
    return {
      token: `${signingInput}.${signature}`,
      expires_at: new Date(exp * 1000).toISOString(),
      ttl_seconds: this.ttlSeconds,
    };
  }

  async verify(token: string): Promise<VerifiedTokenPayload> {
    const segments = token.split(".");
    if (segments.length !== 3) {
      throw new UnauthorizedException("Token de sesión inválido.");
    }
    const [headerB64, payloadB64, sigB64] = segments;
    const expectedSig = base64UrlEncode(
      crypto.createHmac("sha256", this.secret).update(`${headerB64}.${payloadB64}`).digest()
    );
    const actualBuf = Buffer.from(sigB64, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (
      actualBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(actualBuf, expectedBuf)
    ) {
      throw new UnauthorizedException("Firma de token inválida.");
    }

    let parsed: VerifiedTokenPayload;
    try {
      parsed = JSON.parse(base64UrlDecode(payloadB64)) as VerifiedTokenPayload;
    } catch {
      throw new UnauthorizedException("Payload de token corrupto.");
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp <= nowSec) {
      throw new UnauthorizedException("La sesión expiró. Iniciá sesión nuevamente.");
    }
    if (!parsed.sub || !parsed.preferred_username || !parsed.rol) {
      throw new UnauthorizedException("Token incompleto.");
    }
    return parsed;
  }
}

export function buildAuthenticatedUser(user: UsuarioSistemaPublico): AuthenticatedUser {
  return {
    id: user.id,
    codigo_operario: user.codigo_operario,
    username: user.username,
    nombre_completo: user.nombre_completo,
    rol: user.rol,
    etiqueta_auditoria: formatOperarioAuditoria(user),
  };
}
