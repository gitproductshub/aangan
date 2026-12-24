import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FilesController } from '../files/files.controller.js';
import { ListingFilesController } from './listing-files.controller.js';
import { ListingFilesService } from './listing-files.service.js';
import { MyListingsController } from './my-listings.controller.js';
import { MyListingsService } from './my-listings.service.js';

/** Properties (Common p3): adding them; approval and Live come with Phase 3.4. */
@Module({
  imports: [AuthModule],
  controllers: [MyListingsController, ListingFilesController, FilesController],
  providers: [MyListingsService, ListingFilesService],
})
export class ListingsModule {}
