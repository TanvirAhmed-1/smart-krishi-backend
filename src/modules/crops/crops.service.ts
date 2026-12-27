import { Injectable, NotFoundException } from '@nestjs/common';
import cropCategoriesData from '../../data/crop-categories.json';
import cropsCatalog from '../../data/crops-catalog.json';
import faostatYields from '../../data/faostat-bangladesh-yields.json';
import { ProvenanceEnvelope } from '../../common/provenance';
import { escapeRegex } from '../../common/security.utils';
import { DatabaseService } from '../database/database.service';
import { LocationsService } from '../locations/locations.service';
import { WeatherService } from '../weather/weather.service';

const MONTH_NAMES_BN = [
  '',
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const SEASON_BN: Record<string, string> = {
  Robi: 'রবি (শীত)',
  'Kharif-1': 'খরিফ-১ (গ্রীষ্ম)',
  'Kharif-2': 'খরিফ-২ (বর্ষা)',
};

const BN_NUMS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
function toBn(v: string | number): string {
  return String(v).replace(/\d/g, (d) => BN_NUMS[Number(d)] ?? d);
}

function formatDateBn(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]);
  const dayNum = Number(parts[2]);
  return `${toBn(dayNum)} ${MONTH_NAMES_BN[monthIdx] || parts[1]} ${toBn(parts[0])}`;
}

@Injectable()
export class CropsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly locationsService: LocationsService,
    private readonly weatherService: WeatherService,
  ) {}

  async getCategories(params?: { includeInactive?: boolean }): Promise<ProvenanceEnvelope<any[]>> {
    let categories: any[];
    let crops: any[];

    if (this.db.isConnected() && this.db.CropCategoryModel && this.db.CropModel) {
      const catFilter = params?.includeInactive ? {} : { isActive: { $ne: false } };
      const cropFilter = params?.includeInactive ? {} : { isActive: { $ne: false } };
      [categories, crops] = await Promise.all([
        this.db.CropCategoryModel.find(catFilter).sort({ displayOrder: 1, createdAt: 1 }).lean(),
        this.db.CropModel.find(cropFilter, { slug: 1, categorySlug: 1 }).lean(),
      ]);
    } else {
      categories = cropCategoriesData as any[];
      crops = cropsCatalog as any[];
    }

    const enriched = categories.map((cat) => ({
      ...cat,
      cropCount: crops.filter(
        (c) => c.categorySlug === cat.slug || c.category?.toLowerCase() === cat.nameEn?.toLowerCase(),
      ).length,
    }));

    return {
      data: enriched,
      provenance: {
        sourceName: this.db.isConnected()
          ? 'MongoDB (cropCategories & crops) — BARC / BRRI / BARI / BINA'
          : 'Curated Local Catalog — BARC / BRRI / BARI / BINA',
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'OFFICIAL_GUIDELINE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [`${enriched.length} major agricultural crop categories covering ${crops.length} Bangladesh crops.`],
      },
    };
  }

  async findAll(params?: {
    season?: string;
    category?: string;
    search?: string;
    includeInactive?: boolean;
  }): Promise<ProvenanceEnvelope<any[]>> {
    let list: any[];

    if (this.db.isConnected() && this.db.CropModel) {
      const filter: Record<string, any> = {};
      if (!params?.includeInactive) filter.isActive = { $ne: false };
      if (params?.season) filter.seasons = params.season;
      if (params?.category) {
        const safeCat = escapeRegex(params.category.trim());
        filter.$or = [
          { categorySlug: params.category.toLowerCase() },
          { category: new RegExp(`^${safeCat}$`, 'i') },
        ];
      }
      if (params?.search?.trim()) {
        const rx = new RegExp(escapeRegex(params.search.trim()), 'i');
        filter.$and = [
          ...(filter.$and || []),
          { $or: [{ nameBn: rx }, { nameEn: rx }, { scientificName: rx }] },
        ];
      }
      list = await this.db.CropModel.find(filter).lean();
    } else {
      list = cropsCatalog as any[];
      if (params?.season) {
        list = list.filter((c) =>
          c.seasons.some((s: string) => s.toLowerCase() === params.season!.toLowerCase()),
        );
      }
      if (params?.category) {
        list = list.filter(
          (c) =>
            c.categorySlug === params.category!.toLowerCase() ||
            c.category.toLowerCase() === params.category!.toLowerCase(),
        );
      }
      if (params?.search?.trim()) {
        const q = params.search.trim().toLowerCase();
        list = list.filter(
          (c) =>
            c.nameBn.toLowerCase().includes(q) ||
            c.nameEn.toLowerCase().includes(q) ||
            c.scientificName.toLowerCase().includes(q),
        );
      }
    }

    return {
      data: list,
      provenance: {
        sourceName: this.db.isConnected()
          ? 'MongoDB (crops collection) — BRRI BRKB, BARI Hatboi, BINA, BJRI & BARC FRG-2024'
          : 'BRRI BRKB, BARI Krishi Projukti Hatboi, BINA, BJRI & BARC FRG-2024',
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'OFFICIAL_GUIDELINE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [`Covers ${list.length} Bangladesh crops; additional crops can be added via Admin Data Import.`],
      },
    };
  }

  async findBySlug(slug: string): Promise<ProvenanceEnvelope<any>> {
    let crop: any = null;
    if (this.db.isConnected() && this.db.CropModel) {
      crop = await this.db.CropModel.findOne({ slug }).lean();
    } else {
      crop = (cropsCatalog as any[]).find((c) => c.slug === slug);
    }

    if (!crop || crop.isActive === false) {
      throw new NotFoundException(`Crop '${slug}' not found`);
    }

    let historicalYields: any[] = [];
    let varieties: any[] = crop.varieties || [];

    if (this.db.isConnected() && this.db.CropVarietyModel) {
      const dbVarieties = await this.db.CropVarietyModel.find({
        cropSlug: slug,
        status: 'Published',
      })
        .sort({ yieldPotentialTonHa: -1 })
        .lean();
      if (dbVarieties.length > 0) {
        varieties = dbVarieties;
      }
    }

    if (crop.faostatItem) {
      if (this.db.isConnected() && this.db.YieldRecordModel) {
        historicalYields = await this.db.YieldRecordModel.find({ item: crop.faostatItem })
          .sort({ year: 1 })
          .lean();
      } else {
        historicalYields = (faostatYields as any[]).filter((r) => r.item === crop.faostatItem);
      }
    }

    return {
      data: {
        ...crop,
        varieties,
        historicalYields,
      },
      provenance: {
        sourceName: `${crop.sourceAttribution} + FAOSTAT QCL`,
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'OFFICIAL_GUIDELINE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [
          'Varietal yield potential reflects research-station optimal conditions; historicalYields reflect FAOSTAT National averages.',
        ],
      },
    };
  }

  async checkPlantingWindow(
    slug: string,
    locParams: { upazilaId?: string; lat?: number; lon?: number },
  ): Promise<ProvenanceEnvelope<any>> {
    let crop: any = null;
    if (this.db.isConnected() && this.db.CropModel) {
      crop = await this.db.CropModel.findOne({ slug }).lean();
    } else {
      crop = (cropsCatalog as any[]).find((c) => c.slug === slug);
    }
    if (!crop) throw new NotFoundException(`Crop '${slug}' not found`);

    const resolved = this.locationsService.resolveLocation({
      upazilaId: locParams.upazilaId || '1',
      lat: locParams.lat,
      lon: locParams.lon,
    });
    const weatherRes = await this.weatherService.getWeather(
      resolved.coordinates.lat,
      resolved.coordinates.lon,
    );

    const dhakaNow = new Date(Date.now() + 6 * 3600_000);
    const currentMonth = dhakaNow.getUTCMonth() + 1;
    const currentMonthBn = MONTH_NAMES_BN[currentMonth] || '';
    const activeSeason =
      currentMonth >= 10 || currentMonth <= 2
        ? 'Robi'
        : currentMonth >= 3 && currentMonth <= 6
          ? 'Kharif-1'
          : 'Kharif-2';
    const activeSeasonBn = SEASON_BN[activeSeason] || activeSeason;

    const plantingMonths: number[] = Array.isArray(crop.plantingMonths) ? crop.plantingMonths : [];
    const seasons: string[] = Array.isArray(crop.seasons) ? crop.seasons : [];
    const idealMonthsBn = plantingMonths.map((m) => MONTH_NAMES_BN[m]).filter(Boolean).join(', ');
    const idealSeasonsBn = seasons.map((s) => SEASON_BN[s] || s).join(', ');

    const inExactMonth = plantingMonths.includes(currentMonth);
    const inSeason = seasons.some((s) => s.toLowerCase() === activeSeason.toLowerCase());
    const canPlantNowCalendar = inExactMonth || inSeason;

    const calendarMessageBn = inExactMonth
      ? `হ্যাঁ! এখন (${currentMonthBn} মাস, ${activeSeasonBn}) ${crop.nameBn} লাগানোর উপযুক্ত সময়।`
      : inSeason
        ? `হ্যাঁ, চলতি ${activeSeasonBn} মৌসুমে ${crop.nameBn} লাগানো যায় (সেরা রোপণ মাস: ${idealMonthsBn || idealSeasonsBn})।`
        : `না, এখন (${currentMonthBn} মাস — ${activeSeasonBn}) ${crop.nameBn} লাগানোর উপযুক্ত সময় নয়। এই ফসল রোপণের সেরা সময়: ${idealMonthsBn || idealSeasonsBn}।`;

    const forecast10 = (weatherRes.data.forecastDaily || []).slice(0, 10);
    const minTempReq = crop.tempRangeC?.min ?? 10;
    const maxTempReq = crop.tempRangeC?.max ?? 36;

    const evaluatedDays = forecast10.map((d) => {
      const rainMm = Number(d.precipitationMm ?? 0);
      const rainProb = Number(d.rainProbabilityPercent ?? 0);
      let status: 'SAFE' | 'RAIN_RISK' | 'TEMP_RISK' = 'SAFE';
      let noteBn = 'রোপণের উপযোগী নিরাপদ আবহাওয়া';

      if (rainMm >= 12 || (rainMm >= 5 && rainProb >= 65)) {
        status = 'RAIN_RISK';
        noteBn = `বৃষ্টির ঝুঁকি (${toBn(rainMm)} মি.মি.) — চারা/বীজ নষ্ট বা জলাবদ্ধতা হতে পারে`;
      } else if (d.tempMinC < minTempReq - 3) {
        status = 'TEMP_RISK';
        noteBn = `অতিরিক্ত ঠান্ডা (${toBn(d.tempMinC)}°C) — শৈত্যপ্রবাহ ঝুঁকি`;
      } else if (d.tempMaxC > maxTempReq + 4) {
        status = 'TEMP_RISK';
        noteBn = `অতিরিক্ত গরম (${toBn(d.tempMaxC)}°C) — চারা নেতিয়ে পড়ার ঝুঁকি`;
      }

      return {
        date: d.date,
        dateBn: formatDateBn(d.date),
        tempMaxC: d.tempMaxC,
        tempMinC: d.tempMinC,
        precipitationMm: rainMm,
        rainProbabilityPercent: rainProb,
        status,
        noteBn,
      };
    });

    const forecast5Days = evaluatedDays.slice(0, 5);
    const rainNext5DaysMm = Number(
      forecast5Days.reduce((s, d) => s + d.precipitationMm, 0).toFixed(1),
    );
    const riskyCount5 = forecast5Days.filter((d) => d.status !== 'SAFE').length;

    let verdict: 'SAFE' | 'CAUTION' | 'WAIT' | 'OFF_SEASON' = 'SAFE';
    let verdictTitleBn = '';
    if (!canPlantNowCalendar) {
      verdict = 'OFF_SEASON';
      verdictTitleBn = `এই সময়ে (${currentMonthBn}) ${crop.nameBn} লাগানো ঠিক হবে না`;
    } else if (riskyCount5 === 0 && rainNext5DaysMm < 20) {
      verdict = 'SAFE';
      verdictTitleBn = `নিরাপদ! আগামী ৫ দিন ${crop.nameBn} লাগানোর উপযোগী`;
    } else if (riskyCount5 <= 2 && rainNext5DaysMm < 35) {
      verdict = 'CAUTION';
      verdictTitleBn = 'সতর্কতার সাথে লাগাতে পারেন — হালকা বৃষ্টির সম্ভাবনা আছে';
    } else {
      verdict = 'WAIT';
      verdictTitleBn = 'অপেক্ষা করুন — আগামী কয়েক দিন বৃষ্টি/আবহাওয়ার ঝুঁকি বেশি';
    }

    // Find earliest clean 3-day window inside the 10-day forecast
    let recommendedStartDate: string | null = null;
    for (let i = 0; i < evaluatedDays.length; i++) {
      const windowSlice = evaluatedDays.slice(i, Math.min(i + 3, evaluatedDays.length));
      const allSafe = windowSlice.every((x) => x.status === 'SAFE');
      const windowRain = windowSlice.reduce((s, x) => s + x.precipitationMm, 0);
      if (allSafe && windowRain < 15) {
        recommendedStartDate = evaluatedDays[i].date;
        break;
      }
    }

    const recommendedStartDateBn = recommendedStartDate ? formatDateBn(recommendedStartDate) : null;
    let recommendationBn = '';
    if (!canPlantNowCalendar) {
      recommendationBn = `এই মুহূর্তে (${currentMonthBn}) আবহাওয়া-ক্যালেন্ডার অনুযায়ী ${crop.nameBn}-এর মৌসুম নয়। পরবর্তী ${idealMonthsBn || idealSeasonsBn} সময়ে লাগালে সেরা ফলন পাবেন।`;
    } else if (recommendedStartDate && recommendedStartDate === evaluatedDays[0]?.date) {
      recommendationBn = `আগামী ৫ দিনে ক্ষতিকর বৃষ্টির ঝুঁকি নেই। আপনি আজ (${recommendedStartDateBn}) থেকেই ${crop.nameBn} লাগানো শুরু করতে পারেন — পরের দিনগুলোর আবহাওয়া ভালো থাকবে।`;
    } else if (recommendedStartDate) {
      recommendationBn = `প্রথম কয়েক দিন বৃষ্টি বা আবহাওয়ার ঝুঁকি থাকায় এখনই রোপণ না করে আপনি ${recommendedStartDateBn} তারিখ থেকে ${crop.nameBn} লাগান — ওই সময় থেকে আবহাওয়া ভালো থাকবে।`;
    } else {
      recommendationBn = `আগামী ১০ দিন টানা বৃষ্টির বা প্রতিকূল আবহাওয়ার আশঙ্কা রয়েছে। এখন রোপণ স্থগিত রেখে জমি ও ড্রেনেজ প্রস্তুত করুন এবং রোদ উঠলে রোপণ করুন।`;
    }

    return {
      data: {
        cropSlug: crop.slug,
        cropNameBn: crop.nameBn,
        location: {
          upazilaId: resolved.upazila.id,
          upazilaBn: resolved.upazila.bn_name,
          districtBn: resolved.district.bn_name,
          aezCode: resolved.aez.code,
        },
        currentMonthBn,
        activeSeasonBn,
        idealMonthsBn,
        idealSeasonsBn,
        canPlantNowCalendar,
        calendarMessageBn,
        rainNext5DaysMm,
        riskyDaysInNext5: riskyCount5,
        verdict,
        verdictTitleBn,
        recommendedStartDate,
        recommendedStartDateBn,
        recommendationBn,
        forecast5Days,
      },
      provenance: {
        sourceName: 'Open-Meteo Live 10-Day Forecast + BARI/BRRI Crop Calendar',
        sourceUrl: 'https://open-meteo.com/en/docs',
        geographicLevel: 'UPAZILA',
        measurementType: 'FORECAST',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [
          'Weather forecast covers the next 10 days from Open-Meteo model grid; check field soil drainage before transplanting.',
        ],
      },
    };
  }
}
