import { BadRequestException, ConflictException } from "@nestjs/common";
import type {
  EstadoUnidadStock,
  TipoUnidadStock,
  UnidadStock,
} from "./entities";
import { OptimisticLockConflictException } from "./optimistic-lock.exception";
import { canTransitionUnidadEstado } from "./state-machine";

/**
 * Modelo de dominio POO para UnidadStock (SDD v1.1).
 * Encapsula invariantes de formato, código QR, máquina de estados y concurrencia optimista (OCC).
 */
export class UnidadStockModel {
  private constructor(private readonly data: UnidadStock) {}

  static from(data: UnidadStock): UnidadStockModel {
    return new UnidadStockModel(data);
  }

  static validarFormato(tipo: TipoUnidadStock, cantidadBotellas: number): void {
    if (tipo === "BOTELLA" && cantidadBotellas !== 1) {
      throw new BadRequestException(
        "Una BOTELLA individual debe tener cantidad_botellas = 1."
      );
    }
    if (tipo === "CAJA" && cantidadBotellas < 2) {
      throw new BadRequestException(
        "Una CAJA debe contener al menos 2 botellas."
      );
    }
  }

  static generarCodigoQr(
    bodegaNombre: string | undefined,
    anada: number,
    tipo: TipoUnidadStock,
    cantidadBotellas: number,
    unidadId: string
  ): string {
    const prefixBod = (bodegaNombre ?? "CAV")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, "X");
    const yearShort = String(anada).slice(-2);
    const num = unidadId.replace(/\D/g, "").slice(-3).padStart(3, "0");
    const fmt =
      tipo === "CAJA"
        ? `C${String(cantidadBotellas).padStart(2, "0")}`
        : "B01";
    return `QR-${prefixBod}-${yearShort}-${fmt}-${num}`;
  }

  get id(): string {
    return this.data.id;
  }

  get codigoQr(): string {
    return this.data.codigo_qr;
  }

  get tipo(): TipoUnidadStock {
    return this.data.tipo;
  }

  get cantidadBotellas(): number {
    return this.data.cantidad_botellas;
  }

  get estado(): EstadoUnidadStock {
    return this.data.estado;
  }

  get version(): number {
    return this.data.version ?? 1;
  }

  /**
   * Valida la versión optimista esperada y devuelve la versión a usar en el CAS.
   */
  assertVersion(expectedVersion?: number): number {
    if (expectedVersion !== undefined && this.version !== expectedVersion) {
      throw new OptimisticLockConflictException(
        "UnidadStock",
        this.id,
        expectedVersion,
        this.version
      );
    }
    return expectedVersion ?? this.version;
  }

  assertPuedeTransicionarA(nuevoEstado: EstadoUnidadStock): void {
    if (!canTransitionUnidadEstado(this.estado, nuevoEstado)) {
      throw new ConflictException(
        `Transición inválida de UnidadStock ${this.id}: ${this.estado} -> ${nuevoEstado}`
      );
    }
  }

  assertListaParaInmersion(): void {
    if (this.estado !== "LISTO_INMERSION") {
      throw new ConflictException(
        `La unidad ${this.codigoQr} está en estado ${this.estado}; debe estar en LISTO_INMERSION.`
      );
    }
  }

  toPlain(): UnidadStock {
    return { ...this.data, version: this.version };
  }
}
