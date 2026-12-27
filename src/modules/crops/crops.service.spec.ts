import { NotFoundException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/security.utils';
import { CropsController } from './crops.controller';
import { CropsService } from './crops.service';

describe('CropsService & CropsController — Draft Isolation & Regex Safety', () => {
  const secret = getJwtSecret();

  it('filters out inactive crops by default and safely escapes hostile regex metacharacters', async () => {
    let capturedFilter: any = null;
    const mockDb: any = {
      isConnected: () => true,
      CropModel: {
        find: jest.fn((filter) => {
          capturedFilter = filter;
          return { lean: async () => [] };
        }),
      },
    };
    const service = new CropsService(mockDb, {} as any, {} as any);

    await expect(
      service.findAll({ search: '[unclosed(a+)+$regex*?' }),
    ).resolves.toBeDefined();

    expect(capturedFilter.isActive).toEqual({ $ne: false });
    const searchRx: RegExp = capturedFilter.$and[0].$or[0].nameBn;
    expect(searchRx).toBeInstanceOf(RegExp);
    expect(searchRx.test('[unclosed(a+)+$regex*?')).toBe(true);
  });

  it('throws 404 NotFoundException on findBySlug when crop is marked inactive', async () => {
    const mockDb: any = {
      isConnected: () => true,
      CropModel: {
        findOne: jest.fn(() => ({
          lean: async () => ({ slug: 'draft-crop', nameBn: 'খসড়া ফসল', isActive: false }),
        })),
      },
    };
    const service = new CropsService(mockDb, {} as any, {} as any);

    await expect(service.findBySlug('draft-crop')).rejects.toThrow(NotFoundException);
  });

  it('ignores includeInactive=true for anonymous/Farmer callers and allows it only for Admin JWT', async () => {
    const spyService: any = {
      findAll: jest.fn(async () => ({ data: [] })),
      getCategories: jest.fn(async () => ({ data: [] })),
    };
    const controller = new CropsController(spyService);

    // Anonymous caller passing includeInactive=true
    await controller.findAll(undefined, undefined, undefined, 'true', undefined);
    expect(spyService.findAll).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeInactive: false }),
    );

    // Farmer token passing includeInactive=true
    const farmerJwt = jwt.sign({ sub: 'f1', role: 'Farmer' }, secret);
    await controller.findAll(undefined, undefined, undefined, 'true', `Bearer ${farmerJwt}`);
    expect(spyService.findAll).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeInactive: false }),
    );

    // Admin token passing includeInactive=true
    const adminJwt = jwt.sign({ sub: 'a1', role: 'Admin' }, secret);
    await controller.findAll(undefined, undefined, undefined, 'true', `Bearer ${adminJwt}`);
    expect(spyService.findAll).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeInactive: true }),
    );
  });
});
