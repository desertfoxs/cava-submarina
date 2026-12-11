import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import request from "supertest";
import { AppModule } from "../app.module";

describe("Cava Submarina API (SDD v1.1) — End-to-End Integration Suite", () => {
  let app: INestApplication;
  let adminToken = "";
  let operarioToken = "";
  let lecturaToken = "";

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

    const [adminRes, opRes, lecRes] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username: "admin", password: "admin123" })
        .expect(200),
      request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username: "msalgado", password: "operario123" })
        .expect(200),
      request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username: "auditor", password: "lectura123" })
        .expect(200),
    ]);

    adminToken = adminRes.body.access_token;
    operarioToken = opRes.body.access_token;
    lecturaToken = lecRes.body.access_token;
  });

  after(async () => {
    await app.close();
  });

  it("GET /api/v1/health es público y las rutas de negocio exigen autenticación (401)", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/health").expect(200);
    assert.equal(res.body.status, "ok");
    assert.equal(res.body.sdd_version, "1.1");

    await request(app.getHttpServer()).get("/api/v1/racks").expect(401);
    await request(app.getHttpServer()).get("/api/v1/auditoria").expect(401);
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ username: "admin", password: "clave_incorrecta" })
      .expect(401);
  });

  it("Seguridad RBAC y Gestión de Usuarios: LECTURA bloqueado en escritura, ADMIN crea y desactiva usuarios", async () => {
    // LECTURA puede consultar pero no mutar
    await request(app.getHttpServer())
      .get("/api/v1/racks")
      .set("Authorization", `Bearer ${lecturaToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/bodegas")
      .set("Authorization", `Bearer ${lecturaToken}`)
      .send({ nombre: "Bodega No Autorizada", region: "Mendoza", contacto: "x@x.test" })
      .expect(403);

    // OPERARIO no puede administrar usuarios
    await request(app.getHttpServer())
      .get("/api/v1/usuarios")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(403);

    // ADMIN no puede desactivarse a sí mismo
    await request(app.getHttpServer())
      .patch("/api/v1/usuarios/USR-01")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ activo: false })
      .expect(400);

    // ADMIN crea un nuevo operario
    const created = await request(app.getHttpServer())
      .post("/api/v1/usuarios")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        username: "jperez",
        codigo_operario: "OP-MUE-09",
        nombre_completo: "Juan Pérez",
        rol: "OPERARIO",
        password: "claveTemporal2026",
      })
      .expect(201);
    assert.equal(created.body.username, "jperez");
    assert.equal(created.body.activo, true);

    // El nuevo usuario puede iniciar sesión
    const loginNew = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ username: "jperez", password: "claveTemporal2026" })
      .expect(200);
    const newToken = loginNew.body.access_token;

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${newToken}`)
      .expect(200);

    // ADMIN lo desactiva por baja lógica -> su JWT queda revocado de inmediato (401)
    await request(app.getHttpServer())
      .patch(`/api/v1/usuarios/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ activo: false })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${newToken}`)
      .expect(401);
  });

  it("Módulo 4.1: alta de LoteIngreso genera UnidadStock con QR único y transiciona EN_DEPOSITO -> LISTO_INMERSION", async () => {
    const createRes = await request(app.getHttpServer())
      .post("/api/v1/lotes")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        vino_id: "VIN-01",
        remito: "REM-TEST-900",
        observaciones: "Lote verificado en muelle",
        // Intento de spoofing: el servidor debe sobrescribir con msalgado (OP-MUE-04)
        operario_id: "SUPLANTADOR-FALSO",
        marcar_listo_inmersion: false,
        unidades: [
          { tipo: "CAJA", cantidad_botellas: 6, cantidad_unidades: 2 },
          { tipo: "BOTELLA", cantidad_botellas: 1, cantidad_unidades: 1 },
        ],
      })
      .expect(201);

    assert.equal(createRes.body.unidades.length, 3);
    const primeraUnidad = createRes.body.unidades[0];
    assert.equal(primeraUnidad.estado, "EN_DEPOSITO");
    assert.match(primeraUnidad.codigo_qr, /^QR-/);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/unidades/${primeraUnidad.id}/estado`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        estado: "LISTO_INMERSION",
        detalle: "Aprobado para estiba",
      })
      .expect(200);

    assert.equal(patchRes.body.estado, "LISTO_INMERSION");
  });

  it("Módulo 4.2: semáforo de capacidad, anti-spoofing de operario, bloqueo de sobrellenado, sellado inmutable SUMERGIDO", async () => {
    // RACK-A01 (RCK-01) empieza con 24/36 bot. (67% VERDE)
    const rckInitial = await request(app.getHttpServer())
      .get("/api/v1/racks/RCK-01")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    assert.equal(rckInitial.body.ocupado, 24);
    assert.equal(rckInitial.body.semaforo, "VERDE");

    // Asignar UNI-03 (Caja x6) -> 30/36 (83% AMARILLO) y comprobar que operario_id viene del JWT
    const assign1 = await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-01/asignar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-03", operario_id: "SUPLANTADOR-FALSO" })
      .expect(201);
    assert.equal(assign1.body.rack.ocupado, 30);
    assert.equal(assign1.body.rack.semaforo, "AMARILLO");
    assert.equal(assign1.body.registro.operario_id, "OP-MUE-04 (Martín Salgado)");

    // Intentar asignar UNI-06 (Caja x12) cuando quedan 6 libres -> 400 Bad Request
    await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-01/asignar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-06" })
      .expect(400);

    // Asignar UNI-04 (Caja x6) -> 36/36 (100% ROJO, estado LLENO)
    const assign2 = await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-01/asignar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-04" })
      .expect(201);
    assert.equal(assign2.body.rack.ocupado, 36);
    assert.equal(assign2.body.rack.semaforo, "ROJO");
    assert.equal(assign2.body.rack.estado, "LLENO");

    // Desasignar UNI-04 antes de sellar -> vuelve a 30/36 y DISPONIBLE
    const unassign = await request(app.getHttpServer())
      .delete("/api/v1/racks/RCK-01/unidades/UNI-04")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    assert.equal(unassign.body.rack.ocupado, 30);
    assert.equal(unassign.body.rack.estado, "DISPONIBLE");

    // Sellar Inmersión de RCK-01 -> SUMERGIDO
    const seal = await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-01/sellar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ meses_crianza: 6 })
      .expect(201);
    assert.equal(seal.body.rack.estado, "SUMERGIDO");
    assert.equal(seal.body.unidades_selladas, 3);

    // Intentar modificar RCK-01 tras sellado -> 409 Conflict (Inmutable)
    await request(app.getHttpServer())
      .delete("/api/v1/racks/RCK-01/unidades/UNI-03")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(409);

    await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-01/asignar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-05" })
      .expect(409);
  });

  it("Módulo 4.3: Monitor de Cava, extracción definitiva/revisión, revinculación condicional y mantenimiento", async () => {
    const monitor = await request(app.getHttpServer())
      .get("/api/v1/cava/monitor")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    const hasB02 = monitor.body.some((m: { rack: { id: string } }) => m.rack.id === "RCK-04");
    assert.equal(hasB02, true);

    const extract = await request(app.getHttpServer())
      .post("/api/v1/cava/racks/RCK-04/extraer")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        estado_destino_rack: "DISPONIBLE",
        resultados_unidades: [
          { unidad_id: "UNI-21", estado_final: "EXTRAIDO", observacion: "Crianza óptima" },
          { unidad_id: "UNI-22", estado_final: "MERMA", observacion: "Rotura en izaje" },
        ],
      })
      .expect(201);

    assert.equal(extract.body.extraidas, 1);
    assert.equal(extract.body.en_revision, 0);
    assert.equal(extract.body.mermas, 1);
    assert.equal(extract.body.rack.estado, "DISPONIBLE");

    // Rehabilitar unidad EXTRAIDA para revisión y nueva inmersión (EXTRAIDO -> LISTO_INMERSION)
    const reenable = await request(app.getHttpServer())
      .patch("/api/v1/unidades/UNI-21/estado")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        estado: "LISTO_INMERSION",
        detalle: "Rehabilitada para segundo ciclo de crianza",
      })
      .expect(200);
    assert.equal(reenable.body.estado, "LISTO_INMERSION");

    // Extracción para REVISIÓN de RCK-01 con rack DISPONIBLE -> revincula las unidades en revisión a RCK-01
    const extractRevision = await request(app.getHttpServer())
      .post("/api/v1/cava/racks/RCK-01/extraer")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        tipo_extraccion: "REVISION",
        estado_destino_rack: "DISPONIBLE",
        resultados_unidades: [
          { unidad_id: "UNI-01", estado_final: "LISTO_INMERSION", observacion: "Cata intermedia OK" },
          { unidad_id: "UNI-02", estado_final: "LISTO_INMERSION", observacion: "Vuelve a inmersión" },
          { unidad_id: "UNI-03", estado_final: "EXTRAIDO", observacion: "Muestra comercial" },
        ],
      })
      .expect(201);

    assert.equal(extractRevision.body.en_revision, 2);
    assert.equal(extractRevision.body.revinculadas, 2);
    assert.equal(extractRevision.body.extraidas, 1);
    assert.equal(extractRevision.body.mermas, 0);

    const rck01After = await request(app.getHttpServer())
      .get("/api/v1/racks/RCK-01")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    assert.equal(rck01After.body.estado, "DISPONIBLE");
    assert.equal(rck01After.body.ocupado, 24);
    assert.equal(rck01After.body.unidades.length, 2);

    // Re-sellar RCK-01 y luego extraer en modo EN_MANTENIMIENTO -> debe DESVINCULAR
    await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-01/sellar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ meses_crianza: 6 })
      .expect(201);

    const extractMaint = await request(app.getHttpServer())
      .post("/api/v1/cava/racks/RCK-01/extraer")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        tipo_extraccion: "REVISION",
        estado_destino_rack: "EN_MANTENIMIENTO",
        resultados_unidades: [
          { unidad_id: "UNI-01", estado_final: "LISTO_INMERSION" },
          { unidad_id: "UNI-02", estado_final: "LISTO_INMERSION" },
        ],
      })
      .expect(201);

    assert.equal(extractMaint.body.en_revision, 2);
    assert.equal(extractMaint.body.revinculadas, 0);
    assert.equal(extractMaint.body.rack.estado, "EN_MANTENIMIENTO");

    const rck01Maint = await request(app.getHttpServer())
      .get("/api/v1/racks/RCK-01")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    assert.equal(rck01Maint.body.ocupado, 0);
    assert.equal(rck01Maint.body.unidades.length, 0);

    // Habilitar RCK-01 nuevamente desde EN_MANTENIMIENTO -> DISPONIBLE
    const enableRack = await request(app.getHttpServer())
      .patch("/api/v1/racks/RCK-01/estado")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        estado: "DISPONIBLE",
        detalle: "Limpieza e inspección estructural finalizada",
      })
      .expect(200);
    assert.equal(enableRack.body.estado, "DISPONIBLE");

    // Asignar UNI-01 a otro rack (RCK-04) y verificar 409 al intentar mantenimiento con carga
    const reassign = await request(app.getHttpServer())
      .post("/api/v1/racks/RCK-04/asignar")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-01" })
      .expect(201);
    assert.equal(reassign.body.rack.ocupado, 12);

    await request(app.getHttpServer())
      .patch("/api/v1/racks/RCK-04/estado")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ estado: "EN_MANTENIMIENTO" })
      .expect(409);
  });

  it("Offline-First: POST /api/v1/sync/batch aplica en orden de timestamp, idempotencia y filtro de auditoría por operario", async () => {
    const ops = [
      {
        client_op_id: "OFFLINE-OP-02",
        tipo: "SELLAR_INMERSION",
        client_timestamp: "2026-12-02T12:05:00.000Z",
        payload: { rack_id: "RCK-02", meses_crianza: 9 },
      },
      {
        client_op_id: "OFFLINE-OP-01",
        tipo: "ASIGNAR_UNIDAD",
        client_timestamp: "2026-12-02T12:01:00.000Z",
        payload: { rack_id: "RCK-02", unidad_id: "UNI-06" },
      },
    ];

    const firstSync = await request(app.getHttpServer())
      .post("/api/v1/sync/batch")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ operaciones: ops })
      .expect(201);

    assert.equal(firstSync.body.results[0].client_op_id, "OFFLINE-OP-01");
    assert.equal(firstSync.body.results[0].resultado, "APPLIED");
    assert.equal(firstSync.body.results[1].client_op_id, "OFFLINE-OP-02");
    assert.equal(firstSync.body.results[1].resultado, "APPLIED");

    const retrySync = await request(app.getHttpServer())
      .post("/api/v1/sync/batch")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ operaciones: ops })
      .expect(201);

    assert.equal(retrySync.body.results[0].resultado, "DUPLICATE_IGNORED");
    assert.equal(retrySync.body.results[1].resultado, "DUPLICATE_IGNORED");

    // Verificar auditoría filtrada por responsable real (msalgado / OP-MUE-04)
    const audit = await request(app.getHttpServer())
      .get("/api/v1/auditoria?operario_id=OP-MUE-04")
      .set("Authorization", `Bearer ${lecturaToken}`)
      .expect(200);
    assert.ok(audit.body.transiciones.length > 0);
    assert.ok(
      audit.body.transiciones.every((t: { operario_id: string }) =>
        t.operario_id.includes("OP-MUE-04")
      )
    );
  });

  it("ABM de Racks (Solo ADMIN): alta, modificación, bloqueos de capacidad/carga y baja lógica/reactivación", async () => {
    // OPERARIO y LECTURA reciben 403 en alta/edición de racks
    await request(app.getHttpServer())
      .post("/api/v1/racks")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ codigo_rack: "RACK-NO-01", nombre: "No autorizado", capacidad_maxima: 24 })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/api/v1/racks/RCK-01")
      .set("Authorization", `Bearer ${lecturaToken}`)
      .send({ nombre: "Intento Lectura" })
      .expect(403);

    // ADMIN crea un nuevo rack
    const created = await request(app.getHttpServer())
      .post("/api/v1/racks")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        codigo_rack: "RACK-C01",
        nombre: "Jaula Inox C01 — Estiba Sur",
        capacidad_maxima: 30,
      })
      .expect(201);
    assert.equal(created.body.codigo_rack, "RACK-C01");
    assert.equal(created.body.capacidad_maxima, 30);
    assert.equal(created.body.activo, true);

    // Código duplicado -> 409
    await request(app.getHttpServer())
      .post("/api/v1/racks")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        codigo_rack: "rack-c01",
        nombre: "Duplicado",
        capacidad_maxima: 24,
      })
      .expect(409);

    // ADMIN edita nombre y capacidad máxima
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/racks/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ nombre: "Jaula Inox C01 — Estiba Modificada", capacidad_maxima: 42 })
      .expect(200);
    assert.equal(updated.body.capacidad_maxima, 42);

    // No se puede bajar capacidad por debajo de ocupado ni dar de baja un rack con unidades (RCK-04 tiene 12 bot.)
    await request(app.getHttpServer())
      .patch("/api/v1/racks/RCK-04")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ capacidad_maxima: 6 })
      .expect(400);

    await request(app.getHttpServer())
      .patch("/api/v1/racks/RCK-04")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ activo: false })
      .expect(409);

    // No se puede editar ni dar de baja un rack SUMERGIDO (RCK-02 fue sellado en test offline)
    await request(app.getHttpServer())
      .patch("/api/v1/racks/RCK-02")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ nombre: "Intento en sumergido" })
      .expect(409);

    // Baja lógica del rack vacío RACK-C01
    const deactivated = await request(app.getHttpServer())
      .patch(`/api/v1/racks/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ activo: false })
      .expect(200);
    assert.equal(deactivated.body.activo, false);

    // Oculto en GET /api/v1/racks por defecto, visible para ADMIN con ?incluir_inactivos=true
    const activeOnly = await request(app.getHttpServer())
      .get("/api/v1/racks")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    assert.equal(
      activeOnly.body.some((r: { id: string }) => r.id === created.body.id),
      false
    );

    const withInactive = await request(app.getHttpServer())
      .get("/api/v1/racks?incluir_inactivos=true")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    assert.equal(
      withInactive.body.some((r: { id: string }) => r.id === created.body.id),
      true
    );

    // No permite asignar unidades a un rack dado de baja -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/racks/${created.body.id}/asignar`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ unidad_id: "UNI-05" })
      .expect(409);

    // Reactivar RACK-C01 -> vuelve a aparecer en activos
    const reactivated = await request(app.getHttpServer())
      .patch(`/api/v1/racks/${created.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ activo: true })
      .expect(200);
    assert.equal(reactivated.body.activo, true);
  });

  it("Concurrencia Optimista (OCC): versionado, 409 OPTIMISTIC_LOCK_CONFLICT con versión obsoleta, If-Match y sync offline", async () => {
    // 1. Crear rack de prueba -> arranca en version = 1
    const created = await request(app.getHttpServer())
      .post("/api/v1/racks")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        codigo_rack: "RACK-OCC-01",
        nombre: "Jaula OCC — Concurrencia",
        capacidad_maxima: 36,
      })
      .expect(201);
    const rackId = created.body.id as string;
    assert.equal(created.body.version, 1);

    // 2. Operario A asigna UNI-05 con expected_version = 1 -> OK, sube a version = 2
    const assignOk = await request(app.getHttpServer())
      .post(`/api/v1/racks/${rackId}/asignar`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-05", expected_version: 1 })
      .expect(201);
    assert.equal(assignOk.body.rack.version, 2);

    // 3. Operario B intenta asignar UNI-07 con versión obsoleta (1) -> 409 OPTIMISTIC_LOCK_CONFLICT
    const conflictAssign = await request(app.getHttpServer())
      .post(`/api/v1/racks/${rackId}/asignar`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ unidad_id: "UNI-07", expected_version: 1 })
      .expect(409);
    assert.equal(conflictAssign.body.code, "OPTIMISTIC_LOCK_CONFLICT");
    assert.equal(conflictAssign.body.expected_version, 1);
    assert.equal(conflictAssign.body.current_version, 2);

    // 4. ADMIN prueba header HTTP If-Match obsoleto ("1") -> 409; luego If-Match válido ("2") -> 200 (version = 3)
    await request(app.getHttpServer())
      .patch(`/api/v1/racks/${rackId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .set("If-Match", '"1"')
      .send({ nombre: "Nombre obsoleto" })
      .expect(409);

    const patchWithIfMatch = await request(app.getHttpServer())
      .patch(`/api/v1/racks/${rackId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .set("If-Match", 'W/"2"')
      .send({ nombre: "Jaula OCC — Actualizada" })
      .expect(200);
    assert.equal(patchWithIfMatch.body.version, 3);

    // 5. Conflicto optimista en UnidadStock (PATCH /unidades/:id/estado)
    const unidadesRes = await request(app.getHttpServer())
      .get("/api/v1/unidades?codigo_qr=QR-ZUC-22-B01-008")
      .set("Authorization", `Bearer ${operarioToken}`)
      .expect(200);
    const uni8 = unidadesRes.body[0];
    assert.equal(uni8.version, 1);

    await request(app.getHttpServer())
      .patch(`/api/v1/unidades/${uni8.id}/estado`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ estado: "EN_DEPOSITO", expected_version: 99 })
      .expect(409);

    const uniUpd = await request(app.getHttpServer())
      .patch(`/api/v1/unidades/${uni8.id}/estado`)
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({ estado: "EN_DEPOSITO", expected_version: 1 })
      .expect(200);
    assert.equal(uniUpd.body.version, 2);

    // 6. Conflicto optimista en POST /api/v1/sync/batch con expected_rack_version obsoleta -> CONFLICT_RESOLVED
    const syncRes = await request(app.getHttpServer())
      .post("/api/v1/sync/batch")
      .set("Authorization", `Bearer ${operarioToken}`)
      .send({
        operaciones: [
          {
            client_op_id: "OFFLINE-OCC-STALE-01",
            tipo: "SELLAR_INMERSION",
            client_timestamp: "2026-12-11T10:00:00.000Z",
            payload: {
              rack_id: rackId,
              meses_crianza: 6,
              expected_rack_version: 1,
            },
          },
        ],
      })
      .expect(201);
    assert.equal(syncRes.body.results[0].resultado, "CONFLICT_RESOLVED");
    assert.match(syncRes.body.results[0].detalle, /concurrencia optimista/i);
  });
});
