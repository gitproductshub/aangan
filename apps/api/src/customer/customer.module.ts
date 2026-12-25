import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EnquiriesModule } from '../enquiries/enquiries.module.js';
import { HelpModule } from '../help/help.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { CustomerController } from './customer.controller.js';
import { CustomerService } from './customer.service.js';
import { FormListsController } from './form-lists.controller.js';
import { CustomerHomeService } from './home.service.js';

/** Customer panel (Part 3). */
@Module({
  imports: [AuthModule, ListingsModule, EnquiriesModule, HelpModule],
  controllers: [CustomerController, FormListsController],
  providers: [CustomerService, CustomerHomeService],
})
export class CustomerModule {}
