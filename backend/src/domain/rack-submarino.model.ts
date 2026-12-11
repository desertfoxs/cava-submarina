import { BadRequestException, ConflictException } from "@nestjs/common";
import type { RackLoadedUnitRow } from "../database/repository.interface";
import type {
  EstadoRackSubmarino,
  RackConCapacidad,
  RackSubmarino,
} from "./entities";
import { nextEntityId } from "./id.util";
import { OptimisticLockConflictException } from "./optimistic-lock.exception";
import { computeSemaforoCapacidad } from "./state-machine";
import type { UnidadStockModel } from "./unidad-stock.model";

export interface NuevoRackParams {
  codigo_rack: string;
  nombre: string;
  capacidad_maxima: number;
  estado?: "DISPONIBLE" | "EN_MANTENIMIENTO";
}

export interface ActualizacionAbmRackParams {
  codigo_rack?: string;
  nombre?: string;
  capacidad_maxima?: number;
  activo?: boolean;
}

export interface ActualizacionAbmResuelta {
  codigo_rack?: string;
  nombre?: string;
  capacidad_maxima?: number;
  estado: EstadoRackSubmarino;
  activo?: boolean;
  desactivado_en?: string | null;
}

/**
 * Modelo de dominio POO para RackSubmarino (SDD v1.1).
 * Encapsula invariantes de capacidad, sellado inmutable, mantenimiento, baja lógica y OCC.
 */
export class RackSubmarinoModel {
  private constructor(private readonly data: RackSubmarino) {}

  static from(data: RackSubmarino): RackSubmarinoModel {
    return new RackSubmarinoModel(data);
  }

  static crearNuevo(input: NuevoRackParams): RackSubmarinoModel {
    const cleanCode = input.codigo_rack.trim().toUpperCase();
    const cleanName = input.nombre.trim();
    if (!cleanCode || !cleanName) {
      throw new BadRequestException(
        "Código y nombre del rack son obligatorios."
      );
    }
    if (!Number.isInteger(input.capacidad_maxima) || input.capacidad_maxima < 1) {
      throw new BadRequestException(
        "La capacidad máxima debe ser un entero positivo."
      );
    }

    return new RackSubmarinoModel({
      id: nextEntityId("RCK"),
      codigo_rack: cleanCode,
      nombre: cleanName,
      capacidad_maxima: input.capacidad_maxima,
      estado: input.estado ?? "DISPONIBLE",
      activo: true,
      desactivado_en: null,
      version: 1,
    });
  }

  get id(): string {
    return this.data.id;
  }

  get codigoRack(): string {
    return this.data.codigo_rack;
  }

  get nombre(): string {
    return this.data.nombre;
  }

  get capacidadMaxima(): number {
    return this.data.capacidad_maxima;
  }

  get estado(): EstadoRackSubmarino {
    return this.data.estado;
  }

  get activo(): boolean {
    return this.data.activo ?? true;
  }

  get desactivadoEn(): string | null {
    return this.data.desactivado_en ?? null;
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
        "RackSubmarino",
        this.id,
        expectedVersion,
        this.version
      );
    }
    return expectedVersion ?? this.version;
  }

  /**
   * Valida que el rack pueda recibir la unidad y devuelve el nuevo estado en muelle (DISPONIBLE | LLENO).
   */
  validarAsignacion(
    unidad: UnidadStockModel,
    ocupadoActual: number
  ): EstadoRackSubmarino {
    if (!this.activo) {
      throw new ConflictException(
        `El rack ${this.codigoRack} está dado de baja y no admite carga.`
      );
    }
    if (this.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} ya está SUMERGIDO y bloqueado contra modificaciones.`
      );
    }
    if (this.estado === "EN_MANTENIMIENTO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} está EN_MANTENIMIENTO y no admite carga.`
      );
    }

    unidad.assertListaParaInmersion();

    const nuevoOcupado = ocupadoActual + unidad.cantidadBotellas;
    if (nuevoOcupado > this.capacidadMaxima) {
      throw new BadRequestException(
        `Capacidad excedida en ${this.codigoRack}: ocupado ${ocupadoActual} + ${unidad.cantidadBotellas} bot. > máximo ${this.capacidadMaxima}.`
      );
    }

    return nuevoOcupado >= this.capacidadMaxima ? "LLENO" : "DISPONIBLE";
  }

  assertPermiteDesasignacion(): void {
    if (!this.activo) {
      throw new ConflictException(
        `El rack ${this.codigoRack} está dado de baja y no admite modificaciones.`
      );
    }
    if (this.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} está SUMERGIDO y sellado; no se pueden retirar unidades.`
      );
    }
  }

  assertPermiteSellado(cantidadUnidadesActivas: number): void {
    if (!this.activo) {
      throw new ConflictException(
        `El rack ${this.codigoRack} está dado de baja y no puede sellarse.`
      );
    }
    if (this.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} ya se encuentra SUMERGIDO.`
      );
    }
    if (this.estado === "EN_MANTENIMIENTO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} está EN_MANTENIMIENTO y no puede sellarse.`
      );
    }
    if (cantidadUnidadesActivas === 0) {
      throw new BadRequestException(
        `El rack ${this.codigoRack} está vacío; asigná al menos una unidad antes de sellar.`
      );
    }
  }

  assertPermiteExtraccion(): void {
    if (this.estado !== "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} no está SUMERGIDO (estado actual: ${this.estado}).`
      );
    }
  }

  resolverCambioEstadoMuelle(
    nuevoEstado: "DISPONIBLE" | "EN_MANTENIMIENTO",
    cantidadUnidadesActivas: number,
    ocupadoActual: number
  ): EstadoRackSubmarino {
    if (!this.activo) {
      throw new ConflictException(
        `El rack ${this.codigoRack} está dado de baja. Reactivalo desde ABM de Racks.`
      );
    }
    if (this.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} está SUMERGIDO; primero debés registrar su extracción.`
      );
    }
    if (nuevoEstado === "EN_MANTENIMIENTO" && cantidadUnidadesActivas > 0) {
      throw new ConflictException(
        `El rack ${this.codigoRack} tiene ${cantidadUnidadesActivas} unidad(es) cargada(s); retiralas antes de enviarlo a mantenimiento.`
      );
    }

    if (nuevoEstado === "DISPONIBLE" && ocupadoActual >= this.capacidadMaxima) {
      return "LLENO";
    }
    return nuevoEstado;
  }

  validarActualizacionAbm(
    input: ActualizacionAbmRackParams,
    ocupadoActual: number
  ): ActualizacionAbmResuelta {
    if (this.estado === "SUMERGIDO") {
      throw new ConflictException(
        `El rack ${this.codigoRack} está SUMERGIDO y bloqueado contra modificaciones o baja.`
      );
    }
    if (input.activo === false && ocupadoActual > 0) {
      throw new ConflictException(
        `El rack ${this.codigoRack} tiene ${ocupadoActual} botellas asignadas. Retiralas antes de darlo de baja.`
      );
    }
    if (
      input.capacidad_maxima !== undefined &&
      input.capacidad_maxima < ocupadoActual
    ) {
      throw new BadRequestException(
        `La nueva capacidad (${input.capacidad_maxima} bot.) no puede ser menor a la ocupación actual (${ocupadoActual} bot.).`
      );
    }

    let cleanCode: string | undefined;
    if (input.codigo_rack !== undefined) {
      cleanCode = input.codigo_rack.trim().toUpperCase();
      if (!cleanCode) {
        throw new BadRequestException("El código del rack no puede estar vacío.");
      }
    }

    let cleanName: string | undefined;
    if (input.nombre !== undefined) {
      cleanName = input.nombre.trim();
      if (!cleanName) {
        throw new BadRequestException("El nombre del rack no puede estar vacío.");
      }
    }

    const nextCap = input.capacidad_maxima ?? this.capacidadMaxima;
    const nextEstado: EstadoRackSubmarino =
      this.estado === "DISPONIBLE" || this.estado === "LLENO"
        ? ocupadoActual >= nextCap
          ? "LLENO"
          : "DISPONIBLE"
        : this.estado;

    const desactivadoEn =
      input.activo === false
        ? (this.desactivadoEn ?? new Date().toISOString())
        : input.activo === true
          ? null
          : undefined;

    return {
      codigo_rack: cleanCode,
      nombre: cleanName,
      capacidad_maxima: input.capacidad_maxima,
      estado: nextEstado,
      activo: input.activo,
      desactivado_en: desactivadoEn,
    };
  }

  calcularEstadoMuelle(ocupadoActual: number): EstadoRackSubmarino {
    if (this.estado !== "DISPONIBLE" && this.estado !== "LLENO") {
      return this.estado;
    }
    return ocupadoActual >= this.capacidadMaxima ? "LLENO" : "DISPONIBLE";
  }

  toProjection(loadedItems: RackLoadedUnitRow[]): RackConCapacidad {
    const ocupado = loadedItems.reduce(
      (acc, it) => acc + it.unidad.cantidad_botellas,
      0
    );
    const cajasCargadas = loadedItems.filter(
      (it) => it.unidad.tipo === "CAJA"
    ).length;
    const botellasSueltas = loadedItems
      .filter((it) => it.unidad.tipo === "BOTELLA")
      .reduce((acc, it) => acc + it.unidad.cantidad_botellas, 0);
    const { porcentaje, semaforo } = computeSemaforoCapacidad(
      this.estado,
      ocupado,
      this.capacidadMaxima
    );
    const fechaFondeo =
      this.estado === "SUMERGIDO"
        ? (loadedItems[0]?.registro.fecha_inmersion ?? null)
        : null;

    return {
      ...this.toPlain(),
      ocupado,
      porcentaje,
      semaforo,
      cajas_cargadas: cajasCargadas,
      botellas_sueltas: botellasSueltas,
      fecha_fondeo: fechaFondeo,
      unidades: loadedItems,
    };
  }

  toPlain(): RackSubmarino {
    return {
      id: this.id,
      codigo_rack: this.codigoRack,
      nombre: this.nombre,
      capacidad_maxima: this.capacidadMaxima,
      estado: this.estado,
      activo: this.activo,
      desactivado_en: this.desactivadoEn,
      version: this.version,
    };
  }
}
