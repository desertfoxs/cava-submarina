import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { CavaRepository, REPOSITORY_TOKEN } from "../../database/repository.interface";
import type {
  AuthenticatedUser,
  RolUsuarioSistema,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../../domain/entities";
import { nextEntityId } from "../../domain/id.util";
import { hashPassword } from "../auth/password.util";

export interface CreateUserInput {
  username: string;
  codigo_operario: string;
  nombre_completo: string;
  rol: RolUsuarioSistema;
  password: string;
  external_subject_id?: string | null;
}

export interface UpdateUserInput {
  nombre_completo?: string;
  rol?: RolUsuarioSistema;
  activo?: boolean;
  password?: string;
  debe_cambiar_password?: boolean;
  external_subject_id?: string | null;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  async listUsers(): Promise<UsuarioSistemaPublico[]> {
    return this.repo.listUsers();
  }

  async createUser(
    input: CreateUserInput,
    actorOperarioId: string
  ): Promise<UsuarioSistemaPublico> {
    const record: UsuarioSistemaRecord = {
      id: nextEntityId("USR"),
      username: input.username.trim().toLowerCase(),
      codigo_operario: input.codigo_operario.trim().toUpperCase(),
      nombre_completo: input.nombre_completo.trim(),
      rol: input.rol,
      password_hash: hashPassword(input.password),
      external_subject_id: input.external_subject_id?.trim() || null,
      activo: true,
      debe_cambiar_password: false,
      ultimo_acceso: null,
      desactivado_en: null,
      created_at: new Date().toISOString(),
    };

    return this.repo.runInTransaction(actorOperarioId, async (tx) => {
      const created = await tx.insertUser(record);
      await tx.appendAudit({
        entidad: "usuario_sistema",
        entidad_id: created.id,
        estado_anterior: null,
        estado_nuevo: `ACTIVO:${created.rol}`,
        operario_id: actorOperarioId,
        detalle: `Alta de usuario ${created.username} (${created.codigo_operario})`,
      });
      return created;
    });
  }

  async updateUser(
    id: string,
    input: UpdateUserInput,
    actor: AuthenticatedUser
  ): Promise<UsuarioSistemaPublico> {
    if (id === actor.id) {
      if (input.activo === false) {
        throw new BadRequestException(
          "No podés desactivar tu propia cuenta de administrador."
        );
      }
      if (input.rol && input.rol !== "ADMIN") {
        throw new BadRequestException("No podés quitarte tu propio rol ADMIN.");
      }
    }

    return this.repo.runInTransaction(actor.etiqueta_auditoria, async (tx) => {
      const existing = await tx.findUserById(id);
      if (!existing) {
        throw new NotFoundException(`Usuario ${id} no encontrado.`);
      }

      const desactivadoEn =
        input.activo === false
          ? existing.desactivado_en ?? new Date().toISOString()
          : input.activo === true
            ? null
            : undefined;

      const updated = await tx.updateUserFields(id, {
        nombre_completo: input.nombre_completo?.trim(),
        rol: input.rol,
        activo: input.activo,
        desactivado_en: desactivadoEn,
        password_hash: input.password ? hashPassword(input.password) : undefined,
        debe_cambiar_password: input.debe_cambiar_password,
        external_subject_id: input.external_subject_id,
      });

      await tx.appendAudit({
        entidad: "usuario_sistema",
        entidad_id: updated.id,
        estado_anterior: `${existing.activo ? "ACTIVO" : "INACTIVO"}:${existing.rol}`,
        estado_nuevo: `${updated.activo ? "ACTIVO" : "INACTIVO"}:${updated.rol}`,
        operario_id: actor.etiqueta_auditoria,
        detalle:
          input.activo === false
            ? `Baja lógica de usuario ${updated.username}`
            : `Actualización de usuario ${updated.username}`,
      });

      return updated;
    });
  }
}
