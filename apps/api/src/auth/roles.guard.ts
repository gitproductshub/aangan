import { type CanActivate, type ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AccountRole } from '../generated/prisma/client.js';
import { AuthError } from './auth.errors.js';
import type { AuthMember } from './auth.service.js';

const ROLES = 'aangan:roles';
/** Which roles may use this controller / route. Always together with SessionGuard, RolesGuard after it. */
export const Roles = (...roles: AccountRole[]) => SetMetadata(ROLES, roles);

/**
 * Role check on the server (P1 RBAC, V5-24, CLAUDE.md section 20 point 4). Deny by default: a route that carries this
 * guard but names no role is closed for everyone. The database's row-level security checks the role once more.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<AccountRole[] | undefined>(ROLES, [context.getHandler(), context.getClass()]);
    const member = context.switchToHttp().getRequest<{ authMember?: AuthMember }>().authMember;
    // Super Admin / staff whose access was closed (or who locked the account) can log in, but only sees that; nothing opens.
    const closed = (member?.role === 'SUPER_ADMIN' || member?.role === 'STAFF') && member.status !== 'ACTIVE';
    if (!member || closed || !roles?.includes(member.role)) throw new AuthError('NOT_ALLOWED', HttpStatus.FORBIDDEN);
    return true;
  }
}
