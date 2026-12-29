import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { ServicesController, ShopFilesController } from './services.controller.js';
import { ServicesService } from './services.service.js';
import { ShopController } from './shop.controller.js';
import { ShopFilesService } from './shop-files.service.js';
import { ShopService } from './shop.service.js';

/** The vendor's own panel (Part 8). */
@Module({ imports: [AuthModule, AccountModule, ListingsModule], controllers: [ShopController, ServicesController, ShopFilesController], providers: [ShopService, ServicesService, ShopFilesService] })
export class VendorModule {}
