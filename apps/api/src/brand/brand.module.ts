import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { BrandAdminService } from './brand-admin.service.js';
import { BrandAdminController, BrandController } from './brand.controller.js';
import { BrandService } from './brand.service.js';

/** Global and without the login: the emails of the login itself carry the name. */
@Global()
@Module({ controllers: [BrandController], providers: [BrandService], exports: [BrandService] })
export class BrandModule {}

@Module({ imports: [AuthModule, ListingsModule], controllers: [BrandAdminController], providers: [BrandAdminService] })
export class BrandAdminModule {}
