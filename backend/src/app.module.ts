import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { DatabaseModule } from "./database/database.module";
import { AuthController } from "./modules/auth/auth.controller";
import { Public } from "./modules/auth/auth.decorators";
import { JwtAuthGuard, RolesGuard } from "./modules/auth/auth.guards";
import { LocalJwtVerifier, TOKEN_VERIFIER_TOKEN } from "./modules/auth/token-verifier";
import { CavaController } from "./modules/cava/cava.controller";
import { InmersionController } from "./modules/inmersion/inmersion.controller";
import { RecepcionController } from "./modules/recepcion/recepcion.controller";
import { SyncAndAuditController } from "./modules/sync/sync-audit.controller";
import { UsersController } from "./modules/users/users.controller";

@ApiTags("Sistema")
@Controller("api/v1")
class HealthController {
  @Public()
  @Get("health")
  @ApiOperation({ summary: "Estado de salud del servicio API" })
  health() {
    return {
      status: "ok",
      service: "cava-submarina-api",
      sdd_version: "1.1",
      storage: process.env.DATABASE_URL ? "postgresql" : "memory",
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    RecepcionController,
    InmersionController,
    CavaController,
    SyncAndAuditController,
  ],
  providers: [
    {
      provide: TOKEN_VERIFIER_TOKEN,
      useFactory: () => new LocalJwtVerifier(),
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
