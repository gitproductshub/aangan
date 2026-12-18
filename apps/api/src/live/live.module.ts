import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LiveController } from './live.controller.js';

/** The live line route. The event bus itself is LiveEventsModule (global). */
@Module({ imports: [AuthModule], controllers: [LiveController] })
export class LiveModule {}
