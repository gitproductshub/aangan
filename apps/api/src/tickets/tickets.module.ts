import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { HelpArticlesController } from './help-articles.controller.js';
import { MyTicketsController } from './my-tickets.controller.js';
import { MyTicketsService } from './my-tickets.service.js';
import { TeamTicketsController } from './team-tickets.controller.js';
import { TeamTicketsService } from './team-tickets.service.js';
import { TicketAgreementsController } from './ticket-agreements.controller.js';
import { TicketAgreementsService } from './ticket-agreements.service.js';
import { TicketCloserService } from './ticket-closer.service.js';
import { TicketFilesService } from './ticket-files.service.js';
import { TicketNewsService } from './ticket-news.service.js';
import { TicketWorkService } from './ticket-work.service.js';

/** Support: the tickets of the members and the help page (Common p4; Part 9). */
@Module({ imports: [AuthModule, ListingsModule, MessagingModule], controllers: [MyTicketsController, TeamTicketsController, TicketAgreementsController, HelpArticlesController], providers: [TicketAgreementsService, MyTicketsService, TeamTicketsService, TicketWorkService, TicketFilesService, TicketNewsService, TicketCloserService], exports: [TeamTicketsService, TicketNewsService] })
export class TicketsModule {}
