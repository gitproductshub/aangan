import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { WordsModule } from '../words/words.module.js';
import { AdsController, PlacePricesController } from './ads.controller.js';
import { AdsService } from './ads.service.js';
import { MyPlacesController } from './my-places.controller.js';
import { MyPlacesService } from './my-places.service.js';
import { PlacePricesService } from './place-prices.service.js';

/** Places that members pay for (P1, P2, P4, P6; Phase 11.9): what they cost, what each one has, and the ads Aangan looks at. How it is paid: payments/. */
@Module({ imports: [AuthModule, ListingsModule, WordsModule], controllers: [MyPlacesController, AdsController, PlacePricesController], providers: [PlacePricesService, MyPlacesService, AdsService], exports: [PlacePricesService] })
export class PlacesModule {}
