import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MemberToolsController } from './member-tools.controller.js';
import { MemberToolsService } from './member-tools.service.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';

/** Super Admin panel (Part 2). Every controller here: SessionGuard + RolesGuard + @Roles. */
@Module({
  imports: [AuthModule],
  controllers: [MembersController, MemberToolsController],
  providers: [MembersService, MemberToolsService],
})
export class AdminModule {}
