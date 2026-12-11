import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import request from "supertest";
import { AppModule } from "../app.module";

describe("Control de Concurrencia Optimista (OCC) — Suite Dedicada E2E", () => {
  let app: INestApplication;
  let adminToken = "";
  let operarioToken = "";
  let rackId = "";

  before(async () => {
    if (process.env.TEST_WITH_PG !== "1") {
      delete process.env.DATABASE_URL;
    }
    app = await NestFactory.create(AppModule, { logger: false });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      })
    );
    await app.init();

    const [adminRes, opRes] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username: "admin", password: "admin123" })
        .expect(200),
      request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username: "msalgado", password: "operario123" })
        .expect(200),
    ]);

    adminToken = adminRes.body.access_token;
    operarioToken = opRes.body.access_token;

    const created = await request(app.getHttpServer())
      .post("/api/v1/racks")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        codigo_rack: "RACK-RACE-01",
        nombre: "Jaula Pruebas Concurrencia Optimista",
        capacidad_maxima: 36,
      })
      .expect(201);

    rackId = created.body.id;
    assert.equal(created.body.version, 1);
  });

  after(async () => {
    await app.close();
  });

  it("1. Dos operarios asignan simultáneamente sobre la misma versión v1: 1 gana (201 → v2) y 1 recibe 409; al refrescar reintenta y pasa (v3)", async () => {
    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/racks/${rackId}/asignar`)
        .set("Authorization", `Bearer ${operarioToken}`)
        .send({ unidad_id: "UNI-03", expected_version: 1 }),
      request(app.getHttpServer())
        .post(`/api/v1/racks/${rackId}/asignar`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ unidad_id: "UNI-04", expected_version: 1 }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    const winner = resA.status === 201 ? resA : resB;
    const loser = resA.status === 409 ? resA : resB;
    const loserUnitId = resA.status === 409 ? "UNI-03" : "UNI-04";

    assert.equal(winner.body.rack.version, 2);
    assert.equal(loser.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(loser.body.entity, "RackSubmarino");
    assert.equal(loser.body.expected_version, 1);
    assert.equal(loser.body.current_version, 2);

    // El perdedor refresca el rack, obtiene v2 y reintenta con éxito -> v3
    const refreshed = await request(app.getHttpServer())
      .get(`/api/v1/racks/${rackId}`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    assert.equal(refreshed.body.version, 2);

    const retry = await request(app.getHttpServer())
      .post(`/api/v1/racks/${rackId}/asignar`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: loserUnitId, expected_version: refreshed.body.version })
      .expect(201);
    assert.equal(retry.body.rack.version, 3);
    assert.equal(retry.body.rack.ocupado, 12);
  });

  it("2. Desasignación (DELETE) valida versión por query param e If-Match (v3 → v4)", async () => {
    // Versión obsoleta en query -> 409
    const staleDel = await request(app.getHttpServer())
      .delete(`/api/v1/racks/${rackId}/unidades/UNI-04?expected_version=2`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(409);
    assert.equal(staleDel.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(staleDel.body.current_version, 3);

    // Versión vigente vía header If-Match -> 200 y sube a v4
    const okDel = await request(app.getHttpServer())
      .delete(`/api/v1/racks/${rackId}/unidades/UNI-04`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .set("If-Match", '"3"')
      .expect(200);
    assert.equal(okDel.body.rack.version, 4);
    assert.equal(okDel.body.rack.ocupado, 6);
  });

  it("3. Sellado (POST /sellar) evita sellar un rack cuyo contenido cambió (v3 obsoleta → 409; v4 → v5 y bump en unidad)", async () => {
    // Intento con versión vieja v3 -> 409
    const staleSeal = await request(app.getHttpServer())
      .post(`/api/v1/racks/${rackId}/sellar`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ meses_crianza: 6, expected_version: 3 })
      .expect(409);
    assert.equal(staleSeal.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(staleSeal.body.current_version, 4);

    // Con versión vigente v4 -> 201, rack SUMERGIDO v5 y UNI-03 pasa a v2
    const okSeal = await request(app.getHttpServer())
      .post(`/api/v1/racks/${rackId}/sellar`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ meses_crianza: 6, expected_version: 4 })
      .expect(201);
    assert.equal(okSeal.body.rack.estado, "SUMERGIDO");
    assert.equal(okSeal.body.rack.version, 5);
    assert.equal(okSeal.body.rack.unidades[0].unidad.version, 2);
  });

  it("4. Extracción (POST /cava/racks/:id/extraer) valida versión optimista (v4 → 409; v5 → v6)", async () => {
    const staleExtract = await request(app.getHttpServer())
      .post(`/api/v1/cava/racks/${rackId}/extraer`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        tipo_extraccion: "DEFINITIVA",
        estado_destino_rack: "DISPONIBLE",
        expected_version: 4,
        resultados_unidades: [{ unidad_id: "UNI-03", estado_final: "EXTRAIDO" }],
      })
      .expect(409);
    assert.equal(staleExtract.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(staleExtract.body.current_version, 5);

    const okExtract = await request(app.getHttpServer())
      .post(`/api/v1/cava/racks/${rackId}/extraer`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        tipo_extraccion: "DEFINITIVA",
        estado_destino_rack: "DISPONIBLE",
        expected_version: 5,
        resultados_unidades: [{ unidad_id: "UNI-03", estado_final: "EXTRAIDO" }],
      })
      .expect(201);
    assert.equal(okExtract.body.rack.estado, "DISPONIBLE");
    assert.equal(okExtract.body.rack.version, 6);
  });

  it("5. Carrera simultánea entre ABM (PATCH /racks/:id) y Mantenimiento (PATCH /racks/:id/estado) sobre v6: 1 gana (v7) y 1 falla (409)", async () => {
    const [abmRes, maintRes] = await Promise.all([
      request(app.getHttpServer())
        .patch(`/api/v1/racks/${rackId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .set("If-Match", '"6"')
        .send({ nombre: "Jaula Renombrada Concurrentemente" }),
      request(app.getHttpServer())
        .patch(`/api/v1/racks/${rackId}/estado`)
        .set("Authorization", `Bearer ${operarioToken}`)
        .send({ estado: "EN_MANTENIMIENTO", expected_version: 6 }),
    ]);

    const statuses = [abmRes.status, maintRes.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const winner = abmRes.status === 200 ? abmRes : maintRes;
    const loser = abmRes.status === 409 ? abmRes : maintRes;
    assert.equal(winner.body.version, 7);
    assert.equal(loser.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(loser.body.current_version, 7);
  });

  it("6. Carrera simultánea en UnidadStock (PATCH /unidades/:id/estado): 1 gana (200 → v2) y 1 recibe 409", async () => {
    const [u1, u2] = await Promise.all([
      request(app.getHttpServer())
        .patch("/api/v1/unidades/UNI-05/estado")
        .set("Authorization", `Bearer ${operarioToken}`)
        .send({ estado: "EN_DEPOSITO", expected_version: 1 }),
      request(app.getHttpServer())
        .patch("/api/v1/unidades/UNI-05/estado")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ estado: "MERMA", expected_version: 1 }),
    ]);

    const statuses = [u1.status, u2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const winner = u1.status === 200 ? u1 : u2;
    const loser = u1.status === 409 ? u1 : u2;
    assert.equal(winner.body.version, 2);
    assert.equal(loser.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(loser.body.entity, "UnidadStock");
    assert.equal(loser.body.expected_version, 1);
    assert.equal(loser.body.current_version, 2);
  });

  it("7. Batch offline mixto (POST /sync/batch): aplica operación con versión vigente y marca CONFLICT_RESOLVED la obsoleta", async () => {
    const rck02 = await request(app.getHttpServer())
      .get("/api/v1/racks/RCK-02")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);

    const batch = await request(app.getHttpServer())
      .post("/api/v1/sync/batch")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        operaciones: [
          {
            client_op_id: "OCC-BATCH-OK-01",
            tipo: "ASIGNAR_UNIDAD",
            client_timestamp: "2026-12-11T11:00:00.000Z",
            payload: {
              rack_id: "RCK-02",
              unidad_id: "UNI-06",
              expected_rack_version: rck02.body.version,
            },
          },
          {
            client_op_id: "OCC-BATCH-STALE-02",
            tipo: "ASIGNAR_UNIDAD",
            client_timestamp: "2026-12-11T11:01:00.000Z",
            payload: {
              rack_id: "RCK-02",
              unidad_id: "UNI-07",
              // Versión obsoleta: la op anterior ya incrementó RCK-02 en +1
              expected_rack_version: rck02.body.version,
            },
          },
        ],
      })
      .expect(201);

    assert.equal(batch.body.results[0].client_op_id, "OCC-BATCH-OK-01");
    assert.equal(batch.body.results[0].resultado, "APPLIED");
    assert.equal(batch.body.results[1].client_op_id, "OCC-BATCH-STALE-02");
    assert.equal(batch.body.results[1].resultado, "CONFLICT_RESOLVED");
    assert.match(batch.body.results[1].detalle, /concurrencia optimista/i);
  });
});
