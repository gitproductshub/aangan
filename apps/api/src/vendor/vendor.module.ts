import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { AgreementsModule } from '../agreements/agreements.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EnquiriesModule } from '../enquiries/enquiries.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { BoardController } from './board.controller.js';
import { BoardService } from './board.service.js';
import { ServicesController, ShopFilesController } from './services.controller.js';
import { ServicesService } from './services.service.js';
import { ShopController } from './shop.controller.js';
import { ShopFilesService } from './shop-files.service.js';
import { ShopService } from './shop.service.js';

/** The vendor's own panel (Part 8). */
@Module({ imports: [AuthModule, AccountModule, AgreementsModule, EnquiriesModule, ListingsModule], controllers: [BoardController, ShopController, ServicesController, ShopFilesController], providers: [BoardService, ShopService, ServicesService, ShopFilesService] })
export class VendorModule {}
