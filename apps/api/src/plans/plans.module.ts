import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FreeListingsService } from '../listings/free-listings.service.js';
import { VideoMinutesService } from '../listings/video-minutes.service.js';
import { MyPlanService } from './my-plan.service.js';
import { PlanClock } from './plan-clock.service.js';
import { MyPlanController, PlansController } from './plans.controller.js';
import { PlansService } from './plans.service.js';

/** The plans (Part 11): what each has, and what a member may do with his. */
@Module({
  imports: [AuthModule],
  controllers: [PlansController, MyPlanController],
  providers: [PlansService, MyPlanService, PlanClock, FreeListingsService, VideoMinutesService],
  exports: [PlansService, MyPlanService, FreeListingsService, VideoMinutesService],
})
export class PlansModule {}
