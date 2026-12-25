import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { AdminMapController } from './admin-map.controller.js';
import { FreeMapAdapter } from './free.adapter.js';
import { GoogleMapAdapter } from './google.adapter.js';
import { MapController } from './map.controller.js';
import { MapService } from './map.service.js';
import { MAP_ADAPTERS, type MapAdapter } from './map.types.js';
import { OlaMapAdapter } from './ola.adapter.js';

/** A new map company later = one new adapter here; then it is in Super Admin's switch too. */
@Module({
  imports: [AuthModule],
  controllers: [MapController, AdminMapController],
  providers: [
    MapService,
    {
      provide: MAP_ADAPTERS,
      inject: [APP_CONFIG, DatabaseService],
      useFactory: ({ maps, google, hashSecret }: AppConfig, database: DatabaseService): MapAdapter[] => [
        ...(maps.ola ? [new OlaMapAdapter(maps.ola, hashSecret)] : []),
        ...(maps.google ? [new GoogleMapAdapter(maps.google, google ? new URL(google.redirectUri).origin : null)] : []),
        new FreeMapAdapter(maps.free, database, hashSecret),
      ],
    },
  ],
  exports: [MapService],
})
export class MapModule {}
