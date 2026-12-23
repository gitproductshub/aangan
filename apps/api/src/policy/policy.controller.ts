import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { POLICY_LOCALES, type PolicyLocale } from '@aangan/validation';
import { PolicyService, type PublicPolicy } from './policy.service.js';

class PolicyQuery {
  @IsOptional()
  @IsIn(POLICY_LOCALES)
  locale?: PolicyLocale;
}

class PolicySideResponse {
  heading!: string;
  points!: string[];
}

class PolicyResponse implements PublicPolicy {
  number!: number;
  version!: string;
  publishedOn!: string;
  terms!: PolicySideResponse[];
  privacy!: PolicySideResponse[];
}

@ApiTags('policy')
@Controller('policy')
export class PolicyController {
  constructor(private readonly policy: PolicyService) {}

  /** The live Terms & Conditions and Privacy Policy in one language. Public. */
  @Get()
  @ApiOkResponse({ type: PolicyResponse })
  live(@Query() query: PolicyQuery): Promise<PublicPolicy> {
    return this.policy.inLanguage(query.locale ?? 'en');
  }
}
