import { type CanActivate, type ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffRight, TeamRole } from '@aangan/validation';
import { FEATURE, type FeatureMark } from '../features/feature.decorator.js';
import { FeaturesService } from '../features/features.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { AuthError } from './auth.errors.js';
import type { AuthMember } from './auth.service.js';

const ROLES = 'aangan:roles';
/** Which roles may use this controller / route. Always together with SessionGuard, RolesGuard after it. */
export const Roles = (...roles: AccountRole[]) => SetMetadata(ROLES, roles);

const RIGHT = 'aangan:staffRight';
/** Staff whose staff role has this right, or one of these, may use the route too (P1 RBAC, Phase 2.5); the others in @Roles as before. */
export const OrStaffWith = (...rights: [StaffRight, ...StaffRight[]]) => SetMetadata(RIGHT, rights);

const TEAM = 'aangan:team';
/** Who of the team of a builder's company may use the route too (Phase 6.4). Without it only the owner: a route says it, never the other way round. */
export const Team = (...roles: (TeamRole | 'OUT')[]) => SetMetadata(TEAM, roles);

/**
 * Role check on the server (P1 RBAC, V5-24, CLAUDE.md section 20 point 4). Deny by default: a route that carries this
 * guard but names no role is closed for everyone. The database's row-level security checks the role once more.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly features: FeaturesService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<AccountRole[] | undefined>(ROLES, [context.getHandler(), context.getClass()]);
    const member = context.switchToHttp().getRequest<{ authMember?: AuthMember }>().authMember;
    // Super Admin / staff whose access was closed (or who locked the account) can log in, but only sees that; nothing opens.
    const closed = (member?.role === 'SUPER_ADMIN' || member?.role === 'STAFF') && member.status !== 'ACTIVE';
    const mark = this.reflector.getAllAndOverride<FeatureMark | undefined>(FEATURE, [context.getHandler(), context.getClass()]);
    // A panel that is closed (waits, demo or plan over, on hold, blocked) is closed here too; what always works stays: plan and payment, help, news, agreements that run (V5-22; Phase 11.8).
    const shut = member !== undefined && member.role !== 'SUPER_ADMIN' && member.role !== 'STAFF' && member.status !== 'ACTIVE' && member.status !== 'DEMO' && mark !== 'ALWAYS';
    const rights = this.reflector.getAllAndOverride<StaffRight[] | undefined>(RIGHT, [context.getHandler(), context.getClass()]);
    const allowed = member !== undefined && (roles?.includes(member.role) || (member.role === 'STAFF' && rights?.some((right) => member.rights.includes(right)) === true));
    const team = this.reflector.getAllAndOverride<(TeamRole | 'OUT')[] | undefined>(TEAM, [context.getHandler(), context.getClass()]);
    const outside = member?.team && !team?.includes(member.team.role);
    if (!member || closed || shut || !allowed || outside) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    // Master Control (Phase 10.5): switched off means off on the server. Super Admin and staff are on no switch.
    if (member.role !== 'SUPER_ADMIN' && member.role !== 'STAFF' && mark !== 'ALWAYS' && this.features.isOff(mark, member)) throw new AuthError('FEATURE_OFF', HttpStatus.FORBIDDEN);
    return true;
  }
}
