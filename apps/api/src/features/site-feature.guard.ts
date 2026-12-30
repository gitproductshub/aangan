import type { ServerResponse } from 'node:http';
import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SITE_FEATURES, type SiteFeatureKey } from '@aangan/validation';
import { AuthError } from '../auth/auth.errors.js';
import { SessionGuard } from '../auth/session.guard.js';
import { FEATURE } from './feature.decorator.js';
import { FeaturesService } from './features.service.js';

/**
 * A page of the public website that is switched off is off for every visitor. Who is logged in still gets the same open data: his own panel shows a
 * project or a shop with it, and there the switches of his panel count (`RolesGuard`). The pages of the website stay closed for him too.
 */
@Injectable()
export class SiteFeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly features: FeaturesService,
    private readonly session: SessionGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<string | undefined>(FEATURE, [context.getHandler(), context.getClass()]);
    if (!key || !Object.hasOwn(SITE_FEATURES, key) || !this.features.siteLook(key as SiteFeatureKey)) return true;
    const http = context.switchToHttp();
    const res = http.getResponse<ServerResponse>();
    const look = await this.session.resolve(http.getRequest(), { append: (name, value) => void res.appendHeader(name, value) }, false);
    if (look && !look.locked) return true;
    throw new AuthError('FEATURE_OFF', HttpStatus.FORBIDDEN);
  }
}
