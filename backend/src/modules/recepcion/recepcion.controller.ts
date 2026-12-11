import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import type {
  AuthenticatedUser,
  EstadoUnidadStock,
  TipoUnidadStock,
} from "../../domain/entities";
import { parseIfMatchVersion } from "../../domain/optimistic-lock.exception";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import {
  CreateBodegaDto,
  CreateCatalogoVinoDto,
  CreateLoteIngresoDto,
  TransitionUnidadEstadoDto,
} from "./recepcion.dto";
import { RecepcionService } from "./recepcion.service";

@ApiTags("4.1 Recepción y Catalogación")
@ApiBearerAuth()
@Controller("api/v1")
export class RecepcionController {
  constructor(private readonly recepcionService: RecepcionService) {}

  @Get("bodegas")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({ summary: "Listar bodegas productoras" })
  listBodegas() {
    return this.recepcionService.listBodegas();
  }

  @Post("bodegas")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({ summary: "Registrar una nueva bodega productora" })
  createBodega(@Body() dto: CreateBodegaDto) {
    return this.recepcionService.createBodega(dto);
  }

  @Get("catalogo-vinos")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({ summary: "Listar fichas técnicas de vinos" })
  @ApiQuery({ name: "bodega_id", required: false })
  listVinos(@Query("bodega_id") bodegaId?: string) {
    return this.recepcionService.listCatalogoVinos(bodegaId);
  }

  @Post("catalogo-vinos")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({ summary: "Alta de ficha técnica en CatalogoVino" })
  createVino(@Body() dto: CreateCatalogoVinoDto) {
    return this.recepcionService.createCatalogoVino(dto);
  }

  @Get("lotes")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({ summary: "Listar lotes de ingreso en depósito" })
  listLotes() {
    return this.recepcionService.listLotes();
  }

  @Post("lotes")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary: "Registrar LoteIngreso y emitir unidades físicas con código QR único",
  })
  createLote(
    @Body() dto: CreateLoteIngresoDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.recepcionService.createLoteConUnidades({
      ...dto,
      operario_id: user.etiqueta_auditoria,
    });
  }

  @Get("unidades")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary:
      "Listar unidades de stock filtrables por bodega, tipo, estado o QR",
  })
  @ApiQuery({ name: "bodega_id", required: false })
  @ApiQuery({ name: "tipo", required: false, enum: ["BOTELLA", "CAJA"] })
  @ApiQuery({
    name: "estado",
    required: false,
    enum: ["EN_DEPOSITO", "LISTO_INMERSION", "SUMERGIDO", "EXTRAIDO", "MERMA"],
  })
  @ApiQuery({ name: "codigo_qr", required: false })
  listUnidades(
    @Query("bodega_id") bodega_id?: string,
    @Query("tipo") tipo?: TipoUnidadStock,
    @Query("estado") estado?: EstadoUnidadStock,
    @Query("codigo_qr") codigo_qr?: string
  ) {
    return this.recepcionService.listUnidades({
      bodega_id,
      tipo,
      estado,
      codigo_qr,
    });
  }

  @Patch("unidades/:id/estado")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Transicionar estado de una UnidadStock respetando auditoría y concurrencia optimista",
  })
  transitionEstado(
    @Param("id") id: string,
    @Body() dto: TransitionUnidadEstadoDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("if-match") ifMatch?: string
  ) {
    return this.recepcionService.transitionUnidadEstado(
      id,
      dto.estado,
      user.etiqueta_auditoria,
      dto.detalle,
      dto.expected_version ?? parseIfMatchVersion(ifMatch)
    );
  }
}
