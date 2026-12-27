import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/security.utils';
import { AdminGuard } from './admin.guard';

function mockContext(authorization?: string) {
  const req: Record<string, any> = {
    headers: authorization ? { authorization } : {},
  };
  return {
    req,
    ctx: {
      switchToHttp: () => ({ getRequest: () => req }),
    } as any,
  };
}

describe('AdminGuard — Authentication & Role Authorization', () => {
  const guard = new AdminGuard();
  const secret = getJwtSecret();

  it('throws 401 UnauthorizedException when Bearer token is missing', () => {
    const { ctx } = mockContext();
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('throws 401 UnauthorizedException when JWT signature is invalid', () => {
    const badToken = jwt.sign({ sub: 'u1', role: 'Admin' }, 'wrong-secret');
    const { ctx } = mockContext(`Bearer ${badToken}`);
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('throws 403 ForbiddenException when valid token belongs to Farmer role', () => {
    const farmerToken = jwt.sign({ sub: 'u2', role: 'Farmer' }, secret, { expiresIn: '1h' });
    const { ctx } = mockContext(`Bearer ${farmerToken}`);
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('allows valid Admin token and attaches decoded actor to request', () => {
    const adminToken = jwt.sign({ sub: 'admin-1', role: 'Admin' }, secret, { expiresIn: '1h' });
    const { ctx, req } = mockContext(`Bearer ${adminToken}`);
    expect(guard.canActivate(ctx)).toBe(true);
    expect(req.user).toMatchObject({ sub: 'admin-1', role: 'Admin' });
  });
});
