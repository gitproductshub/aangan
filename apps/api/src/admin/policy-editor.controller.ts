import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { LIMITS, POLICY_DOCS, type PolicyDoc, type PolicySection, type PolicySide, type PolicyTexts } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { type ListPage, ListQuery } from '../common/list-page.js';
import { IsPolicyEnglish, IsPolicySection } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import {
  type DraftView,
  PolicyEditorService,
  type PolicyEditorView,
  type PolicyVersionRow,
  type PolicyVersionTexts,
  SECTION_CHANGES,
  type SectionChange,
} from './policy-editor.service.js';
import type { PolicyVersionView } from '../policy/policy.service.js';

const MAX_REV = 2_147_483_647;

class ChangeBody {
  /** The draft the screen shows; 0 = no draft yet. */
  @IsInt()
  @Min(0)
  @Max(MAX_REV - 1)
  rev!: number;

  @IsIn(POLICY_DOCS)
  doc!: PolicyDoc;

  @IsIn(SECTION_CHANGES)
  change!: SectionChange;

  @IsInt()
  @Min(0)
  @Max(LIMITS.policySections)
  index!: number;

  /** save / add need exactly one of the two. The section in English only: Hindi and Gujarati come automatically. */
  @ValidateIf((b: ChangeBody) => b.english !== undefined || ((b.change === 'save' || b.change === 'add') && b.section === undefined))
  @IsPolicyEnglish()
  english?: PolicySide;

  /** The section in all three languages, written by Super Admin himself: kept as it is. */
  @ValidateIf((b: ChangeBody) => b.section !== undefined)
  @IsPolicySection()
  section?: PolicySection;
}

class TranslateBody {
  @IsInt()
  @Min(1)
  @Max(MAX_REV - 1)
  rev!: number;
}

class PublishBody {
  @IsInt()
  @Min(1)
  @Max(MAX_REV)
  rev!: number;

  /** true = every member agrees again; false = only a small fix, nobody is asked for it. */
  @IsBoolean()
  askAgain!: boolean;
}

class PolicyVersionResponse implements PolicyVersionView {
  number!: number;
  publishedOn!: string;
}
class PolicyVersionTextsResponse extends PolicyVersionResponse implements PolicyVersionTexts {
  texts!: PolicyTexts;
}
class DraftResponse implements DraftView {
  rev!: number;
  savedAt!: string;
  texts!: PolicyTexts;
}
class PolicyEditorResponse implements PolicyEditorView {
  live!: PolicyVersionTextsResponse;
  draft!: DraftResponse | null;
}
class PolicyVersionRowResponse extends PolicyVersionResponse implements PolicyVersionRow {
  id!: string;
  publishedAt!: string;
  publishedBy!: string | null;
}
class PolicyVersionsResponse implements ListPage<PolicyVersionRow> {
  items!: PolicyVersionRowResponse[];
  nextCursor!: string | null;
  total!: number;
}

/**
 * Super Admin > Settings > Edit Terms & Privacy (owner, 23 Dec 2026; Phase 2.2a). Only publishing needs a fresh
 * authenticator check (403 TWO_FACTOR_REQUIRED -> POST admin/2fa/confirm, then again): members never see a draft.
 */
@ApiTags('admin')
@Controller('admin/policy')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class PolicyEditorController {
  constructor(private readonly editor: PolicyEditorService) {}

  @Get()
  @ApiOkResponse({ type: PolicyEditorResponse })
  view(@CurrentMember() admin: AuthMember): Promise<PolicyEditorView> {
    return this.editor.view(admin);
  }

  @Post('draft')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DraftResponse })
  change(@CurrentMember() admin: AuthMember, @Body() body: ChangeBody): Promise<DraftView> {
    if (body.english && body.section) throw new BadRequestException();
    return this.editor.change(admin, body);
  }

  /** "Try again" when Hindi and Gujarati did not come with the save. */
  @Post('draft/translate')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: DraftResponse })
  translate(@CurrentMember() admin: AuthMember, @Body() body: TranslateBody): Promise<DraftView> {
    return this.editor.translate(admin, body.rev);
  }

  @Post('draft/discard')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async discard(@CurrentMember() admin: AuthMember): Promise<void> {
    await this.editor.discard(admin);
  }

  @Post('publish')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PolicyVersionResponse })
  publish(@CurrentMember() admin: AuthMember, @Body() body: PublishBody): Promise<PolicyVersionView> {
    return this.editor.publish(admin, body);
  }

  @Get('versions')
  @ApiOkResponse({ type: PolicyVersionsResponse })
  versions(@CurrentMember() admin: AuthMember, @Query() query: ListQuery): Promise<ListPage<PolicyVersionRow>> {
    return this.editor.versions(admin, query);
  }

  @Get('versions/:id')
  @ApiOkResponse({ type: PolicyVersionTextsResponse })
  version(@CurrentMember() admin: AuthMember, @Param('id', ParseUUIDPipe) id: string): Promise<PolicyVersionTexts> {
    return this.editor.version(admin, id);
  }
}
