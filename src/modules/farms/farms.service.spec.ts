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

  it('prevents Farmer B from adding crops or reading expenses of Farmer A private farm', async () => {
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
      {
        generateSchedule: () => ({ data: { tasks: [] } }),
      } as any,
    );

    const created = await service.createFarm(
      { farmName: 'করিমের জমি', upazilaId: '1', area: 1 },
      { sub: 'farmer-a', role: 'Farmer', fullName: 'করিম' },
    );
    const farmId = created.data._id;

    await expect(
      service.addCropToFarm(
        farmId,
        { cropSlug: 'potato', plantingDate: '2026-12-27' },
        { sub: 'farmer-b', role: 'Farmer' },
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.listExpenses(farmId, { sub: 'farmer-b', role: 'Farmer' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.addCropToFarm(
        farmId,
        { cropSlug: 'potato', plantingDate: '2026-12-27' },
        { sub: 'farmer-a', role: 'Farmer' },
      ),
    ).resolves.toMatchObject({ persistence: 'IN_MEMORY_FALLBACK' });
  });
});
