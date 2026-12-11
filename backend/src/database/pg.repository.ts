import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from "@nestjs/common";
import { Pool, PoolClient } from "pg";
import type {
  AuditoriaTransicion,
  Bodega,
  CatalogoVino,
  EstadoRackSubmarino,
  EstadoUnidadStock,
  LoteIngreso,
  RackSubmarino,
  RegistroInmersion,
  RolUsuarioSistema,
  SyncOperacionInput,
  SyncOperacionResult,
  SyncResultado,
  UnidadStock,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../domain/entities";
import type {
  AuditEntryInput,
  CavaRepository,
  CavaTxStore,
  RackLoadedUnitRow,
  RackUpdatePatch,
  UnidadFilters,
  UpdateUserPatch,
} from "./repository.interface";

type Queryable = Pool | PoolClient;

/**
 * Ejecutor de operaciones atómicas sobre PostgreSQL 16 (Pool o PoolClient transaccional).
 * - Sin bloqueos pesimistas FOR UPDATE (100% Concurrencia Optimista CAS sobre version).
 * - Sin patrón N+1: listActiveLoadedItemsByRackIds trae todos los racks en 1 sola consulta.
 */
class PgTxStore implements CavaTxStore {
  constructor(private readonly db: Queryable) {}

  private mapVino(row: Record<string, unknown>): CatalogoVino {
    return {
      id: String(row.id),
      bodega_id: String(row.bodega_id),
      etiqueta: String(row.etiqueta),
      varietal: String(row.varietal),
      añada: Number(row.anada),
      volumen_ml: Number(row.volumen_ml),
    };
  }

  private mapRack(row: Record<string, unknown>): RackSubmarino {
    return {
      id: String(row.id),
      codigo_rack: String(row.codigo_rack),
      nombre: String(row.nombre),
      capacidad_maxima: Number(row.capacidad_maxima),
      estado: row.estado as EstadoRackSubmarino,
      activo: row.activo !== false,
      desactivado_en: row.desactivado_en
        ? new Date(String(row.desactivado_en)).toISOString()
        : null,
      version: Number(row.version ?? 1),
    };
  }

  private mapUnidad(row: Record<string, unknown>): UnidadStock {
    return {
      id: String(row.id),
      lote_id: String(row.lote_id),
      codigo_qr: String(row.codigo_qr),
      tipo: row.tipo as UnidadStock["tipo"],
      cantidad_botellas: Number(row.cantidad_botellas),
      estado: row.estado as EstadoUnidadStock,
      version: Number(row.version ?? 1),
    };
  }

  private mapRegistro(row: Record<string, unknown>): RegistroInmersion {
    return {
      id: String(row.id),
      unidad_id: String(row.unidad_id),
      rack_id: String(row.rack_id),
      fecha_inmersion: new Date(String(row.fecha_inmersion)).toISOString(),
      fecha_extraccion_estimada: new Date(String(row.fecha_extraccion_estimada)).toISOString(),
      fecha_extraccion_real: row.fecha_extraccion_real
        ? new Date(String(row.fecha_extraccion_real)).toISOString()
        : null,
      operario_id: String(row.operario_id),
      anulado_en: row.anulado_en ? new Date(String(row.anulado_en)).toISOString() : null,
    };
  }

  private mapPublicUser(row: Record<string, unknown>): UsuarioSistemaPublico {
    return {
      id: String(row.id),
      codigo_operario: String(row.codigo_operario),
      username: String(row.username),
      external_subject_id: row.external_subject_id ? String(row.external_subject_id) : null,
      nombre_completo: String(row.nombre_completo),
      rol: String(row.rol) as RolUsuarioSistema,
      activo: Boolean(row.activo),
      debe_cambiar_password: Boolean(row.debe_cambiar_password),
      ultimo_acceso: row.ultimo_acceso ? new Date(String(row.ultimo_acceso)).toISOString() : null,
      desactivado_en: row.desactivado_en ? new Date(String(row.desactivado_en)).toISOString() : null,
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  // ---- Bodega / CatalogoVino / LoteIngreso ----
  async listBodegas(): Promise<Bodega[]> {
    const { rows } = await this.db.query(
      "SELECT id, nombre, region, contacto FROM bodega ORDER BY id"
    );
    return rows as Bodega[];
  }

  async findBodegaById(id: string): Promise<Bodega | null> {
    const { rows } = await this.db.query(
      "SELECT id, nombre, region, contacto FROM bodega WHERE id = $1",
      [id]
    );
    return rows.length > 0 ? (rows[0] as Bodega) : null;
  }

  async findBodegaByNombre(nombre: string): Promise<Bodega | null> {
    const { rows } = await this.db.query(
      "SELECT id, nombre, region, contacto FROM bodega WHERE LOWER(nombre) = LOWER($1)",
      [nombre.trim()]
    );
    return rows.length > 0 ? (rows[0] as Bodega) : null;
  }

  async insertBodega(bodega: Bodega): Promise<Bodega> {
    try {
      const { rows } = await this.db.query(
        `INSERT INTO bodega (id, nombre, region, contacto)
         VALUES ($1, $2, $3, $4)
         RETURNING id, nombre, region, contacto`,
        [bodega.id, bodega.nombre, bodega.region, bodega.contacto]
      );
      return rows[0] as Bodega;
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException(`Ya existe una bodega llamada "${bodega.nombre}".`);
      }
      throw err;
    }
  }

  async listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]> {
    const { rows } = bodegaId
      ? await this.db.query("SELECT * FROM catalogo_vino WHERE bodega_id = $1 ORDER BY id", [
          bodegaId,
        ])
      : await this.db.query("SELECT * FROM catalogo_vino ORDER BY id");
    return rows.map((r) => this.mapVino(r));
  }

  async findCatalogoVinoById(id: string): Promise<CatalogoVino | null> {
    const { rows } = await this.db.query("SELECT * FROM catalogo_vino WHERE id = $1", [id]);
    return rows.length > 0 ? this.mapVino(rows[0]) : null;
  }

  async insertCatalogoVino(vino: CatalogoVino): Promise<CatalogoVino> {
    try {
      const { rows } = await this.db.query(
        `INSERT INTO catalogo_vino (id, bodega_id, etiqueta, varietal, anada, volumen_ml)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [vino.id, vino.bodega_id, vino.etiqueta, vino.varietal, vino.añada, vino.volumen_ml]
      );
      return this.mapVino(rows[0]);
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      if (code === "23503") {
        throw new NotFoundException(`Bodega ${vino.bodega_id} no encontrada.`);
      }
      if (code === "23505") {
        throw new ConflictException("Ya existe esa ficha de vino en el catálogo.");
      }
      throw err;
    }
  }

  async listLotes(): Promise<LoteIngreso[]> {
    const { rows } = await this.db.query(
      "SELECT id, vino_id, fecha_ingreso, remito, observaciones FROM lote_ingreso ORDER BY fecha_ingreso DESC"
    );
    return rows.map((r) => ({
      id: String(r.id),
      vino_id: String(r.vino_id),
      fecha_ingreso: new Date(String(r.fecha_ingreso)).toISOString(),
      remito: String(r.remito),
      observaciones: String(r.observaciones),
    }));
  }

  async insertLote(lote: LoteIngreso): Promise<LoteIngreso> {
    const { rows } = await this.db.query(
      `INSERT INTO lote_ingreso (id, vino_id, fecha_ingreso, remito, observaciones)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, vino_id, fecha_ingreso, remito, observaciones`,
      [lote.id, lote.vino_id, lote.fecha_ingreso, lote.remito, lote.observaciones]
    );
    return {
      id: String(rows[0].id),
      vino_id: String(rows[0].vino_id),
      fecha_ingreso: new Date(String(rows[0].fecha_ingreso)).toISOString(),
      remito: String(rows[0].remito),
      observaciones: String(rows[0].observaciones),
    };
  }

  // ---- UnidadStock ----
  async listUnidades(filters?: UnidadFilters): Promise<UnidadStock[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters?.tipo) {
      params.push(filters.tipo);
      clauses.push(`u.tipo = $${params.length}`);
    }
    if (filters?.estado) {
      params.push(filters.estado);
      clauses.push(`u.estado = $${params.length}`);
    }
    if (filters?.codigo_qr) {
      params.push(filters.codigo_qr.toUpperCase());
      clauses.push(`UPPER(u.codigo_qr) = $${params.length}`);
    }
    if (filters?.bodega_id) {
      params.push(filters.bodega_id);
      clauses.push(`cv.bodega_id = $${params.length}`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const { rows } = await this.db.query(
      `SELECT u.id, u.lote_id, u.codigo_qr, u.tipo, u.cantidad_botellas, u.estado, u.version
         FROM unidad_stock u
         JOIN lote_ingreso l ON l.id = u.lote_id
         JOIN catalogo_vino cv ON cv.id = l.vino_id
         ${where}
        ORDER BY u.id`,
      params
    );
    return rows.map((r) => this.mapUnidad(r));
  }

  async findUnidadById(id: string): Promise<UnidadStock | null> {
    const { rows } = await this.db.query(
      "SELECT id, lote_id, codigo_qr, tipo, cantidad_botellas, estado, version FROM unidad_stock WHERE id = $1",
      [id]
    );
    return rows.length > 0 ? this.mapUnidad(rows[0]) : null;
  }

  async insertUnidades(unidades: UnidadStock[]): Promise<UnidadStock[]> {
    const created: UnidadStock[] = [];
    for (const u of unidades) {
      const { rows } = await this.db.query(
        `INSERT INTO unidad_stock (id, lote_id, codigo_qr, tipo, cantidad_botellas, estado)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, lote_id, codigo_qr, tipo, cantidad_botellas, estado, version`,
        [u.id, u.lote_id, u.codigo_qr, u.tipo, u.cantidad_botellas, u.estado]
      );
      created.push(this.mapUnidad(rows[0]));
    }
    return created;
  }

  async updateUnidadEstadoCAS(
    id: string,
    nuevoEstado: EstadoUnidadStock,
    expectedVersion: number
  ): Promise<UnidadStock | null> {
    const { rows } = await this.db.query(
      `UPDATE unidad_stock
          SET estado = $2, version = version + 1, updated_at = NOW()
        WHERE id = $1 AND version = $3
       RETURNING id, lote_id, codigo_qr, tipo, cantidad_botellas, estado, version`,
      [id, nuevoEstado, expectedVersion]
    );
    return rows.length > 0 ? this.mapUnidad(rows[0]) : null;
  }

  async bulkUpdateUnidadesEstado(
    unitIds: string[],
    nuevoEstado: EstadoUnidadStock
  ): Promise<void> {
    if (unitIds.length === 0) return;
    await this.db.query(
      `UPDATE unidad_stock
          SET estado = $2, version = version + 1, updated_at = NOW()
        WHERE id = ANY($1::varchar[])`,
      [unitIds, nuevoEstado]
    );
  }

  // ---- RackSubmarino ----
  async listRacks(includeInactive = false): Promise<RackSubmarino[]> {
    const { rows } = includeInactive
      ? await this.db.query(
          "SELECT id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en, version FROM rack_submarino ORDER BY codigo_rack"
        )
      : await this.db.query(
          "SELECT id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en, version FROM rack_submarino WHERE activo = TRUE ORDER BY codigo_rack"
        );
    return rows.map((r) => this.mapRack(r));
  }

  async findRackById(id: string): Promise<RackSubmarino | null> {
    const { rows } = await this.db.query(
      "SELECT id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en, version FROM rack_submarino WHERE id = $1",
      [id]
    );
    return rows.length > 0 ? this.mapRack(rows[0]) : null;
  }

  async findRackByCodigo(codigoRack: string): Promise<RackSubmarino | null> {
    const { rows } = await this.db.query(
      "SELECT id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en, version FROM rack_submarino WHERE UPPER(codigo_rack) = UPPER($1)",
      [codigoRack.trim()]
    );
    return rows.length > 0 ? this.mapRack(rows[0]) : null;
  }

  async insertRack(rack: RackSubmarino): Promise<RackSubmarino> {
    try {
      const { rows } = await this.db.query(
        `INSERT INTO rack_submarino (id, codigo_rack, nombre, capacidad_maxima, estado, activo)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en, version`,
        [rack.id, rack.codigo_rack, rack.nombre, rack.capacidad_maxima, rack.estado]
      );
      return this.mapRack(rows[0]);
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException(`Ya existe un rack con código "${rack.codigo_rack}".`);
      }
      throw err;
    }
  }

  async updateRackCAS(
    id: string,
    expectedVersion: number,
    patch: RackUpdatePatch
  ): Promise<RackSubmarino | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (patch.codigo_rack !== undefined) {
      params.push(patch.codigo_rack);
      sets.push(`codigo_rack = $${params.length}`);
    }
    if (patch.nombre !== undefined) {
      params.push(patch.nombre);
      sets.push(`nombre = $${params.length}`);
    }
    if (patch.capacidad_maxima !== undefined) {
      params.push(patch.capacidad_maxima);
      sets.push(`capacidad_maxima = $${params.length}`);
    }
    if (patch.estado !== undefined) {
      params.push(patch.estado);
      sets.push(`estado = $${params.length}`);
    }
    if (patch.activo !== undefined) {
      params.push(patch.activo);
      sets.push(`activo = $${params.length}`);
    }
    if (patch.desactivado_en !== undefined) {
      params.push(patch.desactivado_en);
      sets.push(`desactivado_en = $${params.length}`);
    }

    params.push(id);
    const idIdx = params.length;
    params.push(expectedVersion);
    const verIdx = params.length;

    const setClause =
      sets.length > 0
        ? `${sets.join(", ")}, version = version + 1, updated_at = NOW()`
        : "version = version + 1, updated_at = NOW()";

    try {
      const { rows } = await this.db.query(
        `UPDATE rack_submarino
            SET ${setClause}
          WHERE id = $${idIdx} AND version = $${verIdx}
         RETURNING id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en, version`,
        params
      );
      return rows.length > 0 ? this.mapRack(rows[0]) : null;
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException("Ya existe otro rack con ese código.");
      }
      throw err;
    }
  }

  async syncRackStatusSilent(id: string, estado: EstadoRackSubmarino): Promise<void> {
    await this.db.query("UPDATE rack_submarino SET estado = $2 WHERE id = $1", [id, estado]);
  }

  // ---- RegistroInmersion (sin N+1) ----
  async listActiveLoadedItemsByRackIds(
    rackIds: string[]
  ): Promise<Map<string, RackLoadedUnitRow[]>> {
    const result = new Map<string, RackLoadedUnitRow[]>();
    for (const id of rackIds) result.set(id, []);
    if (rackIds.length === 0) return result;

    const { rows } = await this.db.query(
      `SELECT
          ri.id AS reg_id, ri.unidad_id, ri.rack_id, ri.fecha_inmersion,
          ri.fecha_extraccion_estimada, ri.fecha_extraccion_real, ri.operario_id, ri.anulado_en,
          u.lote_id, u.codigo_qr, u.tipo, u.cantidad_botellas, u.estado AS unidad_estado, u.version AS unidad_version,
          cv.id AS vino_id, cv.bodega_id, cv.etiqueta, cv.varietal, cv.anada, cv.volumen_ml
        FROM registro_inmersion ri
        JOIN unidad_stock u ON u.id = ri.unidad_id
        JOIN lote_ingreso l ON l.id = u.lote_id
        JOIN catalogo_vino cv ON cv.id = l.vino_id
       WHERE ri.rack_id = ANY($1::varchar[])
         AND ri.anulado_en IS NULL
         AND ri.fecha_extraccion_real IS NULL
       ORDER BY ri.fecha_inmersion ASC`,
      [rackIds]
    );

    for (const row of rows) {
      const rackId = String(row.rack_id);
      result.get(rackId)?.push({
        unidad: {
          id: String(row.unidad_id),
          lote_id: String(row.lote_id),
          codigo_qr: String(row.codigo_qr),
          tipo: row.tipo,
          cantidad_botellas: Number(row.cantidad_botellas),
          estado: row.unidad_estado,
          version: Number(row.unidad_version ?? 1),
        } as UnidadStock,
        registro: this.mapRegistro({
          id: row.reg_id,
          unidad_id: row.unidad_id,
          rack_id: row.rack_id,
          fecha_inmersion: row.fecha_inmersion,
          fecha_extraccion_estimada: row.fecha_extraccion_estimada,
          fecha_extraccion_real: row.fecha_extraccion_real,
          operario_id: row.operario_id,
          anulado_en: row.anulado_en,
        }),
        vino: this.mapVino({
          id: row.vino_id,
          bodega_id: row.bodega_id,
          etiqueta: row.etiqueta,
          varietal: row.varietal,
          anada: row.anada,
          volumen_ml: row.volumen_ml,
        }),
      });
    }

    return result;
  }

  async findActiveRegistroByUnidadId(unidadId: string): Promise<RegistroInmersion | null> {
    const { rows } = await this.db.query(
      `SELECT * FROM registro_inmersion
        WHERE unidad_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL
        LIMIT 1`,
      [unidadId]
    );
    return rows.length > 0 ? this.mapRegistro(rows[0]) : null;
  }

  async listActiveRegistrosByRackId(rackId: string): Promise<RegistroInmersion[]> {
    const { rows } = await this.db.query(
      `SELECT * FROM registro_inmersion
        WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL
        ORDER BY fecha_inmersion ASC`,
      [rackId]
    );
    return rows.map((r) => this.mapRegistro(r));
  }

  async listRegistrosNoAnulados(): Promise<RegistroInmersion[]> {
    const { rows } = await this.db.query(
      "SELECT * FROM registro_inmersion WHERE anulado_en IS NULL ORDER BY created_at"
    );
    return rows.map((r) => this.mapRegistro(r));
  }

  async insertRegistroInmersion(registro: RegistroInmersion): Promise<RegistroInmersion> {
    try {
      const { rows } = await this.db.query(
        `INSERT INTO registro_inmersion
          (id, unidad_id, rack_id, fecha_inmersion, fecha_extraccion_estimada, fecha_extraccion_real, operario_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          registro.id,
          registro.unidad_id,
          registro.rack_id,
          registro.fecha_inmersion,
          registro.fecha_extraccion_estimada,
          registro.fecha_extraccion_real,
          registro.operario_id,
        ]
      );
      return this.mapRegistro(rows[0]);
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === "23505") {
        throw new ConflictException(`La unidad ${registro.unidad_id} ya tiene una asignación activa.`);
      }
      if (pgErr.code === "23514") {
        const msg = pgErr.message ?? "Capacidad o estado de rack inválido.";
        if (msg.includes("SUMERGIDO") || msg.includes("EN_MANTENIMIENTO") || msg.includes("baja")) {
          throw new ConflictException(msg);
        }
        throw new BadRequestException(msg);
      }
      throw err;
    }
  }

  async annulActiveRegistro(
    rackId: string,
    unidadId: string
  ): Promise<RegistroInmersion | null> {
    try {
      const { rows } = await this.db.query(
        `UPDATE registro_inmersion
            SET anulado_en = NOW()
          WHERE rack_id = $1 AND unidad_id = $2
            AND anulado_en IS NULL AND fecha_extraccion_real IS NULL
          RETURNING *`,
        [rackId, unidadId]
      );
      return rows.length > 0 ? this.mapRegistro(rows[0]) : null;
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === "23514") {
        throw new ConflictException(
          pgErr.message ?? `El rack ${rackId} está sellado y no admite modificaciones.`
        );
      }
      throw err;
    }
  }

  async updateActiveRegistrosForSeal(
    rackId: string,
    fechaInmersion: string,
    fechaExtraccionEstimada: string,
    operarioId: string
  ): Promise<void> {
    await this.db.query(
      `UPDATE registro_inmersion
          SET fecha_inmersion = $2, fecha_extraccion_estimada = $3, operario_id = $4
        WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL`,
      [rackId, fechaInmersion, fechaExtraccionEstimada, operarioId]
    );
  }

  async closeActiveRegistrosExtraction(
    rackId: string,
    fechaExtraccionReal: string
  ): Promise<void> {
    await this.db.query(
      `UPDATE registro_inmersion
          SET fecha_extraccion_real = $2
        WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL`,
      [rackId, fechaExtraccionReal]
    );
  }

  // ---- Sync & Auditoría ----
  async findProcessedSyncOp(clientOpId: string): Promise<SyncOperacionResult | null> {
    const { rows } = await this.db.query(
      "SELECT client_op_id, resultado, detalle, server_timestamp FROM sync_operacion_procesada WHERE client_op_id = $1",
      [clientOpId]
    );
    if (rows.length === 0) return null;
    return {
      client_op_id: String(rows[0].client_op_id),
      resultado: String(rows[0].resultado) as SyncResultado,
      detalle: String(rows[0].detalle),
      server_timestamp: new Date(String(rows[0].server_timestamp)).toISOString(),
    };
  }

  async saveProcessedSyncOp(
    op: SyncOperacionInput,
    result: SyncOperacionResult
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO sync_operacion_procesada
        (client_op_id, tipo, entidad_id, client_timestamp, server_timestamp, resultado, detalle)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (client_op_id) DO NOTHING`,
      [
        op.client_op_id,
        op.tipo,
        op.payload.unidad_id ?? op.payload.rack_id,
        op.client_timestamp,
        result.server_timestamp,
        result.resultado,
        result.detalle,
      ]
    );
  }

  async appendAudit(entry: AuditEntryInput): Promise<void> {
    // En PostgreSQL, unidad_stock, rack_submarino y usuario_sistema ya son auditadas por triggers SQL.
    // Solo insertamos auditoría explícita para eventos adicionales (ej. registro_inmersion).
    if (
      entry.entidad === "unidad_stock" ||
      entry.entidad === "rack_submarino" ||
      entry.entidad === "usuario_sistema"
    ) {
      return;
    }
    await this.db.query(
      `INSERT INTO auditoria_transicion_estado
        (entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        entry.entidad,
        entry.entidad_id,
        entry.estado_anterior,
        entry.estado_nuevo,
        entry.operario_id,
        entry.detalle,
      ]
    );
  }

  async getAuditoria(
    limit = 50,
    operarioId?: string
  ): Promise<{
    transiciones: AuditoriaTransicion[];
    registros: RegistroInmersion[];
  }> {
    const filter = operarioId?.trim();
    const [audRes, regRes] = filter
      ? await Promise.all([
          this.db.query(
            `SELECT id, entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle, created_at
               FROM auditoria_transicion_estado
              WHERE operario_id ILIKE $1
              ORDER BY created_at DESC LIMIT $2`,
            [`%${filter}%`, limit]
          ),
          this.db.query(
            `SELECT * FROM registro_inmersion
              WHERE operario_id ILIKE $1
              ORDER BY created_at DESC LIMIT $2`,
            [`%${filter}%`, limit]
          ),
        ])
      : await Promise.all([
          this.db.query(
            "SELECT id, entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle, created_at FROM auditoria_transicion_estado ORDER BY created_at DESC LIMIT $1",
            [limit]
          ),
          this.db.query("SELECT * FROM registro_inmersion ORDER BY created_at DESC LIMIT $1", [
            limit,
          ]),
        ]);

    return {
      transiciones: audRes.rows.map((r) => ({
        id: Number(r.id),
        entidad: String(r.entidad),
        entidad_id: String(r.entidad_id),
        estado_anterior: r.estado_anterior ? String(r.estado_anterior) : null,
        estado_nuevo: String(r.estado_nuevo),
        operario_id: String(r.operario_id),
        detalle: String(r.detalle),
        created_at: new Date(String(r.created_at)).toISOString(),
      })),
      registros: regRes.rows.map((r) => this.mapRegistro(r)),
    };
  }

  // ---- Usuarios ----
  async listUsers(): Promise<UsuarioSistemaPublico[]> {
    const { rows } = await this.db.query(
      `SELECT id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
              debe_cambiar_password, ultimo_acceso, desactivado_en, created_at
         FROM usuario_sistema
        ORDER BY created_at ASC`
    );
    return rows.map((r) => this.mapPublicUser(r));
  }

  async findUserById(id: string): Promise<UsuarioSistemaPublico | null> {
    const { rows } = await this.db.query(
      `SELECT id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
              debe_cambiar_password, ultimo_acceso, desactivado_en, created_at
         FROM usuario_sistema
        WHERE id = $1`,
      [id]
    );
    return rows.length > 0 ? this.mapPublicUser(rows[0]) : null;
  }

  async findUserByUsername(username: string): Promise<UsuarioSistemaRecord | null> {
    const { rows } = await this.db.query(
      `SELECT id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
              debe_cambiar_password, ultimo_acceso, desactivado_en, created_at, password_hash
         FROM usuario_sistema
        WHERE username = $1`,
      [username.trim().toLowerCase()]
    );
    if (rows.length === 0) return null;
    return {
      ...this.mapPublicUser(rows[0]),
      password_hash: String(rows[0].password_hash),
    };
  }

  async insertUser(user: UsuarioSistemaRecord): Promise<UsuarioSistemaPublico> {
    try {
      const { rows } = await this.db.query(
        `INSERT INTO usuario_sistema
           (id, codigo_operario, username, external_subject_id, nombre_completo, rol, password_hash, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
         RETURNING id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
                   debe_cambiar_password, ultimo_acceso, desactivado_en, created_at`,
        [
          user.id,
          user.codigo_operario,
          user.username,
          user.external_subject_id,
          user.nombre_completo,
          user.rol,
          user.password_hash,
        ]
      );
      return this.mapPublicUser(rows[0]);
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException("Ya existe un usuario con ese username, código o subject.");
      }
      throw err;
    }
  }

  async updateUserFields(
    userId: string,
    patch: UpdateUserPatch
  ): Promise<UsuarioSistemaPublico> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (patch.nombre_completo !== undefined) {
      params.push(patch.nombre_completo);
      sets.push(`nombre_completo = $${params.length}`);
    }
    if (patch.rol !== undefined) {
      params.push(patch.rol);
      sets.push(`rol = $${params.length}`);
    }
    if (patch.activo !== undefined) {
      params.push(patch.activo);
      sets.push(`activo = $${params.length}`);
    }
    if (patch.desactivado_en !== undefined) {
      params.push(patch.desactivado_en);
      sets.push(`desactivado_en = $${params.length}`);
    }
    if (patch.password_hash !== undefined) {
      params.push(patch.password_hash);
      sets.push(`password_hash = $${params.length}`);
    }
    if (patch.debe_cambiar_password !== undefined) {
      params.push(patch.debe_cambiar_password);
      sets.push(`debe_cambiar_password = $${params.length}`);
    }
    if (patch.external_subject_id !== undefined) {
      params.push(patch.external_subject_id);
      sets.push(`external_subject_id = $${params.length}`);
    }

    if (sets.length === 0) {
      const existing = await this.findUserById(userId);
      if (!existing) throw new NotFoundException(`Usuario ${userId} no encontrado.`);
      return existing;
    }

    params.push(userId);
    const { rows } = await this.db.query(
      `UPDATE usuario_sistema
          SET ${sets.join(", ")}, updated_at = NOW()
        WHERE id = $${params.length}
       RETURNING id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
                 debe_cambiar_password, ultimo_acceso, desactivado_en, created_at`,
      params
    );
    if (rows.length === 0) {
      throw new NotFoundException(`Usuario ${userId} no encontrado.`);
    }
    return this.mapPublicUser(rows[0]);
  }

  async recordUserLogin(userId: string): Promise<UsuarioSistemaPublico> {
    const { rows } = await this.db.query(
      `UPDATE usuario_sistema
          SET ultimo_acceso = NOW()
        WHERE id = $1
       RETURNING id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
                 debe_cambiar_password, ultimo_acceso, desactivado_en, created_at`,
      [userId]
    );
    if (rows.length === 0) {
      throw new NotFoundException(`Usuario ${userId} no encontrado.`);
    }
    return this.mapPublicUser(rows[0]);
  }
}

@Injectable()
export class PgRepository extends PgTxStore implements CavaRepository, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    const pool = new Pool({ connectionString });
    super(pool);
    this.pool = pool;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async runInTransaction<T>(
    operarioId: string,
    work: (tx: CavaTxStore) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.operario_id', $1, true)", [operarioId]);
      const result = await work(new PgTxStore(client));
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}
