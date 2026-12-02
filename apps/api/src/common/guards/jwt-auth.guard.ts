import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC } from '../decorators/auth.decorators';
import type { AuthedRequest, JwtPayload } from '../types';

/**
 * Global guard: every route requires a valid access token unless marked
 * @Public(). Public routes still decode a token when present (e.g. to show
 * "is favourite" on listings).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;

    if (token) {
      try {
        const payload = await this.jwt.verifyAsync<JwtPayload>(token);
        req.user = { id: payload.sub, platformRole: payload.role };
      } catch {
        if (!isPublic) throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: 'Access token is invalid or expired' });
      }
    }

    if (!isPublic && !req.user) {
      throw new UnauthorizedException({ code: 'UNAUTHENTICATED', message: 'Authentication required' });
    }
    return true;
  }
}
