import { Global, Logger, Module } from "@nestjs/common";
import { MemoryRepository } from "./memory.repository";
import { PgRepository } from "./pg.repository";
import { REPOSITORY_TOKEN } from "./repository.interface";

@Global()
@Module({
  providers: [
    {
      provide: REPOSITORY_TOKEN,
      useFactory: () => {
        const logger = new Logger("DatabaseModule");
        const databaseUrl = process.env.DATABASE_URL?.trim();
        if (databaseUrl) {
          logger.log("Conectando persistencia a PostgreSQL (DATABASE_URL detectada).");
          return new PgRepository(databaseUrl);
        }
        logger.warn(
          "DATABASE_URL no definida: iniciando en MemoryRepository transaccional (ideal para desarrollo/tests)."
        );
        return new MemoryRepository();
      },
    },
  ],
  exports: [REPOSITORY_TOKEN],
})
export class DatabaseModule {}
