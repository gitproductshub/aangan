import { ValidationPipe, VersioningType } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { SoftAnswerFilter } from './common/soft-answer.filter.js';
import type { AppConfig } from './config.js';

/** Builds the API app. Shared by main.ts and the tests so both run the same setup. */
export async function createApp(config: AppConfig): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    logger: config.environment === 'development' ? ['log', 'warn', 'error'] : ['warn', 'error'],
  });

  // Real client IP for rate limits: trust exactly the proxies in front of us, never more.
  app.set('trust proxy', config.trustProxyHops);
  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
  });

  // Every route lives under /api/v1 (V4-12).
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Every input is checked on the server; unknown fields are rejected (V5-24).
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // The website's normal refusals come as 200 + refused: true (no red console line); see SoftAnswerFilter.
  app.useGlobalFilters(new SoftAnswerFilter(app.get(HttpAdapterHost).httpAdapter));

  if (config.apiDocs) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle('Aangan API').setVersion('v1').build(),
    );
    SwaggerModule.setup('api/v1/docs', app, document);
  }

  app.enableShutdownHooks();
  return app;
}
