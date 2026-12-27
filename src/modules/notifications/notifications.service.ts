import { Injectable, NotFoundException } from '@nestjs/common';
import { ProvenanceEnvelope } from '../../common/provenance';
import { DatabaseService } from '../database/database.service';
import { LocationsService } from '../locations/locations.service';
import { WeatherService } from '../weather/weather.service';

@Injectable()
export class NotificationsService {
  private readonly memoryNotifications: any[] = [];

  constructor(
    private readonly db: DatabaseService,
    private readonly locationsService: LocationsService,
    private readonly weatherService: WeatherService,
  ) {}

  async listNotifications(upazilaId?: string): Promise<ProvenanceEnvelope<any>> {
    const resolved = this.locationsService.resolveLocation({ upazilaId: upazilaId || '1' });
    const alerts: any[] = [];

    // 1. Live weather alerts
    try {
      const w = await this.weatherService.getWeather(resolved.coordinates.lat, resolved.coordinates.lon);
      for (const adv of w.data.advisories || []) {
        alerts.push({
          _id: `wx-${adv.code}`,
          upazilaId: resolved.upazila.id,
          category: 'weather',
          severity: adv.severity === 'HIGH' ? 'critical' : adv.severity === 'MEDIUM' ? 'warning' : 'info',
          titleBn: `${resolved.upazila.bn_name}: ${adv.titleBn}`,
          messageBn: `${adv.reasonBn} করণীয়: ${adv.recommendedActionBn}`,
          read: false,
          sourceType: 'LIVE_OPEN_METEO_ADVISORY',
          createdAt: new Date().toISOString(),
        });
      }
    } catch {
      // ignore live weather error
    }

    // 2. Due / upcoming farm tasks
    if (this.db.isConnected() && this.db.FarmTaskModel) {
      const upcomingTasks = await this.db.FarmTaskModel.find({
        status: { $in: ['Upcoming', 'Due Today'] },
      })
        .sort({ scheduledDate: 1 })
        .limit(5)
        .lean();
      for (const t of upcomingTasks as any[]) {
        alerts.push({
          _id: `task-${t._id}`,
          category: 'task',
          severity: 'info',
          titleBn: `কাজের তাগিদ: ${t.titleBn}`,
          messageBn: `${t.cropNameBn || ''} • নির্ধারিত তারিখ: ${t.scheduledDate}। ${t.instructionsBn || ''}`,
          cropSlug: t.cropSlug,
          read: false,
          sourceType: 'FARM_TASK_REMINDER',
          createdAt: t.scheduledDate,
        });
      }

      const saved = await this.db.NotificationModel?.find(
        upazilaId ? { $or: [{ upazilaId }, { upazilaId: { $exists: false } }, { upazilaId: '' }] } : {},
      )
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
      for (const n of (saved || []) as any[]) {
        alerts.push(n);
      }
    } else {
      alerts.push(...this.memoryNotifications);
    }

    return {
      data: {
        location: resolved.upazila.bn_name,
        unreadCount: alerts.filter((a) => !a.read).length,
        notifications: alerts,
      },
      provenance: {
        sourceName: 'Smart Krishi Notification Engine (Open-Meteo + FarmTasks + MongoDB)',
        sourceUrl: 'https://open-meteo.com/en/docs',
        geographicLevel: 'UPAZILA',
        measurementType: 'ESTIMATE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: ['Weather alerts depend on Open-Meteo model forecasts; farm reminders follow scheduled crop timelines.'],
      },
    };
  }

  async createNotification(dto: {
    upazilaId?: string;
    category?: 'weather' | 'task' | 'disease' | 'harvest' | 'market' | 'system';
    severity?: 'info' | 'warning' | 'critical';
    titleBn: string;
    messageBn: string;
    cropSlug?: string;
  }) {
    const doc = {
      upazilaId: dto.upazilaId || '',
      category: dto.category || 'system',
      severity: dto.severity || 'info',
      titleBn: dto.titleBn,
      messageBn: dto.messageBn,
      cropSlug: dto.cropSlug,
      read: false,
    };
    if (this.db.isConnected() && this.db.NotificationModel) {
      const created = await this.db.NotificationModel.create(doc);
      return { persistence: 'MONGODB', data: created };
    }
    const mem = { _id: `notif-${Date.now()}`, ...doc, createdAt: new Date().toISOString() };
    this.memoryNotifications.unshift(mem);
    return { persistence: 'IN_MEMORY_FALLBACK', data: mem };
  }

  async markRead(id: string) {
    if (id.startsWith('wx-') || id.startsWith('task-')) {
      return { updated: true, transient: true };
    }
    if (this.db.isConnected() && this.db.NotificationModel) {
      const updated = await this.db.NotificationModel.findByIdAndUpdate(
        id,
        { $set: { read: true } },
        { new: true },
      ).lean();
      if (!updated) throw new NotFoundException(`Notification ${id} not found`);
      return { persistence: 'MONGODB', data: updated };
    }
    const found = this.memoryNotifications.find((n) => n._id === id);
    if (found) found.read = true;
    return { persistence: 'IN_MEMORY_FALLBACK', data: found || { _id: id, read: true } };
  }
}
