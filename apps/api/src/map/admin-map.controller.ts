import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { CleanText, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { askOf, mapAnswer, MapSearchQuery } from './map.controller.js';
import { type FoundPlaces, MAP_PROVIDER, MapService } from './map.service.js';
import { MAP_PROVIDERS, type MapLook, type MapProviderId } from './map.types.js';

interface MapSetting {
  provider: MapProviderId;
  /** Another one than `provider` = that one has a problem now, the free map takes over. */
  inUse: MapProviderId;
  /** The ones whose key is set. */
  available: MapProviderId[];
  defaults: { provider: MapProviderId };
}

class ProviderBody {
  @IsIn(MAP_PROVIDERS)
  provider!: MapProviderId;
}
class ChangeBody extends ProviderBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class TrySearchQuery extends MapSearchQuery {
  @IsIn(MAP_PROVIDERS)
  provider!: MapProviderId;
}

/** Aangan control > Map: which company draws the map and finds the places (owner, 25/12/2026). */
@ApiTags('admin')
@Controller('admin/map')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class AdminMapController {
  constructor(
    private readonly map: MapService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  async setting(): Promise<MapSetting> {
    const [provider, inUse] = await Promise.all([this.map.provider(), this.map.inUse()]);
    return { provider, inUse, available: this.map.available(), defaults: { provider: MAP_PROVIDER } };
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(@CurrentMember() admin: AuthMember, @Body() { provider, reason }: ChangeBody): Promise<void> {
    await this.map.change({ userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason }, provider);
  }

  /** One company as it really is, before it is chosen. */
  @Get('look')
  look(@Query() { provider }: ProviderBody): Promise<MapLook> {
    return mapAnswer(this.map.tryOut(provider, 'opened', (adapter) => adapter.look()));
  }

  @Get('search')
  search(@Query() query: TrySearchQuery): Promise<FoundPlaces> {
    return mapAnswer(this.map.tryOut(query.provider, 'searched', async (adapter) => ({ provider: adapter.id, places: await adapter.search(askOf(query)) })));
  }
}
