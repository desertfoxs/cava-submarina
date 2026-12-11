import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../../domain/entities";
import { parseIfMatchVersion } from "../../domain/optimistic-lock.exception";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import {
  AssignUnidadDto,
  CreateRackDto,
  SealRackDto,
  UpdateRackDto,
  UpdateRackEstadoDto,
} from "./inmersion.dto";
import { InmersionService } from "./inmersion.service";

@ApiTags("4.2 Checklist Visual de Inmersión y Racks")
@ApiBearerAuth()
@Controller("api/v1/racks")
export class InmersionController {
  constructor(private readonly inmersionService: InmersionService) {}

  @Get()
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary:
      "Listar RackSubmarino con ocupación real, semáforo y unidades cargadas",
  })
  @ApiQuery({ name: "incluir_inactivos", required: false })
  listRacks(
    @Query("incluir_inactivos") incluirInactivos: string | undefined,
    @CurrentUser() user: AuthenticatedUser
  ) {
    const showInactive = incluirInactivos === "true" && user.rol === "ADMIN";
    return this.inmersionService.listRacksConCapacidad(showInactive);
  }

  @Post()
  @Roles("ADMIN")
  @ApiOperation({
    summary: "ABM Racks (Solo ADMIN): crear nuevo RackSubmarino",
  })
  createRack(
    @Body() dto: CreateRackDto,
    @CurrentUser() user: AuthenticatedUser
  ) {
    return this.inmersionService.createRack(dto, user.etiqueta_auditoria);
  }

  @Get(":rackId")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({ summary: "Obtener detalle logístico de un RackSubmarino" })
  getRack(@Param("rackId") rackId: string) {
    return this.inmersionService.getRackConCapacidad(rackId);
  }

  @Patch(":rackId")
  @Roles("ADMIN")
  @ApiOperation({
    summary:
      "ABM Racks (Solo ADMIN): editar código, nombre, capacidad máxima o aplicar baja lógica/reactivación (OCC)",
  })
  updateRack(
    @Param("rackId") rackId: string,
    @Body() dto: UpdateRackDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("if-match") ifMatch?: string
  ) {
    return this.inmersionService.updateRack(
      rackId,
      {
        ...dto,
        expected_version: dto.expected_version ?? parseIfMatchVersion(ifMatch),
      },
      user.etiqueta_auditoria
    );
  }

  @Post(":rackId/asignar")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Asignar una UnidadStock (caja o botella) al rack con control de capacidad y concurrencia optimista",
  })
  assignUnidad(
    @Param("rackId") rackId: string,
    @Body() dto: AssignUnidadDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("if-match") ifMatch?: string
  ) {
    return this.inmersionService.assignUnidadToRack({
      rack_id: rackId,
      unidad_id: dto.unidad_id,
      operario_id: user.etiqueta_auditoria,
      fecha_inmersion: dto.fecha_inmersion,
      meses_crianza: dto.meses_crianza,
      expected_rack_version:
        dto.expected_version ?? parseIfMatchVersion(ifMatch),
    });
  }

  @Delete(":rackId/unidades/:unidadId")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Retirar una unidad de un rack en muelle (baja lógica + concurrencia optimista)",
  })
  @ApiQuery({ name: "expected_version", required: false })
  unassignUnidad(
    @Param("rackId") rackId: string,
    @Param("unidadId") unidadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query("expected_version") expectedVersionQuery?: string,
    @Headers("if-match") ifMatch?: string
  ) {
    const parsedQuery =
      expectedVersionQuery && /^\d+$/.test(expectedVersionQuery)
        ? Number(expectedVersionQuery)
        : undefined;
    return this.inmersionService.unassignUnidadFromRack(
      rackId,
      unidadId,
      user.etiqueta_auditoria,
      parsedQuery ?? parseIfMatchVersion(ifMatch)
    );
  }

  @Post(":rackId/sellar")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Sellar Inmersión del Rack: cambia rack y unidades a SUMERGIDO y bloquea modificaciones (OCC)",
  })
  sealRack(
    @Param("rackId") rackId: string,
    @Body() dto: SealRackDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("if-match") ifMatch?: string
  ) {
    return this.inmersionService.sealRack({
      rack_id: rackId,
      operario_id: user.etiqueta_auditoria,
      meses_crianza: dto.meses_crianza,
      fecha_inmersion: dto.fecha_inmersion,
      expected_version: dto.expected_version ?? parseIfMatchVersion(ifMatch),
    });
  }

  @Patch(":rackId/estado")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Habilitar un rack desde EN_MANTENIMIENTO a DISPONIBLE o enviarlo a mantenimiento (OCC)",
  })
  updateRackEstado(
    @Param("rackId") rackId: string,
    @Body() dto: UpdateRackEstadoDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("if-match") ifMatch?: string
  ) {
    return this.inmersionService.updateRackEstado(
      rackId,
      dto.estado,
      user.etiqueta_auditoria,
      dto.detalle,
      dto.expected_version ?? parseIfMatchVersion(ifMatch)
    );
  }
}
