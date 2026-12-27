import { ForbiddenException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

describe('NotificationsService — User Isolation & Favorite Crop Personalization', () => {
  const mockLocations: any = {
    resolveLocation: () => ({
      upazila: { id: '1', bn_name: 'দেবিদ্বার' },
      coordinates: { lat: 23.6, lon: 91.0 },
    }),
  };
  const mockWeather: any = {
    getWeather: async () => ({
      data: {
        advisories: [],
        forecastDaily: [
          { precipitationMm: 0 },
          { precipitationMm: 0 },
          { precipitationMm: 0 },
        ],
      },
    }),
  };

  it('scopes saved notifications per userId and prevents another user from marking them read', async () => {
    const mockDb: any = {
      isConnected: () => false,
    };
    const service = new NotificationsService(mockDb, mockLocations, mockWeather);

    await service.createNotification(
      { titleBn: 'রহিমের সেচ', messageBn: 'আজ সেচ দিন', upazilaId: '1' },
      { sub: 'farmer-a', role: 'Farmer' },
    );

    const forA = await service.listNotifications('1', { sub: 'farmer-a', role: 'Farmer' });
    const forB = await service.listNotifications('1', { sub: 'farmer-b', role: 'Farmer' });

    expect(forA.data.notifications.some((n: any) => n.titleBn === 'রহিমের সেচ')).toBe(true);
    expect(forB.data.notifications.some((n: any) => n.titleBn === 'রহিমের সেচ')).toBe(false);
  });

  it('blocks Farmer B from marking Farmer A MongoDB notification as read', async () => {
    const mockDb: any = {
      isConnected: () => true,
      NotificationModel: {
        findById: jest.fn(() => ({
          lean: async () => ({ _id: 'n1', userId: 'farmer-a', titleBn: 'Alert', read: false }),
        })),
      },
    };
    const service = new NotificationsService(mockDb, mockLocations, mockWeather);

    await expect(
      service.markRead('n1', { sub: 'farmer-b', role: 'Farmer' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
