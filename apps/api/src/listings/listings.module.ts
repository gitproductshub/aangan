import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MyListingsController } from './my-listings.controller.js';
import { MyListingsService } from './my-listings.service.js';

/** Properties (Common p3): adding them; approval and Live come with Phase 3.4. */
@Module({
  imports: [AuthModule],
  controllers: [MyListingsController],
  providers: [MyListingsService],
})
export class ListingsModule {}
