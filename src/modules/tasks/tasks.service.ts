import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import cropsCatalog from '../../data/crops-catalog.json';
import { LAND_UNITS, LandUnitKey, toHectares } from '../../common/provenance';
import { JwtActor } from '../../common/security.utils';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class TasksService {
  constructor(private readonly db: DatabaseService) {}

  private async getAccessibleFarmIds(actor?: JwtActor | null): Promise<Set<string> | null> {
    if (actor && ['Admin', 'Super Admin'].includes(actor.role)) return null;
    if (!this.db.isConnected() || !this.db.FarmModel) return new Set();
    const farmFilter = actor?.sub
      ? { $or: [{ userId: actor.sub }, { userId: { $exists: false } }, { userId: null }] }
      : { $or: [{ userId: { $exists: false } }, { userId: null }] };
    const farms = await this.db.FarmModel.find(farmFilter, { _id: 1 }).lean();
    return new Set(farms.map((f: any) => String(f._id)));
  }

  async listSavedTasks(farmId?: string, actor?: JwtActor | null) {
    if (this.db.isConnected() && this.db.FarmTaskModel) {
      const allowedFarmIds = await this.getAccessibleFarmIds(actor);
      if (farmId && allowedFarmIds && !allowedFarmIds.has(String(farmId))) {
        throw new ForbiddenException('এই খামারের কাজগুলো দেখার অনুমতি নেই।');
      }

      const isAdmin = Boolean(actor && ['Admin', 'Super Admin'].includes(actor.role));
      let filter: Record<string, any>;
      if (farmId) {
        filter = { farmId };
      } else if (isAdmin) {
        filter = {};
      } else if (actor?.sub) {
        filter = {
          $or: [
            { userId: actor.sub },
            ...(allowedFarmIds?.size ? [{ farmId: { $in: Array.from(allowedFarmIds) } }] : []),
          ],
        };
      } else {
        filter = allowedFarmIds?.size
          ? { farmId: { $in: Array.from(allowedFarmIds) }, $or: [{ userId: { $exists: false } }, { userId: null }] }
          : { userId: { $exists: false } };
      }

      const tasks = await this.db.FarmTaskModel.find(filter).sort({ scheduledDate: 1 }).lean();
      return { persistence: 'MONGODB', data: tasks };
    }
    return { persistence: 'IN_MEMORY_FALLBACK', data: [] };
  }

  async updateTaskStatus(id: string, status: string, scheduledDate?: string, actor?: JwtActor | null) {
    if (!this.db.isConnected() || !this.db.FarmTaskModel) {
      return { persistence: 'IN_MEMORY_FALLBACK', updated: false };
    }
    const existing: any = await this.db.FarmTaskModel.findById(id).lean();
    if (!existing) throw new NotFoundException(`Task ${id} not found`);

    const isAdmin = Boolean(actor && ['Admin', 'Super Admin'].includes(actor.role));
    let ownerId: string | undefined = existing.userId ? String(existing.userId) : undefined;
    if (!ownerId && existing.farmId && this.db.FarmModel) {
      const farm: any = await this.db.FarmModel.findById(existing.farmId).lean();
      if (farm?.userId) ownerId = String(farm.userId);
    }
    if (ownerId && !isAdmin && String(actor?.sub || '') !== ownerId) {
      throw new ForbiddenException('আপনি শুধুমাত্র নিজের খামারের কাজ পরিবর্তন করতে পারবেন।');
    }

    const update: Record<string, any> = { status };
    if (scheduledDate) update.scheduledDate = scheduledDate;
    const updated = await this.db.FarmTaskModel.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundException(`Task ${id} not found`);
    return { persistence: 'MONGODB', data: updated };
  }
  generateSchedule(params: {
    cropSlug: string;
    plantingDate?: string;
    area?: number;
    unit?: LandUnitKey;
  }) {
    const crop = (cropsCatalog as any[]).find((c) => c.slug === params.cropSlug);
    if (!crop) throw new NotFoundException(`Crop '${params.cropSlug}' not found`);

    const parsedStart = params.plantingDate ? new Date(params.plantingDate) : new Date();
    const startDate = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;
    const minDur = Math.max(20, Number(crop.durationDays?.min) || 90);
    const area = Math.max(0.01, Number(params.area) || 1);
    const unit: LandUnitKey = params.unit && params.unit in LAND_UNITS ? params.unit : 'bigha';
    const hectares = toHectares(area, unit);

    const addDays = (d: Date, days: number) => {
      const next = new Date(d);
      next.setDate(next.getDate() + days);
      return next.toISOString().slice(0, 10);
    };

    const totalUrea = Number((crop.fertilizerKgPerHa.urea * hectares).toFixed(1));
    const totalTsp = Number((crop.fertilizerKgPerHa.tsp * hectares).toFixed(1));
    const totalMop = Number((crop.fertilizerKgPerHa.mop * hectares).toFixed(1));
    const totalGypsum = Number(((crop.fertilizerKgPerHa.gypsum || 40) * hectares).toFixed(1));
    const totalZinc = Number(((crop.fertilizerKgPerHa.zincSulphate || 5) * hectares).toFixed(2));
    const compostKg = Math.round(6000 * hectares);
    const seedKg = Number((crop.seedRateKgPerHa * hectares).toFixed(2));
    const sprayWaterLiters = Math.max(10, Math.round(450 * hectares));

    const urea1 = Number((totalUrea * 0.4).toFixed(1));
    const urea2 = Number((totalUrea * 0.35).toFixed(1));
    const urea3 = Number((totalUrea * 0.25).toFixed(1));
    const mopBasal = Number((totalMop * 0.6).toFixed(1));
    const mopTop = Number((totalMop * 0.4).toFixed(1));

    const primaryDisease = crop.diseases?.[0];
    const sowDay = minDur <= 35 ? 1 : 2;
    const fert1Day = minDur >= 60 ? 18 : Math.max(5, Math.round(minDur * 0.3));
    const spray1Day = minDur >= 60 ? 25 : Math.max(8, Math.round(minDur * 0.42));
    const fert2Day = minDur >= 60 ? 36 : Math.max(12, Math.round(minDur * 0.56));
    const irrigationDay =
      minDur >= 70 ? Math.max(42, Math.round(minDur * 0.6)) : Math.max(14, Math.round(minDur * 0.72));
    const secondSprayDay =
      minDur >= 85 ? Math.max(45, Math.round(minDur * 0.52)) : Math.max(15, Math.round(minDur * 0.68));

    const summaryInputs = {
      area,
      unit,
      unitLabelBn: LAND_UNITS[unit].labelBn,
      hectares: Number(hectares.toFixed(4)),
      seedKg,
      compostKg,
      ureaTotalKg: totalUrea,
      tspTotalKg: totalTsp,
      mopTotalKg: totalMop,
      gypsumTotalKg: totalGypsum,
      zincKg: totalZinc,
      sprayWaterLiters,
    };

    const tasks = [
      {
        id: `${crop.slug}-1`,
        dayOffset: 0,
        daysAfterLabelBn: 'রোপণের দিন (দিন ০)',
        scheduledDate: addDays(startDate, 0),
        stageBn: crop.growthStages[0]?.nameBn || 'জমি তৈরি ও মূল সার',
        taskType: 'LAND_PREP',
        titleBn: 'জমি তৈরি, গোবর ও বেসাল সার প্রয়োগ',
        quantitySummaryBn: `গোবর/জৈব সার ${compostKg} কেজি, টিএসপি ${totalTsp} কেজি, এমওপি ${mopBasal} কেজি, জিপসাম ${totalGypsum} কেজি, দস্তা ${totalZinc} কেজি`,
        instructionsBn: `জমি ভালোভাবে চাষ ও মই দিয়ে সমান করুন। শেষ চাষে ${compostKg} কেজি পচা গোবর, টিএসপি ${totalTsp} কেজি, এমওপি ${mopBasal} কেজি, জিপসাম ${totalGypsum} কেজি ও দস্তা ${totalZinc} কেজি মাটির সাথে মিশিয়ে দিন।`,
        weatherDependent: true,
        sourceGuideline: `${crop.sourceAttribution} + BARC FRG-2024`,
      },
      {
        id: `${crop.slug}-2`,
        dayOffset: sowDay,
        daysAfterLabelBn: `রোপণের ${sowDay} দিন পর`,
        scheduledDate: addDays(startDate, sowDay),
        stageBn: crop.growthStages[0]?.nameBn || 'বীজ/চারা রোপণ',
        taskType: 'SOWING',
        titleBn: `${crop.nameBn} বীজ শোধন ও চারা/বীজ রোপণ`,
        quantitySummaryBn: `বীজ ${seedKg} কেজি (${area} ${LAND_UNITS[unit].labelBn})`,
        instructionsBn: `আপনার ${area} ${LAND_UNITS[unit].labelBn} জমির জন্য প্রয়োজনীয় বীজ: ${seedKg} কেজি। রোপণের আগে ছত্রাকনাশক বা জৈব পদ্ধতিতে বীজ শোধন করে নিন।`,
        weatherDependent: true,
        sourceGuideline: crop.sourceAttribution,
      },
      {
        id: `${crop.slug}-3`,
        dayOffset: fert1Day,
        daysAfterLabelBn: `রোপণের ${fert1Day} দিন পর`,
        scheduledDate: addDays(startDate, fert1Day),
        stageBn: crop.growthStages[1]?.nameBn || 'প্রাথমিক পরিচর্যা',
        taskType: 'FERTILIZER_1',
        titleBn: '১ম কিস্তি ইউরিয়া সার ও আগাছা পরিষ্কার',
        quantitySummaryBn: `ইউরিয়া ${urea1} কেজি (মোট ইউরিয়ার ৪০%)`,
        instructionsBn: `জমির আগাছা পরিষ্কার করে মাটিতে জো থাকা অবস্থায় ১ম কিস্তি ইউরিয়া ${urea1} কেজি প্রয়োগ করুন।`,
        weatherDependent: true,
        sourceGuideline: 'BARC FRG-2024',
      },
      {
        id: `${crop.slug}-4`,
        dayOffset: spray1Day,
        daysAfterLabelBn: `রোপণের ${spray1Day} দিন পর`,
        scheduledDate: addDays(startDate, spray1Day),
        stageBn: crop.growthStages[2]?.nameBn || 'রোগ ও পোকা দমন',
        taskType: 'IPM_SPRAY_1',
        titleBn: `রোগ-পোকা পরীক্ষা ও ১ম বালাইনাশক/IPM ব্যবস্থা${primaryDisease ? ` (${primaryDisease.nameBn})` : ''}`,
        quantitySummaryBn: `প্রয়োজনে স্প্রে দ্রবণ ~${sprayWaterLiters} লিটার পানি (${area} ${LAND_UNITS[unit].labelBn}-এর জন্য)`,
        instructionsBn: `${primaryDisease ? `প্রধান ঝুঁকি "${primaryDisease.nameBn}": ${primaryDisease.symptomsBn}। প্রতিকার: ${primaryDisease.ipmBn}। ` : ''}পোকা/রোগ দেখা গেলে ~${sprayWaterLiters} লিটার পানির ট্যাংকে DAE অনুমোদিত ছত্রাকনাশক বা বালাইনাশক (লেবেলে উল্লিখিত সঠিক মাত্রায়) বিকেলে স্প্রে করুন; অকারণে বিষ প্রয়োগ করবেন না।`,
        weatherDependent: true,
        sourceGuideline: 'DAE IPM & Pesticides Guideline',
      },
      {
        id: `${crop.slug}-5`,
        dayOffset: fert2Day,
        daysAfterLabelBn: `রোপণের ${fert2Day} দিন পর`,
        scheduledDate: addDays(startDate, fert2Day),
        stageBn: crop.growthStages[2]?.nameBn || 'বৃদ্ধি ও সার প্রয়োগ',
        taskType: 'FERTILIZER_2',
        titleBn: '২য় কিস্তি ইউরিয়া ও অবশিষ্ট এমওপি (পটাশ) সার',
        quantitySummaryBn: `ইউরিয়া ${urea2} কেজি + এমওপি ${mopTop} কেজি`,
        instructionsBn: `গাছের সতেজ বৃদ্ধি ও ফুল আসার প্রস্তুতির জন্য ২য় কিস্তি ইউরিয়া ${urea2} কেজি এবং বাকি এমওপি ${mopTop} কেজি প্রয়োগ করুন।`,
        weatherDependent: true,
        sourceGuideline: 'BARC FRG-2024',
      },
      {
        id: `${crop.slug}-6`,
        dayOffset: secondSprayDay,
        daysAfterLabelBn: `রোপণের ${secondSprayDay} দিন পর`,
        scheduledDate: addDays(startDate, secondSprayDay),
        stageBn: crop.growthStages[3]?.nameBn || 'ফুল ও ফল পর্যায়',
        taskType: 'IPM_SPRAY_2',
        titleBn: 'ফুল/ফল পর্যায়ে শেষ কিস্তি সার ও রোগ পর্যবেক্ষণ',
        quantitySummaryBn: `শেষ কিস্তি ইউরিয়া ${urea3} কেজি + বালাই পর্যবেক্ষণ (${sprayWaterLiters} লি. ট্যাংক মাপ)`,
        instructionsBn: `অবশিষ্ট ইউরিয়া ${urea3} কেজি প্রয়োগ করুন এবং ফল ছিদ্রকারী/ছত্রাক আক্রমণ পরীক্ষা করুন। আক্রমণ থাকলে অনুমোদিত বালাইনাশক বা ফেরোমন ফাঁদ ব্যবহার করুন (সংগ্রহের অন্তত ৭-১০ দিন আগে স্প্রে বন্ধ রাখুন)।`,
        weatherDependent: true,
        sourceGuideline: 'BARC / DAE IPM',
      },
      {
        id: `${crop.slug}-7`,
        dayOffset: irrigationDay,
        daysAfterLabelBn: `রোপণের ${irrigationDay} দিন পর`,
        scheduledDate: addDays(startDate, irrigationDay),
        stageBn: crop.growthStages[3]?.nameBn || 'ফল/দানা গঠন',
        taskType: 'IRRIGATION_REVIEW',
        titleBn: 'গুরুত্বপূর্ণ সেচ ও পানি নিষ্কাশন যাচাই',
        quantitySummaryBn: `প্রয়োজনীয় সেচ (হালকা থেকে মাঝারি, বৃষ্টির পূর্বাভাস দেখে)`,
        instructionsBn: 'বৃষ্টির পূর্বাভাস ও মাটির আর্দ্রতা দেখে সেচ নিশ্চিত করুন; এই পর্যায়ে পানির অভাব ফলন কমায় এবং জলাবদ্ধতায় শিকড় পচে যায়।',
        weatherDependent: true,
        sourceGuideline: crop.sourceAttribution,
      },
      {
        id: `${crop.slug}-8`,
        dayOffset: crop.durationDays.min,
        daysAfterLabelBn: `রোপণের ${crop.durationDays.min} দিন পর`,
        scheduledDate: addDays(startDate, crop.durationDays.min),
        stageBn: crop.growthStages[crop.growthStages.length - 1]?.nameBn || 'ফসল সংগ্রহ',
        taskType: 'HARVEST',
        titleBn: `${crop.nameBn} পরিপক্কতা যাচাই ও ফসল সংগ্রহ`,
        quantitySummaryBn: `সম্ভাব্য ফলন ${Number((crop.expectedYieldTonPerHa.min * hectares).toFixed(2))}–${Number((crop.expectedYieldTonPerHa.max * hectares).toFixed(2))} টন`,
        instructionsBn: '৮০% ফসল পরিপক্ক হলে শুষ্ক আবহাওয়ার পূর্বাভাস দেখে সংগ্রহ ও বাজারজাত করুন।',
        weatherDependent: true,
        sourceGuideline: crop.sourceAttribution,
      },
    ];

    return {
      data: {
        cropSlug: crop.slug,
        cropNameBn: crop.nameBn,
        plantingDate: startDate.toISOString().slice(0, 10),
        summaryInputs,
        expectedHarvestWindow: {
          earliest: addDays(startDate, crop.durationDays.min),
          latest: addDays(startDate, crop.durationDays.max),
        },
        tasks,
      },
      provenance: {
        sourceName: `${crop.sourceAttribution} + BARC FRG-2024 Schedule Rules`,
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'OFFICIAL_GUIDELINE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: ['Adjust irrigation and spraying dates dynamically using 10-day Open-Meteo rainfall forecasts.'],
      },
    };
  }
}
