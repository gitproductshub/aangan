import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { CompanyController } from './company.controller.js';
import { CompanyService } from './company.service.js';

/** The builder's own panel (Part 6). */
@Module({ imports: [AccountModule, AuthModule, ListingsModule], controllers: [CompanyController], providers: [CompanyService] })
export class BuilderModule {}
