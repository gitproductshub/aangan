import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { HelpArticlesController } from './help-articles.controller.js';
import { MyTicketsController } from './my-tickets.controller.js';
import { MyTicketsService } from './my-tickets.service.js';
import { TeamTicketsController } from './team-tickets.controller.js';
import { TeamTicketsService } from './team-tickets.service.js';
import { TicketAgreementsController } from './ticket-agreements.controller.js';
import { TicketAgreementsService } from './ticket-agreements.service.js';
import { TicketCloserService } from './ticket-closer.service.js';
import { TicketFilesService } from './ticket-files.service.js';
import { TicketNewsModule } from './ticket-news.module.js';
import { TicketWorkService } from './ticket-work.service.js';

/** Support: the tickets of the members and the help page (Common p4; Part 9). */
@Module({ imports: [AuthModule, ListingsModule, TicketNewsModule], controllers: [MyTicketsController, TeamTicketsController, TicketAgreementsController, HelpArticlesController], providers: [TicketAgreementsService, MyTicketsService, TeamTicketsService, TicketWorkService, TicketFilesService, TicketCloserService], exports: [TicketFilesService, TeamTicketsService, TicketWorkService, TicketNewsModule] })
export class TicketsModule {}
