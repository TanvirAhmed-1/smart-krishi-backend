import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import cropsCatalog from '../../data/crops-catalog.json';
import { ProvenanceEnvelope } from '../../common/provenance';
import { JwtActor } from '../../common/security.utils';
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

  async listNotifications(upazilaId?: string, actor?: JwtActor | null): Promise<ProvenanceEnvelope<any>> {
    let targetUpazilaId = upazilaId;
    let userRecord: any = null;

    if (actor?.sub && this.db.isConnected() && this.db.UserModel) {
      userRecord = await this.db.UserModel.findById(actor.sub).lean();
      if (!targetUpazilaId && userRecord?.upazilaId) {
        targetUpazilaId = String(userRecord.upazilaId);
      }
    }

    const resolved = this.locationsService.resolveLocation({ upazilaId: targetUpazilaId || '1' });
    const alerts: any[] = [];
    let weatherBundle: any = null;

    // 1. Live weather alerts for the farmer's upazila
    try {
      const w = await this.weatherService.getWeather(resolved.coordinates.lat, resolved.coordinates.lon);
      weatherBundle = w.data;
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

    if (this.db.isConnected()) {
      // 2. Scope farm tasks to the logged-in user (never leak another farmer's tasks)
      let userFarmIds: string[] = [];
      let publicFarmIds: string[] = [];

      if (this.db.FarmModel) {
        if (actor?.sub) {
          const ownFarms = await this.db.FarmModel.find({ userId: actor.sub }, { _id: 1 }).lean();
          userFarmIds = ownFarms.map((f: any) => String(f._id));
        } else {
          const publicFarms = await this.db.FarmModel.find(
            { $or: [{ userId: { $exists: false } }, { userId: null }] },
            { _id: 1 },
          ).lean();
          publicFarmIds = publicFarms.map((f: any) => String(f._id));
        }
      }

      if (this.db.FarmTaskModel) {
        const taskFilter: Record<string, any> | null = actor?.sub
          ? {
              status: { $in: ['Upcoming', 'Due Today'] },
              $or: [
                { userId: actor.sub },
                ...(userFarmIds.length ? [{ farmId: { $in: userFarmIds } }] : []),
              ],
            }
          : publicFarmIds.length
            ? {
                status: { $in: ['Upcoming', 'Due Today'] },
                farmId: { $in: publicFarmIds },
                $or: [{ userId: { $exists: false } }, { userId: null }],
              }
            : null;

        if (taskFilter) {
          const upcomingTasks = await this.db.FarmTaskModel.find(taskFilter)
            .sort({ scheduledDate: 1 })
            .limit(6)
            .lean();
          for (const t of upcomingTasks as any[]) {
            alerts.push({
              _id: `task-${t._id}`,
              category: 'task',
              severity: 'info',
              titleBn: `খামারের কাজ: ${t.titleBn}`,
              messageBn: `${t.cropNameBn || ''} • নির্ধারিত তারিখ: ${t.scheduledDate}। ${t.instructionsBn || ''}`,
              cropSlug: t.cropSlug,
              read: false,
              sourceType: 'PERSONAL_FARM_TASK',
              createdAt: t.scheduledDate,
            });
          }
        }
      }

      // 3. Personalized alerts for the logged-in user's active crops & favorite crops
      if (actor?.sub) {
        const activeCropSlugs = new Set<string>();
        if (this.db.FarmCropModel && userFarmIds.length) {
          const activeCrops = await this.db.FarmCropModel.find(
            { farmId: { $in: userFarmIds }, status: { $ne: 'Harvested' } },
            { cropSlug: 1, cropNameBn: 1, plantingDate: 1 },
          )
            .limit(5)
            .lean();
          for (const ac of activeCrops as any[]) {
            activeCropSlugs.add(ac.cropSlug);
          }
        }

        const favSlugs: string[] = Array.isArray(userRecord?.favoriteCrops)
          ? userRecord.favoriteCrops
          : [];
        const currentMonth = new Date(Date.now() + 6 * 3600_000).getUTCMonth() + 1;
        const next3Rain = (weatherBundle?.forecastDaily || [])
          .slice(0, 3)
          .reduce((s: number, d: any) => s + (Number(d.precipitationMm) || 0), 0);

        for (const slug of favSlugs.slice(0, 5)) {
          const crop = (cropsCatalog as any[]).find((c) => c.slug === slug);
          if (!crop) continue;
          const isPlantingMonth = Array.isArray(crop.plantingMonths) && crop.plantingMonths.includes(currentMonth);
          const alreadyGrowing = activeCropSlugs.has(slug);

          if (isPlantingMonth && !alreadyGrowing) {
            alerts.push({
              _id: `fav-season-${slug}`,
              upazilaId: resolved.upazila.id,
              category: 'system',
              severity: 'info',
              titleBn: `প্রিয় ফসল "${crop.nameBn}" রোপণের মৌসুম চলছে`,
              messageBn: `${resolved.upazila.bn_name} এলাকায় এখন ${crop.nameBn} চাষ শুরু করার উপযুক্ত সময় — ৫ দিনের আবহাওয়া দেখে খামার শুরু করতে পারেন।`,
              cropSlug: slug,
              read: false,
              sourceType: 'FAVORITE_CROP_SEASON_ALERT',
              createdAt: new Date().toISOString(),
            });
          } else if (next3Rain >= 20 && crop.waterRequirement === 'Low') {
            alerts.push({
              _id: `fav-rain-${slug}`,
              upazilaId: resolved.upazila.id,
              category: 'weather',
              severity: 'warning',
              titleBn: `প্রিয় ফসল "${crop.nameBn}" বৃষ্টির সতর্কতা`,
              messageBn: `আগামী ৩ দিনে প্রায় ${next3Rain.toFixed(1)} মিমি বৃষ্টির সম্ভাবনা আছে — ${crop.nameBn}-এর জমিতে পানি নিষ্কাশন নিশ্চিত করুন।`,
              cropSlug: slug,
              read: false,
              sourceType: 'FAVORITE_CROP_WEATHER_ALERT',
              createdAt: new Date().toISOString(),
            });
          }
        }
      }

      // 4. Saved MongoDB notifications scoped to userId (plus global system alerts without userId)
      const savedFilter: Record<string, any> = actor?.sub
        ? {
            $or: [
              { userId: actor.sub },
              {
                $and: [
                  { $or: [{ userId: { $exists: false } }, { userId: null }] },
                  ...(targetUpazilaId
                    ? [{ $or: [{ upazilaId: targetUpazilaId }, { upazilaId: { $exists: false } }, { upazilaId: '' }] }]
                    : [{}]),
                ],
              },
            ],
          }
        : {
            $and: [
              { $or: [{ userId: { $exists: false } }, { userId: null }] },
              ...(targetUpazilaId
                ? [{ $or: [{ upazilaId: targetUpazilaId }, { upazilaId: { $exists: false } }, { upazilaId: '' }] }]
                : [{}]),
            ],
          };

      const saved = await this.db.NotificationModel?.find(savedFilter)
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
      for (const n of (saved || []) as any[]) {
        alerts.push(n);
      }
    } else {
      const memFiltered = this.memoryNotifications.filter(
        (n) => !n.userId || (actor?.sub && n.userId === actor.sub),
      );
      alerts.push(...memFiltered);
    }

    return {
      data: {
        location: resolved.upazila.bn_name,
        personalized: Boolean(actor?.sub),
        unreadCount: alerts.filter((a) => !a.read).length,
        notifications: alerts,
      },
      provenance: {
        sourceName: 'Smart Krishi Notification Engine (Open-Meteo + Personal Farms, Favorites & MongoDB)',
        sourceUrl: 'https://open-meteo.com/en/docs',
        geographicLevel: 'UPAZILA',
        measurementType: 'ESTIMATE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: ['Weather alerts depend on Open-Meteo model forecasts; farm reminders follow scheduled crop timelines.'],
      },
    };
  }

  async createNotification(
    dto: {
      upazilaId?: string;
      category?: 'weather' | 'task' | 'disease' | 'harvest' | 'market' | 'system';
      severity?: 'info' | 'warning' | 'critical';
      titleBn: string;
      messageBn: string;
      cropSlug?: string;
    },
    actor?: JwtActor | null,
  ) {
    const doc = {
      ...(actor?.sub ? { userId: actor.sub } : {}),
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

  async markRead(id: string, actor?: JwtActor | null) {
    if (id.startsWith('wx-') || id.startsWith('task-') || id.startsWith('fav-')) {
      return { updated: true, transient: true };
    }
    if (this.db.isConnected() && this.db.NotificationModel) {
      const existing: any = await this.db.NotificationModel.findById(id).lean();
      if (!existing) throw new NotFoundException(`Notification ${id} not found`);
      const isAdmin = Boolean(actor && ['Admin', 'Super Admin'].includes(actor.role));
      if (existing.userId && !isAdmin && String(actor?.sub || '') !== String(existing.userId)) {
        throw new ForbiddenException('শুধুমাত্র নিজের নোটিফিকেশন পরিবর্তন করা যাবে।');
      }
      const updated = await this.db.NotificationModel.findByIdAndUpdate(
        id,
        { $set: { read: true } },
        { new: true },
      ).lean();
      return { persistence: 'MONGODB', data: updated };
    }
    const found = this.memoryNotifications.find((n) => n._id === id);
    if (found) found.read = true;
    return { persistence: 'IN_MEMORY_FALLBACK', data: found || { _id: id, read: true } };
  }
}
