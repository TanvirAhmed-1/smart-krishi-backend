import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret, JwtActor } from '../../common/security.utils';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('অনুগ্রহ করে আগে লগইন করুন (Bearer token missing)।');
    }
    try {
      const token = authHeader.slice(7).trim();
      const decoded = jwt.verify(token, getJwtSecret()) as JwtActor;
      req.user = decoded;
      return true;
    } catch {
      throw new UnauthorizedException('সেশন মেয়াদোত্তীর্ণ বা অবৈধ টোকেন।');
    }
  }
}
