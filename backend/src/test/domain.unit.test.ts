import "reflect-metadata";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { OptimisticLockConflictException } from "../domain/optimistic-lock.exception";
import { RackSubmarinoModel } from "../domain/rack-submarino.model";
import { UnidadStockModel } from "../domain/unidad-stock.model";

describe("Dominio POO (Sin HTTP ni Repositorio) — RackSubmarinoModel & UnidadStockModel", () => {
  it("UnidadStockModel: valida formato BOTELLA/CAJA, genera QR, valida OCC y máquina de estados", () => {
    assert.throws(
      () => UnidadStockModel.validarFormato("BOTELLA", 6),
      BadRequestException
    );
    assert.throws(
      () => UnidadStockModel.validarFormato("CAJA", 1),
      BadRequestException
    );
    UnidadStockModel.validarFormato("BOTELLA", 1);
    UnidadStockModel.validarFormato("CAJA", 12);

    const qr = UnidadStockModel.generarCodigoQr("Catena Zapata", 2022, "CAJA", 12, "UNI-107");
    assert.equal(qr, "QR-CAT-22-C12-107");

    const unidad = UnidadStockModel.from({
      id: "UNI-107",
      lote_id: "LOT-2026-01",
      codigo_qr: qr,
      tipo: "CAJA",
      cantidad_botellas: 12,
      estado: "MERMA",
      version: 3,
    });

    assert.equal(unidad.assertVersion(3), 3);
    assert.throws(() => unidad.assertVersion(2), OptimisticLockConflictException);
    assert.throws(() => unidad.assertPuedeTransicionarA("LISTO_INMERSION"), ConflictException);
    assert.throws(() => unidad.assertListaParaInmersion(), ConflictException);
  });

  it("RackSubmarinoModel: valida alta, asignación con capacidad, sellado inmutable y mantenimiento", () => {
    assert.throws(
      () =>
        RackSubmarinoModel.crearNuevo({
          codigo_rack: "   ",
          nombre: "Sin código",
          capacidad_maxima: 24,
        }),
      BadRequestException
    );

    const rack = RackSubmarinoModel.crearNuevo({
      codigo_rack: "rack-z99",
      nombre: "Jaula Dominio Z99",
      capacidad_maxima: 24,
    });
    assert.equal(rack.codigoRack, "RACK-Z99");
    assert.equal(rack.version, 1);

    const caja12 = UnidadStockModel.from({
      id: "UNI-1",
      lote_id: "LOT-1",
      codigo_qr: "QR-CAT-22-C12-001",
      tipo: "CAJA",
      cantidad_botellas: 12,
      estado: "LISTO_INMERSION",
      version: 1,
    });

    // 12 + 12 = 24 -> pasa a LLENO
    assert.equal(rack.validarAsignacion(caja12, 12), "LLENO");
    // 18 + 12 = 30 > 24 -> BadRequestException
    assert.throws(() => rack.validarAsignacion(caja12, 18), BadRequestException);
    // Sellado vacío -> BadRequestException
    assert.throws(() => rack.assertPermiteSellado(0), BadRequestException);
    // Mantenimiento con unidades cargadas -> ConflictException
    assert.throws(
      () => rack.resolverCambioEstadoMuelle("EN_MANTENIMIENTO", 1, 12),
      ConflictException
    );

    // Rack SUMERGIDO bloquea modificaciones, asignaciones y ABM
    const sumergido = RackSubmarinoModel.from({
      ...rack.toPlain(),
      estado: "SUMERGIDO",
      version: 2,
    });
    assert.throws(() => sumergido.assertVersion(1), OptimisticLockConflictException);
    assert.throws(() => sumergido.validarAsignacion(caja12, 0), ConflictException);
    assert.throws(() => sumergido.assertPermiteDesasignacion(), ConflictException);
    assert.throws(() => sumergido.validarActualizacionAbm({ activo: false }, 0), ConflictException);
    // Pero sí permite extracción
    sumergido.assertPermiteExtraccion();
  });
});
