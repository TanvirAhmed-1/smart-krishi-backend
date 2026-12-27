import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { JwtActor } from '../../common/security.utils';
import cropsCatalog from '../../data/crops-catalog.json';
import { DatabaseService } from '../database/database.service';
import { LocationsService } from '../locations/locations.service';
import { TasksService } from '../tasks/tasks.service';

export interface CreateFarmDto {
  farmerName?: string;
  farmName: string;
  upazilaId: string;
  lat?: number;
  lon?: number;
  area: number;
  unit?: 'decimal' | 'bigha' | 'acre' | 'hectare';
  landType?: 'High' | 'Medium High' | 'Medium Low' | 'Low';
  soilTypeBn?: string;
  soilPh?: number;
  irrigationAvailable?: boolean;
  waterSource?: string;
}

export interface AddFarmCropDto {
  cropSlug: string;
  varietyName?: string;
  plantingDate: string;
  area?: number;
  unit?: string;
  notes?: string;
}

export interface AddFarmExpenseDto {
  cropSlug?: string;
  category: 'Seed' | 'Fertilizer' | 'Pesticide' | 'Irrigation' | 'Labor' | 'LandPrep' | 'Other';
  amountBdt: number;
  note?: string;
}

export interface AddFarmHarvestDto {
  cropSlug: string;
  harvestedKg: number;
  actualPriceBdtPerKg: number;
  harvestDate?: string;
  marketName?: string;
  area?: number;
  unit?: string;
  notes?: string;
}

export interface StartCultivationDto {
  farmId?: string;
  farmName?: string;
  upazilaId?: string;
  cropSlug: string;
  varietyName?: string;
  plantingDate: string;
  area: number;
  unit?: 'decimal' | 'bigha' | 'acre' | 'hectare';
  landType?: 'High' | 'Medium High' | 'Medium Low' | 'Low';
}

@Injectable()
export class FarmsService {
  private readonly memoryFarms: any[] = [];
  private readonly memoryCrops: any[] = [];
  private readonly memoryExpenses: any[] = [];
  private readonly memoryHarvests: any[] = [];

  constructor(
    private readonly db: DatabaseService,
    private readonly locationsService: LocationsService,
    private readonly tasksService: TasksService,
  ) {}

  private assertFarmOwnership(farm: any, actor?: JwtActor | null) {
    if (!farm?.userId) return; // Unowned public demo farm
    if (!actor) {
      throw new ForbiddenException('এই খামারের তথ্য পরিবর্তন করতে লগইন করা আবশ্যক।');
    }
    const isAdmin = ['Admin', 'Super Admin'].includes(actor.role);
    if (!isAdmin && String(farm.userId) !== String(actor.sub)) {
      throw new ForbiddenException('আপনি শুধুমাত্র নিজের খামারের তথ্য পরিবর্তন বা মুছতে পারবেন।');
    }
  }

  async createFarm(dto: CreateFarmDto, actor?: JwtActor | null) {
    const resolved = this.locationsService.resolveLocation({
      upazilaId: dto.upazilaId,
      lat: dto.lat,
      lon: dto.lon,
    });

    const doc = {
      ...(actor?.sub ? { userId: actor.sub } : {}),
      farmerName: dto.farmerName || actor?.fullName || 'কৃষক বন্ধু',
      farmName: dto.farmName,
      upazilaId: resolved.upazila.id,
      upazilaBn: resolved.upazila.bn_name,
      districtBn: resolved.district.bn_name,
      aezCode: resolved.aez.code,
      lat: resolved.coordinates.lat,
      lon: resolved.coordinates.lon,
      area: Number(dto.area) || 1,
      unit: dto.unit || 'bigha',
      landType: dto.landType || 'Medium High',
      soilTypeBn: dto.soilTypeBn || 'দোআঁশ',
      soilPh: dto.soilPh ?? null,
      irrigationAvailable: dto.irrigationAvailable ?? true,
      waterSource: dto.waterSource || 'গভীর/অগভীর নলকূপ',
    };

    if (this.db.isConnected() && this.db.FarmModel) {
      const saved = await this.db.FarmModel.create(doc);
      return { persistence: 'MONGODB', data: saved };
    }

    const memDoc = { _id: `mem-${Date.now()}`, ...doc, createdAt: new Date().toISOString() };
    this.memoryFarms.unshift(memDoc);
    return { persistence: 'IN_MEMORY_FALLBACK', data: memDoc };
  }

  async listFarms(actor?: JwtActor | null) {
    const isAdmin = Boolean(actor && ['Admin', 'Super Admin'].includes(actor.role));
    if (this.db.isConnected() && this.db.FarmModel) {
      const filter = isAdmin
        ? {}
        : actor?.sub
          ? { $or: [{ userId: actor.sub }, { userId: { $exists: false } }, { userId: null }] }
          : { $or: [{ userId: { $exists: false } }, { userId: null }] };
      const farms = await this.db.FarmModel.find(filter).sort({ createdAt: -1 }).lean();
      return { persistence: 'MONGODB', data: farms };
    }
    const mem = isAdmin
      ? this.memoryFarms
      : this.memoryFarms.filter((f) => !f.userId || f.userId === actor?.sub);
    return { persistence: 'IN_MEMORY_FALLBACK', data: mem };
  }

  async deleteFarm(id: string, actor?: JwtActor | null) {
    if (this.db.isConnected() && this.db.FarmModel) {
      const existing = await this.db.FarmModel.findById(id).lean();
      if (!existing) throw new NotFoundException(`Farm ${id} not found`);
      this.assertFarmOwnership(existing, actor);
      await this.db.FarmModel.findByIdAndDelete(id);
      await Promise.all([
        this.db.FarmCropModel?.deleteMany({ farmId: id }),
        this.db.FarmExpenseModel?.deleteMany({ farmId: id }),
        this.db.FarmTaskModel?.deleteMany({ farmId: id }),
        this.db.FarmHarvestModel?.deleteMany({ farmId: id }),
      ]);
      return { persistence: 'MONGODB', deleted: true };
    }
    const idx = this.memoryFarms.findIndex((f) => f._id === id);
    if (idx < 0) throw new NotFoundException(`Farm ${id} not found`);
    this.assertFarmOwnership(this.memoryFarms[idx], actor);
    this.memoryFarms.splice(idx, 1);
    return { persistence: 'IN_MEMORY_FALLBACK', deleted: true };
  }

  private async assertFarmIdAccess(farmId: string, actor?: JwtActor | null) {
    if (this.db.isConnected() && this.db.FarmModel) {
      const farm = await this.db.FarmModel.findById(farmId).lean();
      if (farm) this.assertFarmOwnership(farm, actor);
    } else {
      const memFarm = this.memoryFarms.find((f) => f._id === farmId);
      if (memFarm) this.assertFarmOwnership(memFarm, actor);
    }
  }

  private async getAccessibleFarmIds(actor?: JwtActor | null): Promise<Set<string> | null> {
    if (actor && ['Admin', 'Super Admin'].includes(actor.role)) return null;
    const { data } = await this.listFarms(actor);
    return new Set((data || []).map((f: any) => String(f._id)));
  }

  async addCropToFarm(farmId: string, dto: AddFarmCropDto, actor?: JwtActor | null) {
    await this.assertFarmIdAccess(farmId, actor);
    const crop = (cropsCatalog as any[]).find((c) => c.slug === dto.cropSlug);
    if (!crop) throw new NotFoundException(`Crop '${dto.cropSlug}' not found`);

    const plantingDate = dto.plantingDate || new Date().toISOString().slice(0, 10);
    const area = Number(dto.area) || 1;
    const unit = (dto.unit as any) || 'bigha';

    const doc = {
      farmId,
      cropSlug: crop.slug,
      cropNameBn: crop.nameBn,
      varietyName: dto.varietyName || crop.varieties?.[0]?.nameBn || '',
      plantingDate,
      area,
      unit,
      status: 'Growing',
      notes: dto.notes || '',
    };

    const generated = this.tasksService.generateSchedule({
      cropSlug: crop.slug,
      plantingDate,
      area,
      unit,
    });

    let ownerUserId: string | undefined = actor?.sub;
    if (!ownerUserId && this.db.isConnected() && this.db.FarmModel) {
      const parentFarm: any = await this.db.FarmModel.findById(farmId).lean();
      if (parentFarm?.userId) ownerUserId = String(parentFarm.userId);
    }

    if (this.db.isConnected() && this.db.FarmCropModel) {
      const saved = await this.db.FarmCropModel.create(doc);
      if (this.db.FarmTaskModel && generated.data.tasks.length) {
        await this.db.FarmTaskModel.insertMany(
          generated.data.tasks.map((t: any) => ({
            ...(ownerUserId ? { userId: ownerUserId } : {}),
            farmId,
            cropSlug: crop.slug,
            cropNameBn: crop.nameBn,
            titleBn: t.titleBn,
            instructionsBn: t.instructionsBn,
            scheduledDate: t.scheduledDate,
            stageBn: t.stageBn,
            taskType: t.taskType,
            status: 'Upcoming',
          })),
        );
      }
      return { persistence: 'MONGODB', data: saved, tasksCreated: generated.data.tasks.length };
    }

    const memDoc = { _id: `crop-${Date.now()}`, ...doc, createdAt: new Date().toISOString() };
    this.memoryCrops.unshift(memDoc);
    return { persistence: 'IN_MEMORY_FALLBACK', data: memDoc, tasksCreated: generated.data.tasks.length };
  }

  async listFarmCrops(farmId?: string, actor?: JwtActor | null) {
    const allowedIds = await this.getAccessibleFarmIds(actor);
    if (farmId && allowedIds && !allowedIds.has(String(farmId))) {
      throw new ForbiddenException('এই খামারের ফসল দেখার অনুমতি নেই।');
    }
    if (this.db.isConnected() && this.db.FarmCropModel) {
      const filter: Record<string, any> = farmId
        ? { farmId }
        : allowedIds
          ? { farmId: { $in: Array.from(allowedIds) } }
          : {};
      const rows = await this.db.FarmCropModel.find(filter).sort({ createdAt: -1 }).lean();
      return { persistence: 'MONGODB', data: rows };
    }
    const rows = this.memoryCrops.filter((c) =>
      farmId ? c.farmId === farmId : !allowedIds || allowedIds.has(String(c.farmId)),
    );
    return { persistence: 'IN_MEMORY_FALLBACK', data: rows };
  }

  async addExpense(farmId: string, dto: AddFarmExpenseDto, actor?: JwtActor | null) {
    await this.assertFarmIdAccess(farmId, actor);
    const doc = {
      farmId,
      cropSlug: dto.cropSlug || undefined,
      category: dto.category || 'Other',
      amountBdt: Math.max(0, Number(dto.amountBdt) || 0),
      note: dto.note || '',
      spentAt: new Date(),
    };
    if (this.db.isConnected() && this.db.FarmExpenseModel) {
      const saved = await this.db.FarmExpenseModel.create(doc);
      return { persistence: 'MONGODB', data: saved };
    }
    const memDoc = { _id: `exp-${Date.now()}`, ...doc };
    this.memoryExpenses.unshift(memDoc);
    return { persistence: 'IN_MEMORY_FALLBACK', data: memDoc };
  }

  async listExpenses(farmId?: string, actor?: JwtActor | null) {
    const allowedIds = await this.getAccessibleFarmIds(actor);
    if (farmId && allowedIds && !allowedIds.has(String(farmId))) {
      throw new ForbiddenException('এই খামারের খরচ দেখার অনুমতি নেই।');
    }
    if (this.db.isConnected() && this.db.FarmExpenseModel) {
      const filter: Record<string, any> = farmId
        ? { farmId }
        : allowedIds
          ? { farmId: { $in: Array.from(allowedIds) } }
          : {};
      const rows = await this.db.FarmExpenseModel.find(filter).sort({ createdAt: -1 }).lean();
      return { persistence: 'MONGODB', data: rows };
    }
    const rows = this.memoryExpenses.filter((e) =>
      farmId ? e.farmId === farmId : !allowedIds || allowedIds.has(String(e.farmId)),
    );
    return { persistence: 'IN_MEMORY_FALLBACK', data: rows };
  }

  async deleteExpense(expenseId: string, actor?: JwtActor | null) {
    if (this.db.isConnected() && this.db.FarmExpenseModel) {
      const exp: any = await this.db.FarmExpenseModel.findById(expenseId).lean();
      if (!exp) throw new NotFoundException(`Expense ${expenseId} not found`);
      if (this.db.FarmModel && exp.farmId) {
        const parentFarm = await this.db.FarmModel.findById(exp.farmId).lean();
        this.assertFarmOwnership(parentFarm, actor);
      }
      await this.db.FarmExpenseModel.findByIdAndDelete(expenseId);
      return { persistence: 'MONGODB', deleted: true };
    }
    const idx = this.memoryExpenses.findIndex((e) => e._id === expenseId);
    if (idx >= 0) this.memoryExpenses.splice(idx, 1);
    return { persistence: 'IN_MEMORY_FALLBACK', deleted: true };
  }

  async addHarvest(farmId: string, dto: AddFarmHarvestDto, actor?: JwtActor | null) {
    await this.assertFarmIdAccess(farmId, actor);
    const crop = (cropsCatalog as any[]).find((c) => c.slug === dto.cropSlug);
    if (!crop) throw new NotFoundException(`Crop '${dto.cropSlug}' not found`);

    const harvestedKg = Math.max(0, Number(dto.harvestedKg) || 0);
    const actualPrice = Math.max(0, Number(dto.actualPriceBdtPerKg) || 0);
    const actualRevenueBdt = Math.round(harvestedKg * actualPrice);

    // Estimate hectares from area & unit (defaults to 1 bigha = 0.1335 ha)
    const unitToHa: Record<string, number> = {
      decimal: 0.004047,
      bigha: 0.1335,
      acre: 0.4047,
      hectare: 1,
    };
    const areaHa = (Number(dto.area) || 1) * (unitToHa[dto.unit || 'bigha'] || 0.1335);
    const avgYieldTonHa =
      ((crop.expectedYieldTonPerHa?.min || 5) + (crop.expectedYieldTonPerHa?.max || 7)) / 2;
    const estimatedKg = Math.round(avgYieldTonHa * 1000 * areaHa);
    const avgPrice =
      ((crop.referenceMarketPriceBdtPerKg?.min || 20) +
        (crop.referenceMarketPriceBdtPerKg?.max || 30)) /
      2;
    const estimatedRevenueBdt = Math.round(estimatedKg * avgPrice);

    let totalExpenseBdt = 0;
    if (this.db.isConnected() && this.db.FarmExpenseModel) {
      const exps = await this.db.FarmExpenseModel.find({ farmId }).lean();
      totalExpenseBdt = exps.reduce((s: number, e: any) => s + (Number(e.amountBdt) || 0), 0);
    } else {
      totalExpenseBdt = this.memoryExpenses
        .filter((e) => e.farmId === farmId)
        .reduce((s, e) => s + (Number(e.amountBdt) || 0), 0);
    }
    if (totalExpenseBdt === 0) {
      totalExpenseBdt = Math.round((crop.estimatedCostBdtPerHa || 80000) * areaHa);
    }

    const doc = {
      farmId,
      cropSlug: crop.slug,
      cropNameBn: crop.nameBn,
      harvestedKg,
      estimatedKg,
      actualPriceBdtPerKg: actualPrice,
      actualRevenueBdt,
      estimatedRevenueBdt,
      totalExpenseBdt,
      actualProfitBdt: actualRevenueBdt - totalExpenseBdt,
      harvestDate: dto.harvestDate || new Date().toISOString().slice(0, 10),
      marketName: dto.marketName || 'স্থানীয় বাজার',
      notes: dto.notes || '',
    };

    if (this.db.isConnected() && this.db.FarmHarvestModel) {
      const saved = await this.db.FarmHarvestModel.create(doc);
      return { persistence: 'MONGODB', data: saved };
    }
    const memDoc = { _id: `harv-${Date.now()}`, ...doc };
    this.memoryHarvests.unshift(memDoc);
    return { persistence: 'IN_MEMORY_FALLBACK', data: memDoc };
  }

  async listHarvests(farmId?: string, actor?: JwtActor | null) {
    const allowedIds = await this.getAccessibleFarmIds(actor);
    if (farmId && allowedIds && !allowedIds.has(String(farmId))) {
      throw new ForbiddenException('এই খামারের ফলন দেখার অনুমতি নেই।');
    }
    if (this.db.isConnected() && this.db.FarmHarvestModel) {
      const filter: Record<string, any> = farmId
        ? { farmId }
        : allowedIds
          ? { farmId: { $in: Array.from(allowedIds) } }
          : {};
      const rows = await this.db.FarmHarvestModel.find(filter).sort({ createdAt: -1 }).lean();
      return { persistence: 'MONGODB', data: rows };
    }
    const rows = this.memoryHarvests.filter((h) =>
      farmId ? h.farmId === farmId : !allowedIds || allowedIds.has(String(h.farmId)),
    );
    return { persistence: 'IN_MEMORY_FALLBACK', data: rows };
  }

  async deleteHarvest(harvestId: string, actor?: JwtActor | null) {
    if (this.db.isConnected() && this.db.FarmHarvestModel) {
      const harv: any = await this.db.FarmHarvestModel.findById(harvestId).lean();
      if (!harv) throw new NotFoundException(`Harvest ${harvestId} not found`);
      if (this.db.FarmModel && harv.farmId) {
        const parentFarm = await this.db.FarmModel.findById(harv.farmId).lean();
        this.assertFarmOwnership(parentFarm, actor);
      }
      await this.db.FarmHarvestModel.findByIdAndDelete(harvestId);
      return { persistence: 'MONGODB', deleted: true };
    }
    const idx = this.memoryHarvests.findIndex((h) => h._id === harvestId);
    if (idx >= 0) this.memoryHarvests.splice(idx, 1);
    return { persistence: 'IN_MEMORY_FALLBACK', deleted: true };
  }

  async startCultivation(dto: StartCultivationDto, actor?: JwtActor | null) {
    const crop = (cropsCatalog as any[]).find((c) => c.slug === dto.cropSlug);
    if (!crop) throw new NotFoundException(`Crop '${dto.cropSlug}' not found`);

    let targetFarmId = dto.farmId;
    let farmRecord: any = null;

    if (!targetFarmId) {
      const createdFarm = await this.createFarm(
        {
          farmName: dto.farmName?.trim() || `${crop.nameBn} চাষাবাদ খামার`,
          upazilaId: dto.upazilaId || '1',
          area: Number(dto.area) || 1,
          unit: dto.unit || 'bigha',
          landType: dto.landType || 'Medium High',
        },
        actor,
      );
      farmRecord = createdFarm.data;
      targetFarmId = String(farmRecord._id);
    } else {
      await this.assertFarmIdAccess(targetFarmId, actor);
    }

    const addedCrop = await this.addCropToFarm(
      targetFarmId,
      {
        cropSlug: crop.slug,
        varietyName: dto.varietyName,
        plantingDate: dto.plantingDate || new Date().toISOString().slice(0, 10),
        area: Number(dto.area) || 1,
        unit: dto.unit || 'bigha',
      },
      actor,
    );

    const schedule = this.tasksService.generateSchedule({
      cropSlug: crop.slug,
      plantingDate: dto.plantingDate,
      area: Number(dto.area) || 1,
      unit: (dto.unit as any) || 'bigha',
    });

    let notificationsCreated = 0;
    if (this.db.isConnected() && this.db.NotificationModel) {
      const keyMilestones = schedule.data.tasks.filter((t: any) =>
        ['LAND_PREP', 'FERTILIZER_1', 'IPM_SPRAY_1', 'FERTILIZER_2', 'HARVEST'].includes(t.taskType),
      );
      await this.db.NotificationModel.insertMany(
        keyMilestones.map((m: any) => ({
          ...(actor?.sub ? { userId: actor.sub } : {}),
          upazilaId: dto.upazilaId || '1',
          category: m.taskType === 'HARVEST' ? 'harvest' : 'task',
          severity: m.taskType.startsWith('IPM') ? 'warning' : 'info',
          titleBn: `${crop.nameBn} (${m.daysAfterLabelBn}): ${m.titleBn}`,
          messageBn: `তারিখ: ${m.scheduledDate} • মাত্রা/পরিমাণ: ${m.quantitySummaryBn}। ${m.instructionsBn}`,
          cropSlug: crop.slug,
          read: false,
        })),
      );
      notificationsCreated = keyMilestones.length;
    }

    return {
      persistence: addedCrop.persistence,
      farmId: targetFarmId,
      farm: farmRecord,
      farmCrop: addedCrop.data,
      tasksCreated: addedCrop.tasksCreated,
      notificationsCreated,
      schedule: schedule.data,
    };
  }
}
