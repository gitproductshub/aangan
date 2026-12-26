import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EnquiriesModule } from '../enquiries/enquiries.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { BrokerProfileController } from './broker-profile.controller.js';
import { BrokerProfileService } from './broker-profile.service.js';
import { ClaimsController } from './claims.controller.js';
import { ClaimsService } from './claims.service.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { DealsController } from './deals.controller.js';
import { DealsService } from './deals.service.js';
import { DiaryContactsService } from './diary/diary-contacts.service.js';
import { DiaryController } from './diary/diary.controller.js';
import { DiaryFilesService } from './diary/diary-files.service.js';
import { DiaryNotesService } from './diary/diary-notes.service.js';
import { DiaryPropertyService } from './diary/diary-property.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

/** The broker's own panel (Part 5). */
@Module({ imports: [AuthModule, EnquiriesModule, ListingsModule], controllers: [BrokerProfileController, ClaimsController, CustomersController, DealsController, DiaryController, ReportsController], providers: [BrokerProfileService, ClaimsService, CustomersService, DealsService, DiaryContactsService, DiaryNotesService, DiaryPropertyService, DiaryFilesService, ReportsService] })
export class BrokerModule {}
