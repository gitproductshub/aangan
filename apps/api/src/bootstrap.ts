import { ConsoleLogger, ValidationPipe, VersioningType } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { accessLog } from './common/access-log.js';
import { AllErrorsFilter } from './common/all-errors.filter.js';
import { requestContext } from './common/request-context.js';
import { SoftAnswerFilter } from './common/soft-answer.filter.js';
import type { AppConfig } from './config.js';
import { ApiUseService } from './watch/api-use.service.js';

/** Builds the API app. Shared by main.ts and the tests so both run the same setup. */
export async function createApp(config: AppConfig): Promise<NestExpressApplication> {
  const development = config.environment === 'development';
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    // The signature of a payment company is over the body exactly as it came (payment-messages.controller.ts).
    rawBody: true,
    // Staging / live: one JSON object per line (time, level, context, message), easy to search and keep 30 days
    // (CLAUDE.md section 20 point 3). Development: the readable coloured lines.
    logger: development
      ? ['log', 'warn', 'error']
      : new ConsoleLogger({ json: true, logLevels: ['log', 'warn', 'error'] }),
  });

  // Request ID for every request (log lines, audit rows, error reports); access log outside development.
  app.use(requestContext);
  if (!development) app.use(accessLog);
  app.use(app.get(ApiUseService).count);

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
  // Order matters: the last filter is tried first for its own type; the catch-all must come first in the list.
  const adapter = app.get(HttpAdapterHost).httpAdapter;
  app.useGlobalFilters(new AllErrorsFilter(adapter), new SoftAnswerFilter(adapter));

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
