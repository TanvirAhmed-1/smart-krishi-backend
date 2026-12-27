import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret, JwtActor } from '../../common/security.utils';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('অ্যাডমিন অনুমোদন প্রয়োজন (Bearer token missing)');
    }
    try {
      const token = authHeader.slice(7).trim();
      const decoded = jwt.verify(token, getJwtSecret()) as JwtActor;
      if (!['Admin', 'Super Admin'].includes(decoded.role)) {
        throw new ForbiddenException('শুধুমাত্র Admin এই কাজটি করতে পারবেন।');
      }
      req.user = decoded;
      return true;
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new UnauthorizedException('অবৈধ বা মেয়াদোত্তীর্ণ অ্যাডমিন টোকেন।');
    }
  }
}
