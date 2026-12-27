import { ForbiddenException } from '@nestjs/common';
import { FarmsService } from './farms.service';

describe('FarmsService — User Ownership & Cross-User IDOR Protection', () => {
  it('prevents Farmer B from deleting a farm owned by Farmer A (IDOR protection)', async () => {
    const service = new FarmsService(
      { isConnected: () => false } as any,
      {
        resolveLocation: () => ({
          upazila: { id: '1', bn_name: 'দেবিদ্বার' },
          district: { bn_name: 'কুমিল্লা' },
          aez: { code: 'AEZ-19' },
          coordinates: { lat: 23.6, lon: 91.0 },
        }),
      } as any,
      {} as any,
    );

    const created = await service.createFarm(
      { farmName: 'রহিমের জমি', upazilaId: '1', area: 2 },
      { sub: 'farmer-a', role: 'Farmer', fullName: 'রহিম' },
    );
    const farmId = created.data._id;

    // Anonymous caller blocked
    await expect(service.deleteFarm(farmId, null)).rejects.toThrow(ForbiddenException);

    // Different farmer blocked
    await expect(
      service.deleteFarm(farmId, { sub: 'farmer-b', role: 'Farmer' }),
    ).rejects.toThrow(ForbiddenException);

    // Owner succeeds
    await expect(
      service.deleteFarm(farmId, { sub: 'farmer-a', role: 'Farmer' }),
    ).resolves.toMatchObject({ deleted: true });
  });
});
