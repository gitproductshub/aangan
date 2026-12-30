import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module.js';
import { TicketNewsService } from './ticket-news.service.js';

/** On its own, because the page of a property tells who reported it too (`ListingsModule`), and tickets need the properties. */
@Module({ imports: [MessagingModule], providers: [TicketNewsService], exports: [TicketNewsService] })
export class TicketNewsModule {}
