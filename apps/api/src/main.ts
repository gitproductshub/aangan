import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';
import { type AppConfig, loadConfig } from './config.js';
import { TicketCloserService } from './tickets/ticket-closer.service.js';
import { HoldsService } from './auth/holds.service.js';
import { BillClock } from './payments/bill-clock.service.js';
import { PlanClock } from './plans/plan-clock.service.js';
import { ProviderHealthService } from './health/provider-health.service.js';
import { GoneFilesService } from './listings/gone-files.service.js';
import { ListingDoublesService } from './listings/listing-doubles.service.js';
import { NewsSenderService } from './news/news-sender.service.js';
import { startErrorReporting } from './monitoring/error-reporting.js';
import { checkStartupOf } from './startup/startup-checks.js';

const logger = new Logger('Startup');

/** Stops the start with a clear list of settings to fix (names only, never values). The deploy then fails. */
function stop(problems: string[]): never {
  logger.error(`STARTUP CHECK FAILED. Fix these in the hosting Environment Variables:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

async function main(): Promise<void> {
  let config: AppConfig;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    stop([(error as Error).message]);
  }
  startErrorReporting(config);
  if (!config.sentryDsn && config.environment !== 'development') {
    logger.warn('Startup warning: SENTRY_DSN is not set, error alerts are off');
  }
  const app = await createApp(config);
  const report = await checkStartupOf(app);
  for (const warning of report.warnings) logger.warn(`Startup warning: ${warning}`);
  if (report.failures.length > 0) {
    await app.close();
    stop(report.failures);
  }
  await app.listen(config.port, '0.0.0.0');
  app.get(ProviderHealthService).start();
  app.get(HoldsService).start();
  app.get(PlanClock).start();
  app.get(BillClock).start();
  app.get(GoneFilesService).start();
  app.get(TicketCloserService).start();
  app.get(ListingDoublesService).start();
  app.get(NewsSenderService).start();
}

void main();
