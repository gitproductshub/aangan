import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuditLogService } from './audit-log.service.js';
import { BannersController } from './banners.controller.js';
import { BannersService } from './banners.service.js';
import { ControlController } from './control.controller.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { DemoController } from './demo.controller.js';
import { DemoService } from './demo.service.js';
import { CaptchaModule } from '../captcha/captcha.module.js';
import { MapModule } from '../map/map.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { LoginSettingsController } from './login-settings.controller.js';
import { LoginSettingsService } from './login-settings.service.js';
import { MemberToolsController } from './member-tools.controller.js';
import { MemberToolsService } from './member-tools.service.js';
import { NotesController } from './notes.controller.js';
import { NotesService } from './notes.service.js';
import { PolicyModule } from '../policy/policy.module.js';
import { TranslationModule } from '../translation/translation.module.js';
import { DownloadController } from './download.controller.js';
import { DownloadService } from './download.service.js';
import { DeletionsService } from './deletions.service.js';
import { MemberControlController } from './member-control.controller.js';
import { MemberControlService } from './member-control.service.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';
import { PolicyEditorController } from './policy-editor.controller.js';
import { PolicyEditorService } from './policy-editor.service.js';
import { PhoneChangeController } from './phone-change.controller.js';
import { ListsController } from './lists.controller.js';
import { ListsService } from './lists.service.js';
import { ReraController } from './rera.controller.js';
import { ShopsController } from './shops.controller.js';
import { SearchController } from './search.controller.js';
import { PostgresSearch } from '../search/postgres-search.js';
import { SearchService } from '../search/search.service.js';
import { ListingsModule } from '../listings/listings.module.js';
import { SecurityService } from './security.service.js';
import { PrivateDataController } from './private-data.controller.js';
import { PrivateDataService } from './private-data.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SettingsBackController } from './settings-back.controller.js';
import { SettingsBackService } from './settings-back.service.js';
import { StaffController } from './staff.controller.js';
import { StaffRolesService } from './staff-roles.service.js';
import { TeamService } from './team.service.js';
import { TestPanelController } from './test-panel.controller.js';

/** Super Admin panel (Part 2). Every controller here: SessionGuard + RolesGuard + @Roles. */
@Module({
  imports: [AuthModule, AccountModule, PolicyModule, TranslationModule, ListingsModule, MessagingModule, CaptchaModule, MapModule, PaymentsModule],
  controllers: [DashboardController, NotesController, MembersController, MemberControlController, MemberToolsController, PolicyEditorController, DemoController, ControlController, SettingsBackController, LoginSettingsController, StaffController, PhoneChangeController, ReraController, ShopsController, ListsController, SearchController, TestPanelController, BannersController, PrivateDataController, DownloadController],
  providers: [DashboardService, NotesService, MembersService, MemberControlService, DeletionsService, MemberToolsService, PolicyEditorService, DemoService, SecurityService, LoginSettingsService, SettingsBackService, AuditLogService, TeamService, StaffRolesService, ListsService, BannersService, PrivateDataService, DownloadService, { provide: SearchService, useClass: PostgresSearch }],
})
export class AdminModule {}
