import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';

/** Super Admin panel (Part 2). Every controller here: SessionGuard + RolesGuard + @Roles. */
@Module({
  imports: [AuthModule],
  controllers: [MembersController],
  providers: [MembersService],
})
export class AdminModule {}
