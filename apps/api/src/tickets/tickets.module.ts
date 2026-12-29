import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { HelpArticlesController } from './help-articles.controller.js';
import { MyTicketsController } from './my-tickets.controller.js';
import { MyTicketsService } from './my-tickets.service.js';
import { TicketFilesService } from './ticket-files.service.js';

/** Support: the tickets of the members and the help page (Common p4; Part 9). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [MyTicketsController, HelpArticlesController], providers: [MyTicketsService, TicketFilesService] })
export class TicketsModule {}
