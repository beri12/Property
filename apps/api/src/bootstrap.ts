import { INestApplication, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { validateEnv } from './config/env';

/** Shared by main.ts and e2e tests so both run the exact same app configuration. */
export async function createApp(opts: { logger?: false } = {}): Promise<INestApplication> {
  const env = validateEnv(process.env);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Raw body is required to verify payment webhook signatures.
    rawBody: true,
    ...(opts.logger === false ? { logger: false } : {}),
  });

  app.use(helmet());
  app.set('trust proxy', 1);
  app.useBodyParser('json', { limit: '1mb' });
  app.enableCors({
    origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Organization-Id', 'Idempotency-Key'],
  });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();

  if (env.NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('EstateX API')
        .setDescription('Multi-tenant real estate marketplace & SaaS API. All responses are wrapped as `{ data }`; errors as `{ error }`.')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, doc);
  }
  return app;
}
