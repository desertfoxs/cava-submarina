import "reflect-metadata";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { MemoryRepository } from "../database/memory.repository";
import { OptimisticLockConflictException } from "../domain/optimistic-lock.exception";
import { CavaService } from "../modules/cava/cava.service";
import { InmersionService } from "../modules/inmersion/inmersion.service";
import { RecepcionService } from "../modules/recepcion/recepcion.service";
import { SyncAuditService } from "../modules/sync/sync-audit.service";
import { UsersService } from "../modules/users/users.service";

const ACTOR_ADMIN = {
  id: "USR-01",
  codigo_operario: "OP-ADM-01",
  username: "admin",
  nombre_completo: "Administrador Cava",
  rol: "ADMIN" as const,
  etiqueta_auditoria: "OP-ADM-01 (Administrador Cava)",
};

describe("Capa de Servicios (Arquitectura 3 Capas) — Unit Tests sin HTTP", () => {
  it("RecepcionService: emite QR válidos, rechaza formatos inválidos y valida OCC en transiciones", async () => {
    const repo = new MemoryRepository();
    const service = new RecepcionService(repo);

    await assert.rejects(
      () =>
        service.createLoteConUnidades({
          vino_id: "VIN-01",
          remito: "REM-ERR-1",
          operario_id: ACTOR_ADMIN.etiqueta_auditoria,
          unidades: [{ tipo: "BOTELLA", cantidad_botellas: 6, cantidad_unidades: 1 }],
        }),
      BadRequestException
    );

    await assert.rejects(
      () =>
        service.createLoteConUnidades({
          vino_id: "VIN-01",
          remito: "REM-ERR-2",
          operario_id: ACTOR_ADMIN.etiqueta_auditoria,
          unidades: [{ tipo: "CAJA", cantidad_botellas: 1, cantidad_unidades: 1 }],
        }),
      BadRequestException
    );

    const created = await service.createLoteConUnidades({
      vino_id: "VIN-01",
      remito: "REM-UNIT-100",
      operario_id: ACTOR_ADMIN.etiqueta_auditoria,
      marcar_listo_inmersion: false,
      unidades: [
        { tipo: "CAJA", cantidad_botellas: 6, cantidad_unidades: 1 },
        { tipo: "BOTELLA", cantidad_botellas: 1, cantidad_unidades: 1 },
      ],
    });

    assert.equal(created.unidades.length, 2);
    assert.match(created.unidades[0].codigo_qr, /^QR-CAT-22-C06-\d{3}$/);
    assert.match(created.unidades[1].codigo_qr, /^QR-CAT-22-B01-\d{3}$/);

    // Transición válida v1 -> v2
    const u1 = await service.transitionUnidadEstado(
      created.unidades[0].id,
      "LISTO_INMERSION",
      ACTOR_ADMIN.etiqueta_auditoria,
      "Control OK",
      1
    );
    assert.equal(u1.estado, "LISTO_INMERSION");
    assert.equal(u1.version, 2);

    // Versión vieja v1 -> OptimisticLockConflictException
    await assert.rejects(
      () =>
        service.transitionUnidadEstado(
          created.unidades[0].id,
          "MERMA",
          ACTOR_ADMIN.etiqueta_auditoria,
          "Stale",
          1
        ),
      OptimisticLockConflictException
    );
  });

  it("InmersionService: elimina N+1 cargando todos los racks en una única llamada batch", async () => {
    const repo = new MemoryRepository();
    let batchCalls = 0;
    const origBatch = repo.listActiveLoadedItemsByRackIds.bind(repo);
    repo.listActiveLoadedItemsByRackIds = async (rackIds: string[]) => {
      batchCalls += 1;
      return origBatch(rackIds);
    };

    const service = new InmersionService(repo);
    const racks = await service.listRacksConCapacidad(false);

    assert.ok(racks.length >= 4);
    assert.equal(batchCalls, 1, "Debe resolver todos los racks en 1 única llamada batch (sin N+1)");
  });

  it("InmersionService + UnitOfWork: rollback atómico cuando falla un paso intermedio dentro de la transacción", async () => {
    const repo = new MemoryRepository();
    const service = new InmersionService(repo);

    const before = await service.getRackConCapacidad("RCK-02");
    assert.equal(before.version, 1);
    assert.equal(before.ocupado, 0);

    // Forzar fallo en insertRegistroInmersion después de que updateRackCAS haya incrementado version
    repo.insertRegistroInmersion = async () => {
      throw new Error("Fallo simulado de disco tras CAS");
    };

    await assert.rejects(
      () =>
        service.assignUnidadToRack({
          rack_id: "RCK-02",
          unidad_id: "UNI-06",
          operario_id: ACTOR_ADMIN.etiqueta_auditoria,
          expected_rack_version: 1,
        }),
      /Fallo simulado de disco/
    );

    // Gracias a runInTransaction (UnitOfWork), el rack vuelve intacto a v1 y ocupado 0
    const after = await service.getRackConCapacidad("RCK-02");
    assert.equal(after.version, 1);
    assert.equal(after.ocupado, 0);
  });

  it("CavaService: extracción de revisión revincula si rack queda DISPONIBLE y desvincula si pasa a EN_MANTENIMIENTO", async () => {
    const repo = new MemoryRepository();
    const inmersion = new InmersionService(repo);
    const cava = new CavaService(repo, inmersion);

    // RCK-04 arranca SUMERGIDO con UNI-21 y UNI-22 (24 bot.)
    const revDisponible = await cava.extractRack({
      rack_id: "RCK-04",
      operario_id: ACTOR_ADMIN.etiqueta_auditoria,
      tipo_extraccion: "REVISION",
      estado_destino_rack: "DISPONIBLE",
      expected_version: 1,
      resultados_unidades: [
        { unidad_id: "UNI-21", estado_final: "LISTO_INMERSION" },
        { unidad_id: "UNI-22", estado_final: "EXTRAIDO" },
      ],
    });

    assert.equal(revDisponible.en_revision, 1);
    assert.equal(revDisponible.revinculadas, 1);
    assert.equal(revDisponible.extraidas, 1);
    assert.equal(revDisponible.rack.ocupado, 12);
    assert.equal(revDisponible.rack.version, 2);

    // Re-sellar RCK-04 (v2 -> v3) y extraer hacia EN_MANTENIMIENTO (v3 -> v4)
    await inmersion.sealRack({
      rack_id: "RCK-04",
      operario_id: ACTOR_ADMIN.etiqueta_auditoria,
      meses_crianza: 6,
      expected_version: 2,
    });

    const revMaint = await cava.extractRack({
      rack_id: "RCK-04",
      operario_id: ACTOR_ADMIN.etiqueta_auditoria,
      tipo_extraccion: "REVISION",
      estado_destino_rack: "EN_MANTENIMIENTO",
      expected_version: 3,
      resultados_unidades: [
        { unidad_id: "UNI-21", estado_final: "LISTO_INMERSION" },
      ],
    });

    assert.equal(revMaint.en_revision, 1);
    assert.equal(revMaint.revinculadas, 0);
    assert.equal(revMaint.rack.estado, "EN_MANTENIMIENTO");
    assert.equal(revMaint.rack.ocupado, 0);
  });

  it("UsersService: impide autodesactivación y degradación del propio rol ADMIN", async () => {
    const repo = new MemoryRepository();
    const users = new UsersService(repo);

    await assert.rejects(
      () => users.updateUser(ACTOR_ADMIN.id, { activo: false }, ACTOR_ADMIN),
      BadRequestException
    );

    await assert.rejects(
      () => users.updateUser(ACTOR_ADMIN.id, { rol: "OPERARIO" }, ACTOR_ADMIN),
      BadRequestException
    );

    // Crear un operario nuevo y verificar unicidad
    const created = await users.createUser(
      {
        username: "jlopez",
        codigo_operario: "OP-MUE-99",
        nombre_completo: "Juan López",
        rol: "OPERARIO",
        password: "PasswordSegura123",
      },
      ACTOR_ADMIN.etiqueta_auditoria
    );
    assert.equal(created.username, "jlopez");

    await assert.rejects(
      () =>
        users.createUser(
          {
            username: "jlopez",
            codigo_operario: "OP-MUE-100",
            nombre_completo: "Duplicado",
            rol: "LECTURA",
            password: "PasswordSegura123",
          },
          ACTOR_ADMIN.etiqueta_auditoria
        ),
      ConflictException
    );
  });

  it("SyncAuditService: ordena cronológicamente por client_timestamp, aplica idempotencia y resuelve conflictos OCC", async () => {
    const repo = new MemoryRepository();
    const inmersion = new InmersionService(repo);
    const sync = new SyncAuditService(repo, inmersion);

    // Enviamos intencionalmente desordenadas: la de t2 llega antes que la de t1
    const res1 = await sync.processSyncBatch([
      {
        client_op_id: "UNIT-SYNC-2",
        tipo: "ASIGNAR_UNIDAD",
        client_timestamp: "2026-12-11T12:05:00.000Z",
        operario_id: ACTOR_ADMIN.etiqueta_auditoria,
        payload: { rack_id: "RCK-02", unidad_id: "UNI-07", expected_rack_version: 1 },
      },
      {
        client_op_id: "UNIT-SYNC-1",
        tipo: "ASIGNAR_UNIDAD",
        client_timestamp: "2026-12-11T12:00:00.000Z",
        operario_id: ACTOR_ADMIN.etiqueta_auditoria,
        payload: { rack_id: "RCK-02", unidad_id: "UNI-06", expected_rack_version: 1 },
      },
    ]);

    // UNIT-SYNC-1 (t1) se ejecuta primero sobre v1 -> APPLIED; UNIT-SYNC-2 (t2) con v1 obsoleta -> CONFLICT_RESOLVED
    assert.equal(res1.results[0].client_op_id, "UNIT-SYNC-1");
    assert.equal(res1.results[0].resultado, "APPLIED");
    assert.equal(res1.results[1].client_op_id, "UNIT-SYNC-2");
    assert.equal(res1.results[1].resultado, "CONFLICT_RESOLVED");

    // Reenvío de UNIT-SYNC-1 -> DUPLICATE_IGNORED
    const res2 = await sync.processSyncBatch([
      {
        client_op_id: "UNIT-SYNC-1",
        tipo: "ASIGNAR_UNIDAD",
        client_timestamp: "2026-12-11T12:00:00.000Z",
        operario_id: ACTOR_ADMIN.etiqueta_auditoria,
        payload: { rack_id: "RCK-02", unidad_id: "UNI-06", expected_rack_version: 1 },
      },
    ]);
    assert.equal(res2.results[0].resultado, "DUPLICATE_IGNORED");
  });
});
