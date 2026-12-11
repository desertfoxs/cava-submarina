import { Body, Controller, Get, Headers, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../../domain/entities";
import { parseIfMatchVersion } from "../../domain/optimistic-lock.exception";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import { ExtractRackDto } from "./cava.dto";
import { CavaService } from "./cava.service";

@ApiTags("4.3 Monitor de Cava Submarina y Extracción")
@ApiBearerAuth()
@Controller("api/v1/cava")
export class CavaController {
  constructor(private readonly cavaService: CavaService) {}

  @Get("monitor")
  @Roles("ADMIN", "OPERARIO", "LECTURA")
  @ApiOperation({
    summary:
      "Tablero de racks SUMERGIDO con días bajo agua y alertas de extracción",
  })
  getMonitor() {
    return this.cavaService.getCavaMonitor();
  }

  @Post("racks/:rackId/extraer")
  @Roles("ADMIN", "OPERARIO")
  @ApiOperation({
    summary:
      "Registrar extracción de un rack sumergido (definitiva comercial, revisión para re-inmersión o merma)",
  })
  extractRack(
    @Param("rackId") rackId: string,
    @Body() dto: ExtractRackDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers("if-match") ifMatch?: string
  ) {
    return this.cavaService.extractRack({
      rack_id: rackId,
      operario_id: user.etiqueta_auditoria,
      tipo_extraccion: dto.tipo_extraccion,
      estado_destino_rack: dto.estado_destino_rack,
      expected_version: dto.expected_version ?? parseIfMatchVersion(ifMatch),
      resultados_unidades: dto.resultados_unidades,
    });
  }
}
