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
  CavaMonitorItem,
  EstadoUnidadStock,
  LoteIngreso,
  RackConCapacidad,
  RackSubmarino,
  RegistroInmersion,
  RolUsuarioSistema,
  SistemaSnapshot,
  SyncOperacionInput,
  SyncOperacionResult,
  UnidadStock,
  UsuarioSistemaPublico,
  UsuarioSistemaRecord,
} from "../domain/entities";
import {
  addMonthsIso,
  canTransitionUnidadEstado,
  computeSemaforoCapacidad,
} from "../domain/state-machine";
import type {
  AssignUnidadInput,
  CavaRepository,
  CreateBodegaInput,
  CreateCatalogoVinoInput,
  CreateLoteConUnidadesInput,
  CreateRackInput,
  CreateUserInput,
  ExtractRackInput,
  SealRackInput,
  UnidadFilters,
  UpdateRackInput,
  UpdateUserInput,
} from "./repository.interface";

@Injectable()
export class PgRepository implements CavaRepository, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  private async withTransaction<T>(
    operarioId: string,
    work: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.operario_id', $1, true)", [operarioId]);
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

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

  async listBodegas(): Promise<Bodega[]> {
    const { rows } = await this.pool.query(
      "SELECT id, nombre, region, contacto FROM bodega ORDER BY id"
    );
    return rows as Bodega[];
  }

  async createBodega(input: CreateBodegaInput): Promise<Bodega> {
    const id = `BOD-${Date.now().toString(36).toUpperCase()}`;
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO bodega (id, nombre, region, contacto)
         VALUES ($1, $2, $3, $4)
         RETURNING id, nombre, region, contacto`,
        [id, input.nombre.trim(), input.region.trim(), input.contacto.trim()]
      );
      return rows[0] as Bodega;
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException(`Ya existe una bodega llamada "${input.nombre}".`);
      }
      throw err;
    }
  }

  async listCatalogoVinos(bodegaId?: string): Promise<CatalogoVino[]> {
    const { rows } = bodegaId
      ? await this.pool.query(
          "SELECT id, bodega_id, etiqueta, varietal, anada, volumen_ml FROM catalogo_vino WHERE bodega_id = $1 ORDER BY id",
          [bodegaId]
        )
      : await this.pool.query(
          "SELECT id, bodega_id, etiqueta, varietal, anada, volumen_ml FROM catalogo_vino ORDER BY id"
        );
    return rows.map((r) => this.mapVino(r));
  }

  async createCatalogoVino(input: CreateCatalogoVinoInput): Promise<CatalogoVino> {
    const id = `VIN-${Date.now().toString(36).toUpperCase()}`;
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO catalogo_vino (id, bodega_id, etiqueta, varietal, anada, volumen_ml)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, bodega_id, etiqueta, varietal, anada, volumen_ml`,
        [id, input.bodega_id, input.etiqueta.trim(), input.varietal.trim(), input.añada, input.volumen_ml]
      );
      return this.mapVino(rows[0]);
    } catch (err: unknown) {
      const pgCode = (err as { code?: string }).code;
      if (pgCode === "23503") throw new NotFoundException(`Bodega ${input.bodega_id} no encontrada.`);
      if (pgCode === "23505") throw new ConflictException("Ya existe esa ficha de vino en la bodega.");
      throw err;
    }
  }

  async listLotes(): Promise<LoteIngreso[]> {
    const { rows } = await this.pool.query(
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

  async createLoteConUnidades(
    input: CreateLoteConUnidadesInput
  ): Promise<{ lote: LoteIngreso; unidades: UnidadStock[] }> {
    return this.withTransaction(input.operario_id, async (client) => {
      const vinoRes = await client.query(
        `SELECT cv.id, cv.anada, b.nombre AS bodega_nombre
           FROM catalogo_vino cv
           JOIN bodega b ON b.id = cv.bodega_id
          WHERE cv.id = $1`,
        [input.vino_id]
      );
      if (vinoRes.rowCount === 0) {
        throw new NotFoundException(`CatalogoVino ${input.vino_id} no encontrado.`);
      }
      const prefixBod = String(vinoRes.rows[0].bodega_nombre)
        .replace(/[^A-Za-z]/g, "")
        .slice(0, 3)
        .toUpperCase();
      const yearShort = String(vinoRes.rows[0].anada).slice(-2);

      const loteId = `LOT-${Date.now().toString(36).toUpperCase()}`;
      const loteRes = await client.query(
        `INSERT INTO lote_ingreso (id, vino_id, remito, observaciones)
         VALUES ($1, $2, $3, $4)
         RETURNING id, vino_id, fecha_ingreso, remito, observaciones`,
        [loteId, input.vino_id, input.remito.trim(), (input.observaciones ?? "").trim()]
      );
      const lote: LoteIngreso = {
        id: String(loteRes.rows[0].id),
        vino_id: String(loteRes.rows[0].vino_id),
        fecha_ingreso: new Date(String(loteRes.rows[0].fecha_ingreso)).toISOString(),
        remito: String(loteRes.rows[0].remito),
        observaciones: String(loteRes.rows[0].observaciones),
      };

      const estadoInicial: EstadoUnidadStock = input.marcar_listo_inmersion
        ? "LISTO_INMERSION"
        : "EN_DEPOSITO";

      const unidades: UnidadStock[] = [];
      let counter = 0;
      for (const item of input.unidades) {
        const fmt =
          item.tipo === "CAJA" ? `C${String(item.cantidad_botellas).padStart(2, "0")}` : "B01";
        for (let i = 0; i < item.cantidad_unidades; i += 1) {
          counter += 1;
          const stamp = `${Date.now().toString(36).slice(-4).toUpperCase()}${String(counter).padStart(2, "0")}`;
          const uid = `UNI-${stamp}`;
          const qr = `QR-${prefixBod}-${yearShort}-${fmt}-${stamp}`;
          const uRes = await client.query(
            `INSERT INTO unidad_stock (id, lote_id, codigo_qr, tipo, cantidad_botellas, estado)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, lote_id, codigo_qr, tipo, cantidad_botellas, estado`,
            [uid, lote.id, qr, item.tipo, item.cantidad_botellas, estadoInicial]
          );
          unidades.push(uRes.rows[0] as UnidadStock);
        }
      }

      return { lote, unidades };
    });
  }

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
    const { rows } = await this.pool.query(
      `SELECT u.id, u.lote_id, u.codigo_qr, u.tipo, u.cantidad_botellas, u.estado
         FROM unidad_stock u
         JOIN lote_ingreso l ON l.id = u.lote_id
         JOIN catalogo_vino cv ON cv.id = l.vino_id
         ${where}
        ORDER BY u.id`,
      params
    );
    return rows as UnidadStock[];
  }

  async transitionUnidadEstado(
    unidadId: string,
    nuevoEstado: EstadoUnidadStock,
    operarioId: string
  ): Promise<UnidadStock> {
    return this.withTransaction(operarioId, async (client) => {
      const currentRes = await client.query(
        "SELECT id, lote_id, codigo_qr, tipo, cantidad_botellas, estado FROM unidad_stock WHERE id = $1 FOR UPDATE",
        [unidadId]
      );
      if (currentRes.rowCount === 0) {
        throw new NotFoundException(`UnidadStock ${unidadId} no encontrada.`);
      }
      const current = currentRes.rows[0] as UnidadStock;
      if (!canTransitionUnidadEstado(current.estado, nuevoEstado)) {
        throw new ConflictException(
          `Transición inválida para ${current.codigo_qr}: ${current.estado} -> ${nuevoEstado}.`
        );
      }
      const upd = await client.query(
        `UPDATE unidad_stock SET estado = $2 WHERE id = $1
         RETURNING id, lote_id, codigo_qr, tipo, cantidad_botellas, estado`,
        [unidadId, nuevoEstado]
      );
      return upd.rows[0] as UnidadStock;
    });
  }

  private async fetchRackWithClient(
    client: Pool | PoolClient,
    rackId: string
  ): Promise<RackConCapacidad> {
    const rackRes = await client.query(
      "SELECT id, codigo_rack, nombre, capacidad_maxima, estado, activo, desactivado_en FROM rack_submarino WHERE id = $1",
      [rackId]
    );
    if (rackRes.rowCount === 0) {
      throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
    }
    const raw = rackRes.rows[0];
    const rack: RackSubmarino = {
      id: String(raw.id),
      codigo_rack: String(raw.codigo_rack),
      nombre: String(raw.nombre),
      capacidad_maxima: Number(raw.capacidad_maxima),
      estado: raw.estado,
      activo: raw.activo !== false,
      desactivado_en: raw.desactivado_en
        ? new Date(String(raw.desactivado_en)).toISOString()
        : null,
    };
    const itemsRes = await client.query(
      `SELECT
          ri.id AS reg_id, ri.unidad_id, ri.rack_id, ri.fecha_inmersion,
          ri.fecha_extraccion_estimada, ri.fecha_extraccion_real, ri.operario_id, ri.anulado_en,
          u.lote_id, u.codigo_qr, u.tipo, u.cantidad_botellas, u.estado AS unidad_estado,
          cv.id AS vino_id, cv.bodega_id, cv.etiqueta, cv.varietal, cv.anada, cv.volumen_ml
        FROM registro_inmersion ri
        JOIN unidad_stock u ON u.id = ri.unidad_id
        JOIN lote_ingreso l ON l.id = u.lote_id
        JOIN catalogo_vino cv ON cv.id = l.vino_id
       WHERE ri.rack_id = $1
         AND ri.anulado_en IS NULL
         AND ri.fecha_extraccion_real IS NULL
       ORDER BY ri.fecha_inmersion ASC`,
      [rackId]
    );

    const unidades = itemsRes.rows.map((row) => ({
      unidad: {
        id: String(row.unidad_id),
        lote_id: String(row.lote_id),
        codigo_qr: String(row.codigo_qr),
        tipo: row.tipo,
        cantidad_botellas: Number(row.cantidad_botellas),
        estado: row.unidad_estado,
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
    }));

    const ocupado = unidades.reduce((sum, item) => sum + item.unidad.cantidad_botellas, 0);
    const cajas_cargadas = unidades.filter((item) => item.unidad.tipo === "CAJA").length;
    const botellas_sueltas = unidades.filter((item) => item.unidad.tipo === "BOTELLA").length;
    const { porcentaje, semaforo } = computeSemaforoCapacidad(
      rack.estado,
      ocupado,
      rack.capacidad_maxima
    );

    return {
      ...rack,
      ocupado,
      porcentaje,
      semaforo,
      cajas_cargadas,
      botellas_sueltas,
      fecha_fondeo:
        rack.estado === "SUMERGIDO" && unidades.length > 0
          ? unidades[0].registro.fecha_inmersion
          : null,
      unidades,
    };
  }

  private async recalculateRackStatus(client: PoolClient, rackId: string): Promise<void> {
    const rack = await this.fetchRackWithClient(client, rackId);
    if (rack.estado === "SUMERGIDO" || rack.estado === "EN_MANTENIMIENTO") return;
    const nextEstado = rack.ocupado >= rack.capacidad_maxima ? "LLENO" : "DISPONIBLE";
    if (rack.estado !== nextEstado) {
      await client.query("UPDATE rack_submarino SET estado = $2 WHERE id = $1", [
        rackId,
        nextEstado,
      ]);
    }
  }

  async listRacksConCapacidad(includeInactive = false): Promise<RackConCapacidad[]> {
    const { rows } = includeInactive
      ? await this.pool.query("SELECT id FROM rack_submarino ORDER BY codigo_rack")
      : await this.pool.query(
          "SELECT id FROM rack_submarino WHERE activo = TRUE ORDER BY codigo_rack"
        );
    return Promise.all(rows.map((r) => this.fetchRackWithClient(this.pool, String(r.id))));
  }

  async getRackConCapacidad(rackId: string): Promise<RackConCapacidad> {
    return this.fetchRackWithClient(this.pool, rackId);
  }

  async createRack(
    input: CreateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad> {
    const cleanCode = input.codigo_rack.trim().toUpperCase();
    const cleanName = input.nombre.trim();
    if (!cleanCode || !cleanName || input.capacidad_maxima <= 0) {
      throw new BadRequestException("Datos de rack inválidos.");
    }
    const id = `RCK-${Date.now().toString(36).toUpperCase()}`;
    return this.withTransaction(actorOperarioId, async (client) => {
      try {
        await client.query(
          `INSERT INTO rack_submarino (id, codigo_rack, nombre, capacidad_maxima, estado, activo)
           VALUES ($1, $2, $3, $4, $5, TRUE)`,
          [id, cleanCode, cleanName, input.capacidad_maxima, input.estado ?? "DISPONIBLE"]
        );
        return this.fetchRackWithClient(client, id);
      } catch (err: unknown) {
        if ((err as { code?: string }).code === "23505") {
          throw new ConflictException(`Ya existe un rack con código "${cleanCode}".`);
        }
        throw err;
      }
    });
  }

  async updateRack(
    rackId: string,
    input: UpdateRackInput,
    actorOperarioId: string
  ): Promise<RackConCapacidad> {
    return this.withTransaction(actorOperarioId, async (client) => {
      const rackRes = await client.query(
        "SELECT id, codigo_rack, estado, capacidad_maxima FROM rack_submarino WHERE id = $1 FOR UPDATE",
        [rackId]
      );
      if (rackRes.rowCount === 0) {
        throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
      }
      if (rackRes.rows[0].estado === "SUMERGIDO") {
        throw new ConflictException(
          `El rack ${rackRes.rows[0].codigo_rack} está SUMERGIDO y no puede modificarse ni darse de baja.`
        );
      }

      const occRes = await client.query(
        `SELECT COALESCE(SUM(u.cantidad_botellas), 0)::int AS ocupado
           FROM registro_inmersion ri
           JOIN unidad_stock u ON u.id = ri.unidad_id
          WHERE ri.rack_id = $1 AND ri.anulado_en IS NULL AND ri.fecha_extraccion_real IS NULL`,
        [rackId]
      );
      const ocupado = Number(occRes.rows[0].ocupado);

      if (input.activo === false && ocupado > 0) {
        throw new ConflictException(
          `No se puede dar de baja ${rackRes.rows[0].codigo_rack} mientras tiene ${ocupado} botellas cargadas.`
        );
      }
      if (input.capacidad_maxima !== undefined) {
        if (input.capacidad_maxima <= 0) {
          throw new BadRequestException("capacidad_maxima debe ser mayor a 0.");
        }
        if (input.capacidad_maxima < ocupado) {
          throw new BadRequestException(
            `No podés reducir la capacidad a ${input.capacidad_maxima} bot. porque ya tiene ${ocupado} bot. cargadas.`
          );
        }
      }

      const sets: string[] = [];
      const params: unknown[] = [];

      if (input.codigo_rack !== undefined) {
        params.push(input.codigo_rack.trim().toUpperCase());
        sets.push(`codigo_rack = $${params.length}`);
      }
      if (input.nombre !== undefined) {
        params.push(input.nombre.trim());
        sets.push(`nombre = $${params.length}`);
      }
      if (input.capacidad_maxima !== undefined) {
        params.push(input.capacidad_maxima);
        sets.push(`capacidad_maxima = $${params.length}`);
      }
      if (input.activo !== undefined) {
        params.push(input.activo);
        sets.push(`activo = $${params.length}`);
        sets.push(input.activo ? "desactivado_en = NULL" : "desactivado_en = NOW()");
      }

      if (sets.length > 0) {
        params.push(rackId);
        try {
          await client.query(
            `UPDATE rack_submarino SET ${sets.join(", ")}, updated_at = NOW() WHERE id = $${params.length}`,
            params
          );
        } catch (err: unknown) {
          if ((err as { code?: string }).code === "23505") {
            throw new ConflictException("Ya existe otro rack con ese código.");
          }
          throw err;
        }
      }

      await this.recalculateRackStatus(client, rackId);
      return this.fetchRackWithClient(client, rackId);
    });
  }

  async assignUnidadToRack(
    input: AssignUnidadInput
  ): Promise<{ registro: RegistroInmersion; rack: RackConCapacidad }> {
    return this.withTransaction(input.operario_id, async (client) => {
      const rackCheck = await client.query(
        "SELECT codigo_rack, activo FROM rack_submarino WHERE id = $1 FOR UPDATE",
        [input.rack_id]
      );
      if (rackCheck.rowCount === 0) {
        throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
      }
      if (rackCheck.rows[0].activo === false) {
        throw new ConflictException(
          `El rack ${rackCheck.rows[0].codigo_rack} está dado de baja y no admite asignaciones.`
        );
      }
      const fechaInm = input.fecha_inmersion ?? new Date().toISOString();
      const fechaEst = addMonthsIso(fechaInm, input.meses_crianza ?? 6);
      const regId = `REG-${Date.now().toString(36).toUpperCase()}`;

      try {
        const regRes = await client.query(
          `INSERT INTO registro_inmersion
            (id, unidad_id, rack_id, fecha_inmersion, fecha_extraccion_estimada, operario_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [regId, input.unidad_id, input.rack_id, fechaInm, fechaEst, input.operario_id]
        );
        await this.recalculateRackStatus(client, input.rack_id);
        const rack = await this.fetchRackWithClient(client, input.rack_id);
        return { registro: this.mapRegistro(regRes.rows[0]), rack };
      } catch (err: unknown) {
        const pgErr = err as { code?: string; message?: string };
        if (pgErr.code === "23505") {
          throw new ConflictException(`La unidad ${input.unidad_id} ya tiene una asignación activa.`);
        }
        if (pgErr.code === "23514") {
          const msg = pgErr.message ?? "Capacidad o estado de rack inválido.";
          if (msg.includes("SUMERGIDO") || msg.includes("EN_MANTENIMIENTO")) {
            throw new ConflictException(msg);
          }
          throw new BadRequestException(msg);
        }
        throw err;
      }
    });
  }

  async unassignUnidadFromRack(
    rackId: string,
    unidadId: string,
    operarioId: string
  ): Promise<{ rack: RackConCapacidad }> {
    return this.withTransaction(operarioId, async (client) => {
      try {
        const upd = await client.query(
          `UPDATE registro_inmersion
              SET anulado_en = NOW()
            WHERE rack_id = $1 AND unidad_id = $2
              AND anulado_en IS NULL AND fecha_extraccion_real IS NULL
            RETURNING id`,
          [rackId, unidadId]
        );
        if (upd.rowCount === 0) {
          throw new NotFoundException(`No hay asignación activa de ${unidadId} en ${rackId}.`);
        }
        await this.recalculateRackStatus(client, rackId);
        const rack = await this.fetchRackWithClient(client, rackId);
        return { rack };
      } catch (err: unknown) {
        const pgErr = err as { code?: string; message?: string };
        if (pgErr.code === "23514") {
          throw new ConflictException(
            pgErr.message ?? `El rack ${rackId} está sellado y no admite modificaciones.`
          );
        }
        throw err;
      }
    });
  }

  async sealRack(input: SealRackInput): Promise<{
    rack: RackConCapacidad;
    unidades_selladas: number;
    fecha_fondeo: string;
  }> {
    return this.withTransaction(input.operario_id, async (client) => {
      const rackRes = await client.query(
        "SELECT id, codigo_rack, estado FROM rack_submarino WHERE id = $1 FOR UPDATE",
        [input.rack_id]
      );
      if (rackRes.rowCount === 0) {
        throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
      }
      if (rackRes.rows[0].estado === "SUMERGIDO") {
        throw new ConflictException(`El rack ${rackRes.rows[0].codigo_rack} ya está SUMERGIDO.`);
      }

      const regsRes = await client.query(
        `SELECT id, unidad_id FROM registro_inmersion
          WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL
          FOR UPDATE`,
        [input.rack_id]
      );
      if (regsRes.rowCount === 0) {
        throw new BadRequestException("El rack debe tener al menos una unidad para sellar.");
      }

      const fechaFondeo = input.fecha_inmersion ?? new Date().toISOString();
      const fechaEst = addMonthsIso(fechaFondeo, input.meses_crianza);

      await client.query(
        `UPDATE registro_inmersion
            SET fecha_inmersion = $2, fecha_extraccion_estimada = $3, operario_id = $4
          WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL`,
        [input.rack_id, fechaFondeo, fechaEst, input.operario_id]
      );

      const unitIds = regsRes.rows.map((r) => String(r.unidad_id));
      await client.query(
        "UPDATE unidad_stock SET estado = 'SUMERGIDO' WHERE id = ANY($1::varchar[])",
        [unitIds]
      );
      await client.query("UPDATE rack_submarino SET estado = 'SUMERGIDO' WHERE id = $1", [
        input.rack_id,
      ]);

      const rack = await this.fetchRackWithClient(client, input.rack_id);
      return { rack, unidades_selladas: unitIds.length, fecha_fondeo: fechaFondeo };
    });
  }

  async updateRackEstado(
    rackId: string,
    estado: "DISPONIBLE" | "EN_MANTENIMIENTO",
    operarioId: string,
    _detalle?: string
  ): Promise<RackConCapacidad> {
    return this.withTransaction(operarioId, async (client) => {
      const rackRes = await client.query(
        "SELECT id, codigo_rack, estado, activo FROM rack_submarino WHERE id = $1 FOR UPDATE",
        [rackId]
      );
      if (rackRes.rowCount === 0) {
        throw new NotFoundException(`RackSubmarino ${rackId} no encontrado.`);
      }
      if (rackRes.rows[0].activo === false) {
        throw new ConflictException(
          `El rack ${rackRes.rows[0].codigo_rack} está dado de baja. Reactivalo desde Gestión de Racks (ADMIN).`
        );
      }
      if (rackRes.rows[0].estado === "SUMERGIDO") {
        throw new ConflictException(
          `El rack ${rackRes.rows[0].codigo_rack} está SUMERGIDO y no puede cambiar de estado directamente.`
        );
      }

      if (estado === "EN_MANTENIMIENTO") {
        const activeRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM registro_inmersion
            WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL`,
          [rackId]
        );
        if (Number(activeRes.rows[0].cnt) > 0) {
          throw new ConflictException(
            `No se puede pasar ${rackRes.rows[0].codigo_rack} a EN_MANTENIMIENTO mientras tiene unidades cargadas.`
          );
        }
      }

      await client.query("UPDATE rack_submarino SET estado = $2 WHERE id = $1", [rackId, estado]);
      return this.fetchRackWithClient(client, rackId);
    });
  }

  async getCavaMonitor(): Promise<CavaMonitorItem[]> {
    const racks = (await this.listRacksConCapacidad()).filter((r) => r.estado === "SUMERGIDO");
    const nowMs = Date.now();
    return racks.map((rack) => {
      const firstReg = rack.unidades[0]?.registro;
      const fechaInm = firstReg?.fecha_inmersion ?? new Date().toISOString();
      const fechaEst = firstReg?.fecha_extraccion_estimada ?? addMonthsIso(fechaInm, 6);
      const diasBajoAgua = Math.max(
        0,
        Math.floor((nowMs - new Date(fechaInm).getTime()) / (1000 * 60 * 60 * 24))
      );
      const diasRestantes = Math.ceil(
        (new Date(fechaEst).getTime() - nowMs) / (1000 * 60 * 60 * 24)
      );
      const alerta_extraccion =
        diasRestantes <= 0
          ? "LISTA_PARA_EXTRACCION"
          : diasRestantes <= 15
            ? "PROXIMA_EXTRACCION"
            : "EN_CURSO";
      return {
        rack: {
          id: rack.id,
          codigo_rack: rack.codigo_rack,
          nombre: rack.nombre,
          capacidad_maxima: rack.capacidad_maxima,
          estado: rack.estado,
        },
        ocupado: rack.ocupado,
        cantidad_unidades: rack.unidades.length,
        fecha_inmersion: fechaInm,
        fecha_extraccion_estimada: fechaEst,
        dias_bajo_agua: diasBajoAgua,
        dias_restantes: diasRestantes,
        alerta_extraccion,
      };
    });
  }

  async extractRack(input: ExtractRackInput): Promise<{
    rack: RackSubmarino;
    extraidas: number;
    en_revision: number;
    mermas: number;
    revinculadas: number;
    fecha_extraccion_real: string;
  }> {
    return this.withTransaction(input.operario_id, async (client) => {
      const rackRes = await client.query(
        "SELECT id, codigo_rack, nombre, capacidad_maxima, estado FROM rack_submarino WHERE id = $1 FOR UPDATE",
        [input.rack_id]
      );
      if (rackRes.rowCount === 0) {
        throw new NotFoundException(`RackSubmarino ${input.rack_id} no encontrado.`);
      }
      if (rackRes.rows[0].estado !== "SUMERGIDO") {
        throw new ConflictException(`El rack ${rackRes.rows[0].codigo_rack} no está SUMERGIDO.`);
      }

      const regsRes = await client.query(
        `SELECT id, unidad_id FROM registro_inmersion
          WHERE rack_id = $1 AND anulado_en IS NULL AND fecha_extraccion_real IS NULL
          FOR UPDATE`,
        [input.rack_id]
      );
      const resultsMap = new Map(input.resultados_unidades.map((u) => [u.unidad_id, u]));
      const defaultEstado: "EXTRAIDO" | "LISTO_INMERSION" =
        input.tipo_extraccion === "REVISION" ? "LISTO_INMERSION" : "EXTRAIDO";
      const nowIso = new Date().toISOString();
      let extraidas = 0;
      let enRevision = 0;
      let mermas = 0;
      const revisionUnitIds: string[] = [];

      for (const row of regsRes.rows) {
        const unidadId = String(row.unidad_id);
        const estadoFinal = resultsMap.get(unidadId)?.estado_final ?? defaultEstado;
        await client.query(
          "UPDATE registro_inmersion SET fecha_extraccion_real = $2 WHERE id = $1",
          [row.id, nowIso]
        );
        await client.query("UPDATE unidad_stock SET estado = $2 WHERE id = $1", [
          unidadId,
          estadoFinal,
        ]);
        if (estadoFinal === "EXTRAIDO") extraidas += 1;
        else if (estadoFinal === "LISTO_INMERSION") {
          enRevision += 1;
          revisionUnitIds.push(unidadId);
        } else {
          mermas += 1;
        }
      }

      const destino = input.estado_destino_rack ?? "DISPONIBLE";
      let updRack = await client.query(
        `UPDATE rack_submarino SET estado = $2 WHERE id = $1
         RETURNING id, codigo_rack, nombre, capacidad_maxima, estado`,
        [input.rack_id, destino]
      );

      // Si el rack queda DISPONIBLE, revincular las unidades en revisión a este rack para 4.2;
      // si queda EN_MANTENIMIENTO, quedan desvinculadas (Sin Rack).
      let revinculadas = 0;
      if (destino === "DISPONIBLE" && revisionUnitIds.length > 0) {
        const estIso = addMonthsIso(nowIso, 6);
        const stamp = Date.now().toString(36).toUpperCase();
        for (let i = 0; i < revisionUnitIds.length; i += 1) {
          const unidadId = revisionUnitIds[i];
          const newRegId = `REG-${stamp}-${i + 1}`;
          await client.query(
            `INSERT INTO registro_inmersion
               (id, unidad_id, rack_id, fecha_inmersion, fecha_extraccion_estimada, fecha_extraccion_real, operario_id)
             VALUES ($1, $2, $3, $4, $5, NULL, $6)`,
            [newRegId, unidadId, input.rack_id, nowIso, estIso, input.operario_id]
          );
          revinculadas += 1;
        }

        const occRes = await client.query(
          `SELECT COALESCE(SUM(u.cantidad_botellas), 0) AS ocupado
             FROM registro_inmersion ri
             JOIN unidad_stock u ON u.id = ri.unidad_id
            WHERE ri.rack_id = $1 AND ri.anulado_en IS NULL AND ri.fecha_extraccion_real IS NULL`,
          [input.rack_id]
        );
        const ocupado = Number(occRes.rows[0].ocupado);
        if (ocupado >= Number(rackRes.rows[0].capacidad_maxima)) {
          updRack = await client.query(
            `UPDATE rack_submarino SET estado = 'LLENO' WHERE id = $1
             RETURNING id, codigo_rack, nombre, capacidad_maxima, estado`,
            [input.rack_id]
          );
        }
      }

      return {
        rack: updRack.rows[0] as RackSubmarino,
        extraidas,
        en_revision: enRevision,
        mermas,
        revinculadas,
        fecha_extraccion_real: nowIso,
      };
    });
  }

  async processSyncBatch(ops: SyncOperacionInput[]): Promise<{
    results: SyncOperacionResult[];
    snapshot: SistemaSnapshot;
  }> {
    const ordered = [...ops].sort(
      (a, b) => new Date(a.client_timestamp).getTime() - new Date(b.client_timestamp).getTime()
    );
    const results: SyncOperacionResult[] = [];

    for (const op of ordered) {
      const existing = await this.pool.query(
        "SELECT client_op_id, resultado, detalle, server_timestamp FROM sync_operacion_procesada WHERE client_op_id = $1",
        [op.client_op_id]
      );
      if ((existing.rowCount ?? 0) > 0) {
        results.push({
          client_op_id: op.client_op_id,
          resultado: "DUPLICATE_IGNORED",
          detalle: `Operación ${op.client_op_id} ya procesada previamente.`,
          server_timestamp: new Date(String(existing.rows[0].server_timestamp)).toISOString(),
        });
        continue;
      }

      const serverTs = new Date().toISOString();
      let res: SyncOperacionResult;
      try {
        if (op.tipo === "ASIGNAR_UNIDAD" && op.payload.unidad_id) {
          await this.assignUnidadToRack({
            rack_id: op.payload.rack_id,
            unidad_id: op.payload.unidad_id,
            operario_id: op.operario_id,
            fecha_inmersion: op.client_timestamp,
            meses_crianza: op.payload.meses_crianza,
          });
          res = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Unidad ${op.payload.unidad_id} asignada a ${op.payload.rack_id}.`,
            server_timestamp: serverTs,
          };
        } else if (op.tipo === "DESASIGNAR_UNIDAD" && op.payload.unidad_id) {
          await this.unassignUnidadFromRack(
            op.payload.rack_id,
            op.payload.unidad_id,
            op.operario_id
          );
          res = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Unidad ${op.payload.unidad_id} retirada de ${op.payload.rack_id}.`,
            server_timestamp: serverTs,
          };
        } else {
          await this.sealRack({
            rack_id: op.payload.rack_id,
            operario_id: op.operario_id,
            meses_crianza: op.payload.meses_crianza ?? 6,
            fecha_inmersion: op.client_timestamp,
          });
          res = {
            client_op_id: op.client_op_id,
            resultado: "APPLIED",
            detalle: `Rack ${op.payload.rack_id} sellado como SUMERGIDO.`,
            server_timestamp: serverTs,
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error al sincronizar";
        res = {
          client_op_id: op.client_op_id,
          resultado: err instanceof ConflictException ? "CONFLICT_RESOLVED" : "REJECTED",
          detalle: msg,
          server_timestamp: serverTs,
        };
      }

      await this.pool.query(
        `INSERT INTO sync_operacion_procesada
          (client_op_id, tipo, entidad_id, client_timestamp, server_timestamp, resultado, detalle)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (client_op_id) DO NOTHING`,
        [
          op.client_op_id,
          op.tipo,
          op.payload.unidad_id ?? op.payload.rack_id,
          op.client_timestamp,
          serverTs,
          res.resultado,
          res.detalle,
        ]
      );
      results.push(res);
    }

    return { results, snapshot: await this.getSnapshot() };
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
          this.pool.query(
            `SELECT id, entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle, created_at
               FROM auditoria_transicion_estado
              WHERE operario_id ILIKE $1
              ORDER BY created_at DESC LIMIT $2`,
            [`%${filter}%`, limit]
          ),
          this.pool.query(
            `SELECT * FROM registro_inmersion
              WHERE operario_id ILIKE $1
              ORDER BY created_at DESC LIMIT $2`,
            [`%${filter}%`, limit]
          ),
        ])
      : await Promise.all([
          this.pool.query(
            "SELECT id, entidad, entidad_id, estado_anterior, estado_nuevo, operario_id, detalle, created_at FROM auditoria_transicion_estado ORDER BY created_at DESC LIMIT $1",
            [limit]
          ),
          this.pool.query("SELECT * FROM registro_inmersion ORDER BY created_at DESC LIMIT $1", [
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

  async getSnapshot(): Promise<SistemaSnapshot> {
    const [bodegas, catalogoVinos, lotesIngreso, unidades, racks, regRes] = await Promise.all([
      this.listBodegas(),
      this.listCatalogoVinos(),
      this.listLotes(),
      this.listUnidades(),
      this.listRacksConCapacidad(),
      this.pool.query("SELECT * FROM registro_inmersion WHERE anulado_en IS NULL ORDER BY created_at"),
    ]);
    return {
      bodegas,
      catalogoVinos,
      lotesIngreso,
      unidades,
      racks,
      registrosInmersion: regRes.rows.map((r) => this.mapRegistro(r)),
      server_timestamp: new Date().toISOString(),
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

  async listUsers(): Promise<UsuarioSistemaPublico[]> {
    const { rows } = await this.pool.query(
      `SELECT id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
              debe_cambiar_password, ultimo_acceso, desactivado_en, created_at
         FROM usuario_sistema
        ORDER BY created_at ASC`
    );
    return rows.map((r) => this.mapPublicUser(r));
  }

  async findUserById(id: string): Promise<UsuarioSistemaPublico | null> {
    const { rows } = await this.pool.query(
      `SELECT id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
              debe_cambiar_password, ultimo_acceso, desactivado_en, created_at
         FROM usuario_sistema
        WHERE id = $1`,
      [id]
    );
    return rows.length > 0 ? this.mapPublicUser(rows[0]) : null;
  }

  async findUserByUsername(username: string): Promise<UsuarioSistemaRecord | null> {
    const { rows } = await this.pool.query(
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

  async createUser(
    input: CreateUserInput,
    actorOperarioId: string
  ): Promise<UsuarioSistemaPublico> {
    const id = `USR-${Date.now().toString(36).toUpperCase()}`;
    return this.withTransaction(actorOperarioId, async (client) => {
      try {
        const { rows } = await client.query(
          `INSERT INTO usuario_sistema
             (id, codigo_operario, username, external_subject_id, nombre_completo, rol, password_hash, activo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
           RETURNING id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
                     debe_cambiar_password, ultimo_acceso, desactivado_en, created_at`,
          [
            id,
            input.codigo_operario.trim().toUpperCase(),
            input.username.trim().toLowerCase(),
            input.external_subject_id ?? null,
            input.nombre_completo.trim(),
            input.rol,
            input.password_hash,
          ]
        );
        return this.mapPublicUser(rows[0]);
      } catch (err: unknown) {
        if ((err as { code?: string }).code === "23505") {
          throw new ConflictException("Ya existe un usuario con ese username, código o subject.");
        }
        throw err;
      }
    });
  }

  async updateUser(
    userId: string,
    input: UpdateUserInput,
    actorOperarioId: string
  ): Promise<UsuarioSistemaPublico> {
    return this.withTransaction(actorOperarioId, async (client) => {
      const existing = await client.query("SELECT id FROM usuario_sistema WHERE id = $1 FOR UPDATE", [
        userId,
      ]);
      if (existing.rowCount === 0) {
        throw new NotFoundException(`Usuario ${userId} no encontrado.`);
      }

      const sets: string[] = [];
      const params: unknown[] = [];

      if (input.nombre_completo !== undefined) {
        params.push(input.nombre_completo.trim());
        sets.push(`nombre_completo = $${params.length}`);
      }
      if (input.rol !== undefined) {
        params.push(input.rol);
        sets.push(`rol = $${params.length}`);
      }
      if (input.activo !== undefined) {
        params.push(input.activo);
        sets.push(`activo = $${params.length}`);
        sets.push(input.activo ? "desactivado_en = NULL" : "desactivado_en = NOW()");
      }
      if (input.password_hash !== undefined) {
        params.push(input.password_hash);
        sets.push(`password_hash = $${params.length}`);
      }
      if (input.debe_cambiar_password !== undefined) {
        params.push(input.debe_cambiar_password);
        sets.push(`debe_cambiar_password = $${params.length}`);
      }
      if (input.external_subject_id !== undefined) {
        params.push(input.external_subject_id);
        sets.push(`external_subject_id = $${params.length}`);
      }

      if (sets.length === 0) {
        const found = await this.findUserById(userId);
        if (!found) throw new NotFoundException(`Usuario ${userId} no encontrado.`);
        return found;
      }

      params.push(userId);
      const { rows } = await client.query(
        `UPDATE usuario_sistema
            SET ${sets.join(", ")}, updated_at = NOW()
          WHERE id = $${params.length}
         RETURNING id, codigo_operario, username, external_subject_id, nombre_completo, rol, activo,
                   debe_cambiar_password, ultimo_acceso, desactivado_en, created_at`,
        params
      );
      return this.mapPublicUser(rows[0]);
    });
  }

  async recordUserLogin(userId: string): Promise<UsuarioSistemaPublico> {
    const { rows } = await this.pool.query(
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
