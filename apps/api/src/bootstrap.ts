import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { env } from './config/env';

export function configureApp(app: INestApplication) {
  app.use(helmet());
  app.enableCors({ origin: env().CORS_ORIGINS.split(','), credentials: true, allowedHeaders: ['Authorization', 'Content-Type', 'X-Tenant-Id'] });
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  app.enableShutdownHooks();
  (app.getHttpAdapter().getInstance() as any).set?.('trust proxy', 1);
  return app;
}

export function buildOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('LemonMark Clinic Platform API')
    .setDescription('Multi-tenant women\'s health & fertility clinic API. Tenant-scoped routes require `X-Tenant-Id`; access is verified against the caller\'s membership.')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}
