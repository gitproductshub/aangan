import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ChangedTexts } from './changed-texts.service.js';
import { TextsAdminService } from './texts-admin.service.js';
import { TextsController } from './texts.controller.js';

/** Global and without the login: the emails of the login itself need it. */
@Global()
@Module({ providers: [ChangedTexts], exports: [ChangedTexts] })
export class TextsModule {}

@Module({ imports: [AuthModule], controllers: [TextsController], providers: [TextsAdminService] })
export class TextsAdminModule {}
