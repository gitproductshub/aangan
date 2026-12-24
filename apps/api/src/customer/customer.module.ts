import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CustomerController } from './customer.controller.js';
import { CustomerService } from './customer.service.js';
import { FormListsController } from './form-lists.controller.js';

/** Customer panel (Part 3). */
@Module({
  imports: [AuthModule],
  controllers: [CustomerController, FormListsController],
  providers: [CustomerService],
})
export class CustomerModule {}
