import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FilesController } from '../files/files.controller.js';
import { TicketNewsModule } from '../tickets/ticket-news.module.js';
import { AdminListingsController } from './admin-listings.controller.js';
import { AdminListingsService } from './admin-listings.service.js';
import { FileKeeper } from './file-keeper.service.js';
import { FreeListingsService } from './free-listings.service.js';
import { GoneFilesService } from './gone-files.service.js';
import { ListingChecksController } from './listing-checks.controller.js';
import { ListingChecksService } from './listing-checks.service.js';
import { ListingDoublesService } from './listing-doubles.service.js';
import { ListingHelpController } from './listing-help.controller.js';
import { ListingHelpService } from './listing-help.service.js';
import { ListingFilesController } from './listing-files.controller.js';
import { ListingFilesService } from './listing-files.service.js';
import { MyListingsController } from './my-listings.controller.js';
import { MyListingsService } from './my-listings.service.js';
import { MyLiveService } from './my-live.service.js';
import { PropertiesController } from './properties.controller.js';
import { PropertiesService } from './properties.service.js';
import { PincodesService } from './pincodes.service.js';
import { PerDayService } from './per-day.service.js';
import { PostgresPropertySearch } from '../search/postgres-property-search.js';
import { PropertySearch } from '../search/property-search.js';
import { TestPropertiesService } from './test-properties.service.js';
import { VideoMinutesService } from './video-minutes.service.js';

/** Properties (Common p3): adding them (3.2), files (3.3), approval, Live and Sold (3.4), finding one (3.6). */
@Module({
  imports: [AuthModule, TicketNewsModule],
  controllers: [AdminListingsController, ListingChecksController, ListingHelpController, MyListingsController, ListingFilesController, PropertiesController, FilesController],
  providers: [MyListingsService, ListingChecksService, ListingDoublesService, MyLiveService, FileKeeper, ListingFilesService, GoneFilesService, FreeListingsService, VideoMinutesService, PerDayService, PincodesService, AdminListingsService, ListingHelpService, PropertiesService, TestPropertiesService, { provide: PropertySearch, useClass: PostgresPropertySearch }],
  exports: [AdminListingsService, FileKeeper, GoneFilesService, ListingFilesService, MyListingsService, PerDayService, PropertiesService, PropertySearch, TestPropertiesService, VideoMinutesService],
})
export class ListingsModule {}
