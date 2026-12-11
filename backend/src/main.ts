import "reflect-metadata";
import { Logger, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger("Bootstrap");

  const rawCors = process.env.CORS_ORIGIN?.trim();
  const corsOrigin =
    rawCors && rawCors !== "*"
      ? rawCors.split(",").map((s) => s.trim()).filter(Boolean)
      : process.env.NODE_ENV === "production"
        ? false
        : "*";

  app.enableCors({
    origin: corsOrigin,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "If-Match"],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );

  const enableSwagger =
    process.env.NODE_ENV !== "production" || process.env.ENABLE_SWAGGER === "true";
  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("Cava Submarina API — SDD v1.1")
      .setDescription(
        "API RESTful modular Offline-First con autenticación JWT y RBAC para trazabilidad de stock, checklist visual de inmersión de racks y extracción submarina."
      )
      .setVersion("1.1.0")
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup("api/docs", app, document);
  }

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  logger.log(
    `API Cava Submarina escuchando en puerto ${port}${enableSwagger ? " · Swagger en /api/docs" : " · Swagger deshabilitado en producción"}`
  );
}

void bootstrap();
