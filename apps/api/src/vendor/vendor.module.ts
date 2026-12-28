import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { ShopController } from './shop.controller.js';
import { ShopService } from './shop.service.js';

/** The vendor's own panel (Part 8). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [ShopController], providers: [ShopService] })
export class VendorModule {}
