import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import {
  CavaRepository,
  REPOSITORY_TOKEN,
} from "../../database/repository.interface";
import type { AuthenticatedUser } from "../../domain/entities";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import {
  AssignUnidadDto,
  CreateRackDto,
  SealRackDto,
  UpdateRackDto,
  UpdateRackEstadoDto,
} from "./inmersion.dto";

@ApiTags("4.2 Checklist Visual de Inmersión y Racks")
@ApiBearerAuth()
@Controller("api/v1/racks")
export class InmersionController {
  constructor(
    @Inject(REPOSITORY_TOKEN) private readonly repo: CavaRepository
  ) {}

  @Get()
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary: "Listar RackSubmarino con ocupación real, semáforo y unidades cargadas",
  })
  @ApiQuery({ name: "incluir_inactivos", required: false })
  listRacks(
    @Query("incluir_inactivos") incluirInactivos: string | undefined,
    @CurrentUser() user: AuthenticatedUser
  ) {
    const showInactive = incluirInactivos === "true" && user.rol === "ADMIN";
    return this.repo.listRacksConCapacidad(showInactive);
  }

  @Post()
  @Roles("ADMIN")
  @ApiOperation({ summary: "ABM Racks (Solo ADMIN): crear nuevo RackSubmarino" })
  createRack(@Body() dto: CreateRackDto, @CurrentUser() user: AuthenticatedUser) {
    return this.repo.createRack(dto, user.etiqueta_auditoria);
  }

  @Get(":rackId")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({ summary: "Obtener detalle logístico de un RackSubmarino" })
  getRack(@Param("rackId") rackId: string) {
    return this.repo.getRackConCapacidad(rackId);
  }

  @Patch(":rackId")
  @Roles("ADMIN")
  @ApiOperation({
    summary:
      "ABM Racks (Solo ADMIN): editar código, nombre, capacidad máxima o aplicar baja lógica/reactivación",
  })
  updateRack(
    @Param("rackId") rackId: string,
    @Body() dto: UpdateRackDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.repo.updateRack(rackId, dto, user.etiqueta_auditoria);
  }

  @Post(":rackId/asignar")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary: "Asignar una UnidadStock (caja o botella) al rack con control estricto de capacidad",
  })
  assignUnidad(
    @Param("rackId") rackId: string,
    @Body() dto: AssignUnidadDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.repo.assignUnidadToRack({
      rack_id: rackId,
      unidad_id: dto.unidad_id,
      operario_id: user.etiqueta_auditoria,
      fecha_inmersion: dto.fecha_inmersion,
      meses_crianza: dto.meses_crianza,
    });
  }

  @Delete(":rackId/unidades/:unidadId")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary: "Retirar una unidad de un rack en muelle (baja lógica; bloqueado si ya está SUMERGIDO)",
  })
  unassignUnidad(
    @Param("rackId") rackId: string,
    @Param("unidadId") unidadId: string,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.repo.unassignUnidadFromRack(rackId, unidadId, user.etiqueta_auditoria);
  }

  @Post(":rackId/sellar")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary: "Sellar Inmersión del Rack: cambia rack y unidades a SUMERGIDO y bloquea modificaciones",
  })
  sealRack(
    @Param("rackId") rackId: string,
    @Body() dto: SealRackDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.repo.sealRack({
      rack_id: rackId,
      operario_id: user.etiqueta_auditoria,
      meses_crianza: dto.meses_crianza,
      fecha_inmersion: dto.fecha_inmersion,
    });
  }

  @Patch(":rackId/estado")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary: "Habilitar un rack desde EN_MANTENIMIENTO a DISPONIBLE o enviarlo a mantenimiento (si está vacío)",
  })
  updateRackEstado(
    @Param("rackId") rackId: string,
    @Body() dto: UpdateRackEstadoDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.repo.updateRackEstado(
      rackId,
      dto.estado,
      user.etiqueta_auditoria,
      dto.detalle
    );
  }
}
