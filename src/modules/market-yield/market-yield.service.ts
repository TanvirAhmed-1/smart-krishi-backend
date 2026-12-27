import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import cropsCatalog from '../../data/crops-catalog.json';
import faostatPrices from '../../data/faostat-bangladesh-prices.json';
import faostatYields from '../../data/faostat-bangladesh-yields.json';
import { LAND_UNITS, LandUnitKey, ProvenanceEnvelope, toDecimals, toHectares } from '../../common/provenance';
import { DatabaseService } from '../database/database.service';

export type HarvestTimingKey = 'peak' | 'normal' | 'early' | 'stored';

export const HARVEST_TIMING_FACTORS: Record<
  HarvestTimingKey,
  { labelBn: string; multiplier: number; noteBn: string }
> = {
  peak: {
    labelBn: 'ভরা মৌসুম (Peak Harvest)',
    multiplier: 0.78,
    noteBn: 'ভরা মৌসুমে সবাই একসাথে ফসল তোলে বলে খামারদর সাধারণত গড় দামের চেয়ে ২০–২৫% কম থাকে।',
  },
  normal: {
    labelBn: 'স্বাভাবিক সময় (Normal)',
    multiplier: 0.9,
    noteBn: 'খামার পর্যায়ে (Farmgate) মাঝারি মৌসুমে কৃষকের বাস্তব গড় বিক্রয়মূল্য।',
  },
  early: {
    labelBn: 'আগাম / অফ-সিজন (Early)',
    multiplier: 1.35,
    noteBn: 'আগাম ফসল বাজারে তুলতে পারলে বেশি দাম পাওয়ার সম্ভাবনা থাকে, তবে বীজ ও পরিচর্যা খরচ/ঝুঁকি বেশি।',
  },
  stored: {
    labelBn: 'সংরক্ষিত / দেরিতে (Stored)',
    multiplier: 1.2,
    noteBn: 'সংরক্ষণ করে পরে বিক্রি করলে দাম বেশি হতে পারে; তবে হিমাগার/গুদাম ভাড়া ও শুকনো/পচন ক্ষতি আলাদাভাবে যোগ করুন।',
  },
};

export interface ProfitCalculationInput {
  cropSlug: string;
  area: number;
  unit: LandUnitKey;
  harvestTiming?: HarvestTimingKey;
  expectedYieldTonPerHa?: number;
  sellingPriceBdtPerKg?: number;
  costs?: {
    seed?: number;
    fertilizer?: number;
    pesticide?: number;
    irrigation?: number;
    labor?: number;
    landPrep?: number;
    other?: number;
  };
}

export interface PriceHistoryUpsertInput {
  cropSlug: string;
  year: number;
  season?: 'Rabi' | 'Kharif-1' | 'Kharif-2' | 'Year-round';
  region?: string;
  minPriceBdtPerKg: number;
  avgPriceBdtPerKg: number;
  maxPriceBdtPerKg: number;
  priceType?: 'FARMGATE' | 'WHOLESALE' | 'RETAIL';
  sourceName: string;
  sourceUrl?: string;
  verifiedStatus?: 'VERIFIED_OFFICIAL' | 'FARMER_VERIFIED' | 'REFERENCE_BASELINE';
  notesBn?: string;
}

export interface CostTemplateUpsertInput {
  cropSlug: string;
  seedBdt: number;
  landPrepBdt: number;
  fertilizerBdt: number;
  pesticideBdt: number;
  irrigationBdt: number;
  laborBdt: number;
  otherBdt: number;
  sourceName?: string;
}

export interface FarmerPriceReportInput {
  farmerName?: string;
  districtBn: string;
  marketName?: string;
  year?: number;
  season?: 'Rabi' | 'Kharif-1' | 'Kharif-2' | 'Year-round';
  priceBdtPerKg: number;
  quantityKg?: number;
  priceType?: 'FARMGATE' | 'WHOLESALE';
}

export interface PriceForecastResult {
  model: string;
  lowPriceBdtPerKg: number;
  expectedPriceBdtPerKg: number;
  highPriceBdtPerKg: number;
  lowPricePerMaundBdt: number;
  expectedPricePerMaundBdt: number;
  highPricePerMaundBdt: number;
  volatilityPercent: number;
  trendPercent: number;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  confidenceLabelBn: string;
  basisNoteBn: string;
  isGuaranteed: false;
}

const VALID_SEASONS = ['Rabi', 'Kharif-1', 'Kharif-2', 'Year-round'] as const;
const VALID_PRICE_TYPES = ['FARMGATE', 'WHOLESALE', 'RETAIL'] as const;
const VALID_VERIFIED = ['VERIFIED_OFFICIAL', 'FARMER_VERIFIED', 'REFERENCE_BASELINE'] as const;

const FAOSTAT_PRICE_SLUG_MAP: Record<string, string> = {
  'boro-rice': 'Rice',
  'aman-rice': 'Rice',
  'aus-rice': 'Rice',
  rice: 'Rice',
  potato: 'Potatoes',
  onion: 'Onions and shallots, dry (excluding dehydrated)',
  tomato: 'Tomatoes',
  wheat: 'Wheat',
  maize: 'Maize (corn)',
  lentil: 'Lentils, dry',
  chickpea: 'Chick peas, dry',
  soybean: 'Soya beans',
  mustard: 'Rape or colza seed',
  sesame: 'Sesame seed',
  groundnut: 'Groundnuts, excluding shelled',
  chili: 'Chillies and peppers, green (Capsicum spp. and Pimenta spp.)',
  ginger: 'Ginger, raw',
  garlic: 'Green garlic',
  cucumber: 'Cucumbers and gherkins',
  'sweet-potato': 'Sweet potatoes',
  papaya: 'Papayas',
  mango: 'Mangoes, guavas and mangosteens',
  guava: 'Mangoes, guavas and mangosteens',
  spinach: 'Spinach',
  'country-bean': 'Other beans, green',
  'yardlong-bean': 'Other beans, green',
};

const COST_SHARE_DEFAULTS = {
  seed: 0.12,
  landPrep: 0.14,
  fertilizer: 0.19,
  pesticide: 0.1,
  irrigation: 0.11,
  labor: 0.28,
  other: 0.06,
};

@Injectable()
export class MarketYieldService {
  // Lightweight in-memory fallback when MONGODB_URI is not configured
  private memoryPrices: Map<string, any[]> = new Map();
  private memoryCosts: Map<string, any> = new Map();
  private memoryReports: any[] = [];

  constructor(private readonly db: DatabaseService) {}

  private findCrop(slug: string): any {
    const crop = (cropsCatalog as any[]).find((c) => c.slug === slug);
    if (!crop) {
      throw new NotFoundException(`Crop '${slug}' not found`);
    }
    return crop;
  }

  private getBaselineCostBreakdown(crop: any) {
    const totalHa = Math.max(10000, Number(crop.estimatedCostBdtPerHa) || 60000);
    return {
      cropSlug: crop.slug,
      basisUnit: 'hectare',
      seedBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.seed),
      landPrepBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.landPrep),
      fertilizerBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.fertilizer),
      pesticideBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.pesticide),
      irrigationBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.irrigation),
      laborBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.labor),
      otherBdt: Math.round(totalHa * COST_SHARE_DEFAULTS.other),
      totalBdtPerHa: totalHa,
      sourceName: 'BARC Cost Share Baseline (crops-catalog.json)',
      isAdminCustomized: false,
    };
  }

  private getOfficialFaostatPriceHistory(crop: any) {
    const slugKey = String(crop.slug || '').toLowerCase();
    const mappedItem =
      FAOSTAT_PRICE_SLUG_MAP[slugKey] ||
      (crop.faostatItem &&
      (faostatPrices as any[]).some(
        (r) => r.item.toLowerCase() === String(crop.faostatItem).toLowerCase(),
      )
        ? crop.faostatItem
        : null);

    if (!mappedItem) return [];

    const matched = (faostatPrices as any[])
      .filter((r) => r.item === mappedItem && r.year >= 2021)
      .sort((a, b) => a.year - b.year);

    if (matched.length === 0) return [];

    const primarySeason = crop.seasons?.includes('Rabi') || crop.seasons?.includes('Robi')
      ? 'Rabi'
      : crop.seasons?.includes('Kharif-1')
        ? 'Kharif-1'
        : crop.seasons?.includes('Kharif-2')
          ? 'Kharif-2'
          : 'Year-round';

    return matched.slice(-3).map((r) => ({
      _id: `faostat-pp-${crop.slug}-${r.year}`,
      cropSlug: crop.slug,
      year: r.year,
      season: primarySeason,
      region: 'Bangladesh (National Avg)',
      minPriceBdtPerKg: Number(r.minPriceBdtPerKg),
      avgPriceBdtPerKg: Number(r.avgPriceBdtPerKg),
      maxPriceBdtPerKg: Number(r.maxPriceBdtPerKg),
      priceType: 'FARMGATE',
      sourceName: `FAOSTAT Producer Prices (PP) — ${r.sampleCount} monthly obs`,
      sourceUrl: 'https://www.fao.org/faostat/en/#data/PP',
      verifiedStatus: 'VERIFIED_OFFICIAL',
      notesBn:
        'জাতিসংঘের FAOSTAT অফিসিয়াল Producer Price (Area Code 16: বাংলাদেশ, জাতীয় গড়) থেকে সংগৃহীত প্রকৃত ৩ বছরের দাম। স্থানীয় হাটবাজারে কিছুটা পার্থক্য হতে পারে।',
    }));
  }

  private buildBaselineThreeYearHistory(crop: any) {
    const minRef = Number(crop.referenceMarketPriceBdtPerKg?.min) || 20;
    const maxRef = Number(crop.referenceMarketPriceBdtPerKg?.max) || Math.max(minRef + 10, 35);
    const midRef = (minRef + maxRef) / 2;
    const primarySeason = crop.seasons?.includes('Rabi')
      ? 'Rabi'
      : crop.seasons?.includes('Kharif-1')
        ? 'Kharif-1'
        : crop.seasons?.includes('Kharif-2')
          ? 'Kharif-2'
          : 'Year-round';

    const currentYear = new Date().getFullYear();
    const years = [currentYear - 3, currentYear - 2, currentYear - 1];
    // Transparent deterministic reference band (NOT fabricated live ticks — labeled REFERENCE_BASELINE)
    const multipliers = [0.95, 1.0, 1.04];

    return years.map((year, idx) => {
      const m = multipliers[idx];
      return {
        _id: `baseline-${crop.slug}-${year}`,
        cropSlug: crop.slug,
        year,
        season: primarySeason,
        region: 'National Reference (Bangladesh)',
        minPriceBdtPerKg: Number((minRef * m).toFixed(2)),
        avgPriceBdtPerKg: Number((midRef * m).toFixed(2)),
        maxPriceBdtPerKg: Number((maxRef * m).toFixed(2)),
        priceType: 'FARMGATE',
        sourceName: 'DAM Reference Range Baseline (Admin Official CSV Pending)',
        sourceUrl: 'https://market.dam.gov.bd/',
        verifiedStatus: 'REFERENCE_BASELINE',
        notesBn:
          'লাইভ DAM API সংযোগ না থাকায় রেফারেন্স রেঞ্জ থেকে প্রস্তুতকৃত প্রাথমিক বেসলাইন। অ্যাডমিন DAM/BBS অফিসিয়াল CSV আপলোড করলে তা ভেরিফায়েড হিসেবে আপডেট হবে।',
      };
    });
  }

  computeProbabilityForecast(historyRows: any[]): PriceForecastResult {
    const sorted = [...historyRows].sort((a, b) => a.year - b.year);
    if (sorted.length === 0) {
      return {
        model: 'insufficient-market-history',
        lowPriceBdtPerKg: 0,
        expectedPriceBdtPerKg: 0,
        highPriceBdtPerKg: 0,
        lowPricePerMaundBdt: 0,
        expectedPricePerMaundBdt: 0,
        highPricePerMaundBdt: 0,
        volatilityPercent: 0,
        trendPercent: 0,
        confidence: 'LOW',
        confidenceLabelBn: 'তথ্য পর্যাপ্ত নয়',
        basisNoteBn: 'এই ফসলের জন্য পর্যাপ্ত বাজারদরের তথ্য নেই। স্থানীয় বাজার যাচাই করুন।',
        isGuaranteed: false,
      };
    }

    // Recent years get higher weight (e.g. 1, 2, 3)
    let weightSum = 0;
    let weightedAvg = 0;
    let weightedMin = 0;
    let weightedMax = 0;

    sorted.forEach((row, idx) => {
      const w = idx + 1;
      weightSum += w;
      weightedAvg += Number(row.avgPriceBdtPerKg) * w;
      weightedMin += Number(row.minPriceBdtPerKg) * w;
      weightedMax += Number(row.maxPriceBdtPerKg) * w;
    });

    const mean = weightedAvg / weightSum;
    const avgMin = weightedMin / weightSum;
    const avgMax = weightedMax / weightSum;

    // Sample volatility (weighted std dev relative to mean)
    const variance =
      sorted.reduce((acc, row, idx) => {
        const w = idx + 1;
        const diff = Number(row.avgPriceBdtPerKg) - mean;
        return acc + w * diff * diff;
      }, 0) / weightSum;
    const stdDev = Math.sqrt(Math.max(0, variance));
    const spreadHalf = Math.max(stdDev * 1.15, (avgMax - avgMin) * 0.35, mean * 0.08);

    const low = Number(Math.max(1, mean - spreadHalf).toFixed(2));
    const expected = Number(mean.toFixed(2));
    const high = Number((mean + spreadHalf).toFixed(2));

    const firstAvg = Number(sorted[0].avgPriceBdtPerKg) || mean;
    const lastAvg = Number(sorted[sorted.length - 1].avgPriceBdtPerKg) || mean;
    const trendPercent = Number((((lastAvg - firstAvg) / Math.max(1, firstAvg)) * 100).toFixed(1));
    const volatilityPercent = Number(((spreadHalf / Math.max(1, mean)) * 100).toFixed(1));

    const hasOfficialVerified = sorted.some((r) => r.verifiedStatus === 'VERIFIED_OFFICIAL');
    const uniqueYears = new Set(sorted.map((r) => r.year)).size;

    let confidence: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
    let confidenceLabelBn = 'কম (বেসলাইন রেফারেন্স)';
    let basisNoteBn =
      'এটি রেফারেন্স রেঞ্জ ভিত্তিক প্রাথমিক প্রাক্কলন। DAM/BBS অফিসিয়াল ৩ বছরের ডেটা যুক্ত হলে নির্ভরযোগ্যতা উচ্চ হবে।';

    if (hasOfficialVerified && uniqueYears >= 3) {
      confidence = 'HIGH';
      confidenceLabelBn = 'উচ্চ (অফিসিয়াল ৩ বছরের ডেটা)';
      basisNoteBn = 'ভেরিফায়েড অফিসিয়াল ৩ বছরের দাম ও ওয়েটেড মুভিং অ্যাভারেজ দিয়ে হিসাব করা হয়েছে।';
    } else if (hasOfficialVerified || sorted.some((r) => r.verifiedStatus === 'FARMER_VERIFIED')) {
      confidence = 'MEDIUM';
      confidenceLabelBn = 'মাঝারি (আংশিক ভেরিফায়েড ডেটা)';
      basisNoteBn = 'আংশিক ভেরিফায়েড অফিসিয়াল বা কৃষক-প্রদত্ত দামের ওপর ভিত্তি করে প্রাক্কলন তৈরি হয়েছে।';
    }

    return {
      model: 'weighted-seasonal-probability-band-v2',
      lowPriceBdtPerKg: low,
      expectedPriceBdtPerKg: expected,
      highPriceBdtPerKg: high,
      lowPricePerMaundBdt: Math.round(low * 40),
      expectedPricePerMaundBdt: Math.round(expected * 40),
      highPricePerMaundBdt: Math.round(high * 40),
      volatilityPercent,
      trendPercent,
      confidence,
      confidenceLabelBn,
      basisNoteBn,
      isGuaranteed: false,
    };
  }

  getHistoricalYields(faostatItem?: string): ProvenanceEnvelope<any[]> {
    const rows = (faostatYields as any[]).filter((r) =>
      faostatItem ? r.item.toLowerCase().includes(faostatItem.toLowerCase()) : true,
    );
    return {
      data: rows,
      provenance: {
        sourceName: 'FAOSTAT Crops & Livestock Products (QCL) — Area Code 16: Bangladesh',
        sourceUrl: 'https://www.fao.org/faostat/',
        geographicLevel: 'NATIONAL',
        measurementType: 'HISTORICAL_STATISTICS',
        lastSyncedAt: '2026-12-21T00:00:00.000Z',
        coveragePercent: 100,
        limitations: [
          'National-level official FAOSTAT statistics (2018-2024); must NOT be interpreted as upazila-level yield.',
        ],
      },
    };
  }

  getMarketBaselines(): ProvenanceEnvelope<any[]> {
    const items = (cropsCatalog as any[]).map((c) => ({
      slug: c.slug,
      nameBn: c.nameBn,
      nameEn: c.nameEn,
      unit: 'BDT/kg',
      referenceMinPrice: c.referenceMarketPriceBdtPerKg.min,
      referenceMaxPrice: c.referenceMarketPriceBdtPerKg.max,
      midPrice: Math.round(
        (c.referenceMarketPriceBdtPerKg.min + c.referenceMarketPriceBdtPerKg.max) / 2,
      ),
      dataStatus: 'BASELINE_REFERENCE_ONLY',
      noteBn: 'DAM লাইভ পোর্টাল সংযোগ বিচ্ছিন্ন থাকায় ঐতিহাসিক রেফারেন্স রেঞ্জ প্রদর্শিত হচ্ছে — স্থানীয় বাজারে যাচাই করুন।',
    }));

    return {
      data: items,
      provenance: {
        sourceName: 'DAM Historical Reference Baseline (Admin CSV/Sync Pending Live Feed)',
        sourceUrl: 'https://market.dam.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'ESTIMATE',
        lastSyncedAt: '2026-12-21T00:00:00.000Z',
        coveragePercent: 40,
        limitations: [
          'Live market.dam.gov.bd portal returned SSL handshake timeout during verification and has no public JSON API.',
          'Prices shown are seasonal reference ranges, NOT guaranteed live daily market prices.',
        ],
      },
    };
  }

  async getCropPriceInsights(cropSlug: string) {
    const crop = this.findCrop(cropSlug);

    let dbPrices: any[] = [];
    let dbCost: any = null;
    let approvedReports: any[] = [];

    if (this.db.isConnected() && this.db.CropPriceHistoryModel) {
      dbPrices = await this.db.CropPriceHistoryModel.find({ cropSlug })
        .sort({ year: 1, season: 1 })
        .lean();
      if (this.db.CropCostTemplateModel) {
        dbCost = await this.db.CropCostTemplateModel.findOne({ cropSlug }).lean();
      }
      if (this.db.FarmerPriceReportModel) {
        approvedReports = await this.db.FarmerPriceReportModel.find({
          cropSlug,
          status: 'APPROVED',
        })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean();
      }
    } else {
      dbPrices = this.memoryPrices.get(cropSlug) || [];
      dbCost = this.memoryCosts.get(cropSlug) || null;
      approvedReports = this.memoryReports.filter(
        (r) => r.cropSlug === cropSlug && r.status === 'APPROVED',
      );
    }

    const officialFaostatHistory = dbPrices.length === 0 ? this.getOfficialFaostatPriceHistory(crop) : [];
    const usingOfficialFaostat = dbPrices.length === 0 && officialFaostatHistory.length > 0;
    const usingBaseline = dbPrices.length === 0 && officialFaostatHistory.length === 0;
    const priceHistory = dbPrices.length > 0
      ? dbPrices
      : officialFaostatHistory.length > 0
        ? officialFaostatHistory
        : this.buildBaselineThreeYearHistory(crop);

    // Normalize maund (40 kg) fields for farmers
    const normalizedHistory = priceHistory
      .slice()
      .sort((a, b) => a.year - b.year)
      .map((row) => ({
        ...row,
        minPricePerMaundBdt: Math.round(Number(row.minPriceBdtPerKg) * 40),
        avgPricePerMaundBdt: Math.round(Number(row.avgPriceBdtPerKg) * 40),
        maxPricePerMaundBdt: Math.round(Number(row.maxPriceBdtPerKg) * 40),
      }));

    // Build forecast (blend approved farmer reports if present)
    const forecastRows = [...normalizedHistory];
    if (approvedReports.length > 0) {
      const avgFarmerPrice =
        approvedReports.reduce((s, r) => s + Number(r.priceBdtPerKg), 0) / approvedReports.length;
      const minFarmer = Math.min(...approvedReports.map((r) => Number(r.priceBdtPerKg)));
      const maxFarmer = Math.max(...approvedReports.map((r) => Number(r.priceBdtPerKg)));
      forecastRows.push({
        year: new Date().getFullYear(),
        minPriceBdtPerKg: minFarmer,
        avgPriceBdtPerKg: Number(avgFarmerPrice.toFixed(2)),
        maxPriceBdtPerKg: maxFarmer,
        verifiedStatus: 'FARMER_VERIFIED',
      });
    }

    const forecast = this.computeProbabilityForecast(forecastRows);
    const defaultYieldTonHa = Number(
      (((Number(crop.expectedYieldTonPerHa?.min) || 2) + (Number(crop.expectedYieldTonPerHa?.max) || 4)) / 2).toFixed(2),
    );

    const costTemplate = dbCost
      ? {
          cropSlug: dbCost.cropSlug,
          basisUnit: 'hectare',
          seedBdt: Number(dbCost.seedBdt) || 0,
          landPrepBdt: Number(dbCost.landPrepBdt) || 0,
          fertilizerBdt: Number(dbCost.fertilizerBdt) || 0,
          pesticideBdt: Number(dbCost.pesticideBdt) || 0,
          irrigationBdt: Number(dbCost.irrigationBdt) || 0,
          laborBdt: Number(dbCost.laborBdt) || 0,
          otherBdt: Number(dbCost.otherBdt) || 0,
          totalBdtPerHa:
            (Number(dbCost.seedBdt) || 0) +
            (Number(dbCost.landPrepBdt) || 0) +
            (Number(dbCost.fertilizerBdt) || 0) +
            (Number(dbCost.pesticideBdt) || 0) +
            (Number(dbCost.irrigationBdt) || 0) +
            (Number(dbCost.laborBdt) || 0) +
            (Number(dbCost.otherBdt) || 0),
          sourceName: dbCost.sourceName || 'Admin Verified Cost Template',
          isAdminCustomized: true,
        }
      : this.getBaselineCostBreakdown(crop);

    // Quick profitability verdict per 1 Bigha (33 decimal) for farmer decision clarity
    const bighaHa = toHectares(1, 'bigha');
    const bighaCost = Math.round(costTemplate.totalBdtPerHa * bighaHa);
    const bighaYieldKg = Math.round(defaultYieldTonHa * 1000 * bighaHa);
    const breakEvenPerKg = Number((bighaCost / Math.max(1, bighaYieldKg)).toFixed(2));
    const expectedProfitBigha = Math.round(bighaYieldKg * forecast.expectedPriceBdtPerKg - bighaCost);
    const lowProfitBigha = Math.round(bighaYieldKg * 0.9 * forecast.lowPriceBdtPerKg - bighaCost);
    const roiPercent = Number(((expectedProfitBigha / Math.max(1, bighaCost)) * 100).toFixed(1));

    const recommendation =
      forecast.confidence === 'LOW' && expectedProfitBigha <= 0
        ? { level: 'CAUTION', badgeBn: 'সতর্ক থাকুন — বাজারদর যাচাই করুন' }
        : lowProfitBigha > 0 && roiPercent >= 25
          ? { level: 'GOOD', badgeBn: 'আপনার জন্য লাভজনক (কম ঝুঁকি)' }
          : expectedProfitBigha > 0
            ? { level: 'MODERATE', badgeBn: 'লাভ হতে পারে (মাঝারি ঝুঁকি)' }
            : { level: 'RISK', badgeBn: 'ঝুঁকিপূর্ণ — খরচ কমানো বা অন্য ফসল দেখুন' };

    return {
      data: {
        cropSlug: crop.slug,
        cropNameBn: crop.nameBn,
        cropNameEn: crop.nameEn,
        defaultYieldTonPerHa: defaultYieldTonHa,
        usingBaselineReference: usingBaseline,
        priceHistory: normalizedHistory,
        forecast,
        costTemplate,
        quickSummaryPerBigha: {
          areaLabelBn: '১ বিঘা (৩৩ শতক)',
          estimatedCostBdt: bighaCost,
          estimatedYieldKg: bighaYieldKg,
          estimatedYieldMaund: Number((bighaYieldKg / 40).toFixed(1)),
          breakEvenPriceBdtPerKg: breakEvenPerKg,
          breakEvenPricePerMaundBdt: Math.round(breakEvenPerKg * 40),
          expectedProfitBdt: expectedProfitBigha,
          expectedRoiPercent: roiPercent,
          recommendation,
        },
        approvedFarmerReports: approvedReports,
      },
      provenance: {
        sourceName: usingOfficialFaostat
          ? 'FAOSTAT Official Producer Prices (PP) — Area Code 16: Bangladesh (2021–2023)'
          : usingBaseline
            ? 'DAM Reference Baseline (Admin Official CSV/CRUD Pending)'
            : 'Admin-Managed Crop Price History (DAM/BBS/DAE & Approved Farmer Reports)',
        sourceUrl: usingOfficialFaostat
          ? 'https://www.fao.org/faostat/en/#data/PP'
          : 'https://market.dam.gov.bd/',
        geographicLevel: usingBaseline || usingOfficialFaostat ? 'NATIONAL' : 'DISTRICT',
        measurementType: usingBaseline ? 'ESTIMATE' : 'HISTORICAL_STATISTICS',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: usingBaseline ? 40 : 100,
        limitations: usingOfficialFaostat
          ? [
              'Official FAOSTAT Producer Prices are national annual aggregates (2021–2023); local district haat prices may differ.',
              'Forecast is a statistical probability band, NOT a guaranteed selling price.',
            ]
          : usingBaseline
            ? [
                'Live market.dam.gov.bd TLS timeout prevents automated scraping; baseline range is shown transparently.',
                'Forecast is a probability band, NOT a guaranteed selling price.',
              ]
            : ['Forecast is a statistical probability band based on historical records, NOT guaranteed.'],
      },
    };
  }

  calculateProfit(input: ProfitCalculationInput) {
    const crop = this.findCrop(input.cropSlug);
    const area = Math.max(0.01, Number(input.area) || 1);
    const unit: LandUnitKey = input.unit in LAND_UNITS ? input.unit : 'bigha';
    const hectares = toHectares(area, unit);
    const decimals = toDecimals(area, unit);

    const yieldPerHa =
      input.expectedYieldTonPerHa ??
      (crop.expectedYieldTonPerHa.min + crop.expectedYieldTonPerHa.max) / 2;

    const timingKey: HarvestTimingKey =
      input.harvestTiming && input.harvestTiming in HARVEST_TIMING_FACTORS
        ? input.harvestTiming
        : 'peak';
    const timing = HARVEST_TIMING_FACTORS[timingKey];

    // Prefer official FAOSTAT producer price average when available; fallback to catalog farmgate reference
    const officialPrices = this.getOfficialFaostatPriceHistory(crop);
    const baseMarketPrice =
      officialPrices.length > 0
        ? officialPrices[officialPrices.length - 1].avgPriceBdtPerKg
        : (crop.referenceMarketPriceBdtPerKg.min + crop.referenceMarketPriceBdtPerKg.max) / 2;
    const priceSourceName =
      officialPrices.length > 0
        ? `FAOSTAT Producer Price (${officialPrices[officialPrices.length - 1].year}) + খামারদর সমন্বয়`
        : 'DAM/BBS ঐতিহাসিক রেফারেন্স + খামারদর সমন্বয়';

    const pricePerKg =
      input.sellingPriceBdtPerKg && input.sellingPriceBdtPerKg > 0
        ? input.sellingPriceBdtPerKg
        : Number((baseMarketPrice * timing.multiplier).toFixed(2));

    const customCosts = input.costs || {};
    const customCostTotal =
      (customCosts.seed || 0) +
      (customCosts.fertilizer || 0) +
      (customCosts.pesticide || 0) +
      (customCosts.irrigation || 0) +
      (customCosts.labor || 0) +
      (customCosts.landPrep || 0) +
      (customCosts.other || 0);

    const totalCostBdt = customCostTotal > 0 ? customCostTotal : Math.round(crop.estimatedCostBdtPerHa * hectares);

    const buildScenario = (labelBn: string, yieldMult: number, priceMult: number) => {
      const prodKg = Math.round(yieldPerHa * 1000 * hectares * yieldMult);
      const effectivePrice = Number((pricePerKg * priceMult).toFixed(2));
      const revenueBdt = Math.round(prodKg * effectivePrice);
      const profitBdt = revenueBdt - totalCostBdt;
      return {
        labelBn,
        productionKg: prodKg,
        productionMaund: Number((prodKg / 40).toFixed(1)),
        sellingPriceBdtPerKg: effectivePrice,
        sellingPricePerMaundBdt: Math.round(effectivePrice * 40),
        revenueBdt,
        totalCostBdt,
        profitBdt,
        roiPercent: Number(((profitBdt / Math.max(1, totalCostBdt)) * 100).toFixed(1)),
      };
    };

    const expected = buildScenario('প্রত্যাশিত অবস্থা (Expected)', 1.0, 1.0);
    const bestCase = buildScenario('সেরা অবস্থা (Best Case: +12% ফলন ও +10% দাম)', 1.12, 1.1);
    const worstCase = buildScenario('ঝুঁকিপূর্ণ অবস্থা (Worst Case: -18% ফলন ও -12% দাম)', 0.82, 0.88);
    const breakEvenPricePerKg = Number((totalCostBdt / Math.max(1, expected.productionKg)).toFixed(2));

    return {
      data: {
        cropSlug: crop.slug,
        cropNameBn: crop.nameBn,
        area,
        unit,
        decimals,
        hectares,
        harvestTiming: timingKey,
        harvestTimingLabelBn: timing.labelBn,
        harvestTimingNoteBn: timing.noteBn,
        basePriceUsedBdtPerKg: pricePerKg,
        priceSourceName,
        breakEvenPricePerKg,
        breakEvenPricePerMaundBdt: Math.round(breakEvenPricePerKg * 40),
        profitPerDecimalBdt: Math.round(expected.profitBdt / Math.max(0.1, decimals)),
        profitPerBighaBdt: Math.round((expected.profitBdt / Math.max(0.1, decimals)) * 33),
        profitPerAcreBdt: Math.round((expected.profitBdt / Math.max(0.1, decimals)) * 100),
        profitPerHectareBdt: Math.round(expected.profitBdt / Math.max(0.001, hectares)),
        scenarios: { bestCase, expected, worstCase },
      },
      provenance: {
        sourceName: `${priceSourceName} (BARC Cost Baseline + Harvest Timing Model)`,
        sourceUrl: officialPrices.length > 0 ? 'https://www.fao.org/faostat/en/#data/PP' : 'https://barc.gov.bd/',
        geographicLevel: 'FARM_EXACT',
        measurementType: 'ESTIMATE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [
          'ভরা মৌসুম (0.78×), স্বাভাবিক (0.90×), আগাম (1.35×) ও সংরক্ষিত (1.20×) — বাস্তব খামারদরের সাথে মিলাতে সমন্বয় করা হয়েছে।',
          'নিজের এলাকার আসল খরচ (বীজ, সেচ, সার, শ্রমিক, জমি ভাড়া) ও হাটের দাম বসিয়ে হিসাব যাচাই করুন।',
        ],
      },
    };
  }

  // --- Farmer Sale Price Report (Public submit → Admin approve) ---
  async submitFarmerReport(cropSlug: string, input: FarmerPriceReportInput, userId?: string) {
    this.findCrop(cropSlug);
    const price = Number(input.priceBdtPerKg);
    if (!Number.isFinite(price) || price <= 0 || price > 10000) {
      throw new BadRequestException('সঠিক বিক্রয়মূল্য (টাকা/কেজি) লিখুন।');
    }
    const districtBn = (input.districtBn || '').trim();
    if (!districtBn) {
      throw new BadRequestException('জেলার নাম আবশ্যক।');
    }

    const doc = {
      cropSlug,
      userId: userId || undefined,
      farmerName: (input.farmerName || 'কৃষক বন্ধু').trim().slice(0, 80),
      districtBn: districtBn.slice(0, 80),
      marketName: (input.marketName || 'স্থানীয় বাজার').trim().slice(0, 100),
      year: Number(input.year) || new Date().getFullYear(),
      season: VALID_SEASONS.includes(input.season as any) ? input.season : 'Year-round',
      priceBdtPerKg: Number(price.toFixed(2)),
      quantityKg: Math.max(0, Number(input.quantityKg) || 0),
      priceType: input.priceType === 'WHOLESALE' ? 'WHOLESALE' : 'FARMGATE',
      status: 'PENDING',
    };

    if (this.db.isConnected() && this.db.FarmerPriceReportModel) {
      const created = await this.db.FarmerPriceReportModel.create(doc);
      return {
        data: created,
        messageBn: 'ধন্যবাদ! আপনার বিক্রয়মূল্যের তথ্য অ্যাডমিন যাচাইয়ের পর বাজারদরে যুক্ত হবে।',
      };
    }

    const fallbackDoc = { _id: `mem-rep-${Date.now()}`, ...doc, createdAt: new Date().toISOString() };
    this.memoryReports.unshift(fallbackDoc);
    return {
      data: fallbackDoc,
      messageBn: 'ধন্যবাদ! আপনার বিক্রয়মূল্যের তথ্য অ্যাডমিন যাচাইয়ের জন্য জমা হয়েছে।',
    };
  }

  // --- Admin Price History CRUD ---
  async adminListPrices(cropSlug?: string) {
    const filter = cropSlug ? { cropSlug: String(cropSlug) } : {};
    if (this.db.isConnected() && this.db.CropPriceHistoryModel) {
      return {
        data: await this.db.CropPriceHistoryModel.find(filter)
          .sort({ cropSlug: 1, year: -1 })
          .limit(300)
          .lean(),
      };
    }
    const items = cropSlug
      ? this.memoryPrices.get(cropSlug) || []
      : Array.from(this.memoryPrices.values()).flat();
    return { data: items };
  }

  private validatePriceInput(input: PriceHistoryUpsertInput) {
    this.findCrop(input.cropSlug);
    const year = Number(input.year);
    const min = Number(input.minPriceBdtPerKg);
    const avg = Number(input.avgPriceBdtPerKg);
    const max = Number(input.maxPriceBdtPerKg);
    if (!Number.isInteger(year) || year < 2015 || year > 2035) {
      throw new BadRequestException('সঠিক বছর দিন (2015–2035)।');
    }
    if (![min, avg, max].every((n) => Number.isFinite(n) && n > 0 && n <= 10000)) {
      throw new BadRequestException('সঠিক সর্বনিম্ন, গড় ও সর্বোচ্চ দাম (টাকা/কেজি) দিন।');
    }
    if (min > avg || avg > max) {
      throw new BadRequestException('সর্বনিম্ন ≤ গড় ≤ সর্বোচ্চ দাম হতে হবে।');
    }
    if (!input.sourceName?.trim()) {
      throw new BadRequestException('ডেটা সোর্সের নাম (যেমন: DAM / BBS / DAE) আবশ্যক।');
    }
    return {
      cropSlug: input.cropSlug,
      year,
      season: VALID_SEASONS.includes(input.season as any) ? input.season : 'Year-round',
      region: (input.region || 'National (Bangladesh)').trim(),
      minPriceBdtPerKg: Number(min.toFixed(2)),
      avgPriceBdtPerKg: Number(avg.toFixed(2)),
      maxPriceBdtPerKg: Number(max.toFixed(2)),
      priceType: VALID_PRICE_TYPES.includes(input.priceType as any) ? input.priceType : 'FARMGATE',
      sourceName: input.sourceName.trim(),
      sourceUrl: input.sourceUrl?.trim() || undefined,
      verifiedStatus: VALID_VERIFIED.includes(input.verifiedStatus as any)
        ? input.verifiedStatus
        : 'VERIFIED_OFFICIAL',
      notesBn: input.notesBn?.trim() || undefined,
    };
  }

  async adminUpsertPrice(input: PriceHistoryUpsertInput, updatedBy = 'Admin') {
    const clean = { ...this.validatePriceInput(input), updatedBy };
    if (this.db.isConnected() && this.db.CropPriceHistoryModel) {
      const saved = await this.db.CropPriceHistoryModel.findOneAndUpdate(
        { cropSlug: clean.cropSlug, year: clean.year, season: clean.season, region: clean.region },
        { $set: clean },
        { upsert: true, new: true },
      ).lean();
      return { data: saved };
    }
    const existing = this.memoryPrices.get(clean.cropSlug) || [];
    const idx = existing.findIndex(
      (r) => r.year === clean.year && r.season === clean.season && r.region === clean.region,
    );
    const saved = { _id: idx >= 0 ? existing[idx]._id : `mem-price-${Date.now()}`, ...clean };
    if (idx >= 0) existing[idx] = saved;
    else existing.push(saved);
    this.memoryPrices.set(clean.cropSlug, existing);
    return { data: saved };
  }

  async adminDeletePrice(id: string) {
    if (this.db.isConnected() && this.db.CropPriceHistoryModel) {
      const deleted = await this.db.CropPriceHistoryModel.findByIdAndDelete(id).lean();
      if (!deleted) throw new NotFoundException('Price record not found');
      return { deleted: true, id };
    }
    for (const [slug, list] of this.memoryPrices.entries()) {
      const next = list.filter((r) => r._id !== id);
      if (next.length !== list.length) {
        this.memoryPrices.set(slug, next);
        return { deleted: true, id };
      }
    }
    throw new NotFoundException('Price record not found');
  }

  async adminBulkImportPrices(records: PriceHistoryUpsertInput[], updatedBy = 'Admin') {
    if (!Array.isArray(records) || records.length === 0) {
      throw new BadRequestException('কমপক্ষে ১টি দামের রেকর্ড পাঠান।');
    }
    if (records.length > 500) {
      throw new BadRequestException('একবারে সর্বোচ্চ ৫০০টি রেকর্ড ইমপোর্ট করা যাবে।');
    }
    let imported = 0;
    const errors: { index: number; message: string }[] = [];
    for (let i = 0; i < records.length; i++) {
      try {
        await this.adminUpsertPrice(records[i], updatedBy);
        imported++;
      } catch (err: any) {
        errors.push({ index: i, message: err?.message || 'Invalid row' });
      }
    }
    return { imported, failed: errors.length, errors };
  }

  // --- Admin Cost Template ---
  async adminUpsertCostTemplate(input: CostTemplateUpsertInput, updatedBy = 'Admin') {
    this.findCrop(input.cropSlug);
    const clean = {
      cropSlug: input.cropSlug,
      basisUnit: 'hectare',
      seedBdt: Math.max(0, Number(input.seedBdt) || 0),
      landPrepBdt: Math.max(0, Number(input.landPrepBdt) || 0),
      fertilizerBdt: Math.max(0, Number(input.fertilizerBdt) || 0),
      pesticideBdt: Math.max(0, Number(input.pesticideBdt) || 0),
      irrigationBdt: Math.max(0, Number(input.irrigationBdt) || 0),
      laborBdt: Math.max(0, Number(input.laborBdt) || 0),
      otherBdt: Math.max(0, Number(input.otherBdt) || 0),
      sourceName: (input.sourceName || 'Admin Verified Cost Template').trim(),
      updatedBy,
    };
    if (this.db.isConnected() && this.db.CropCostTemplateModel) {
      const saved = await this.db.CropCostTemplateModel.findOneAndUpdate(
        { cropSlug: clean.cropSlug },
        { $set: clean },
        { upsert: true, new: true },
      ).lean();
      return { data: saved };
    }
    this.memoryCosts.set(clean.cropSlug, clean);
    return { data: clean };
  }

  // --- Admin Farmer Price Report Moderation ---
  async adminListReports(status?: string) {
    const filter = status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status) ? { status } : {};
    if (this.db.isConnected() && this.db.FarmerPriceReportModel) {
      return {
        data: await this.db.FarmerPriceReportModel.find(filter)
          .sort({ createdAt: -1 })
          .limit(200)
          .lean(),
      };
    }
    const items = status ? this.memoryReports.filter((r) => r.status === status) : this.memoryReports;
    return { data: items };
  }

  async adminModerateReport(
    id: string,
    status: 'APPROVED' | 'REJECTED',
    adminNoteBn?: string,
    reviewedBy = 'Admin',
  ) {
    if (!['APPROVED', 'REJECTED'].includes(status)) {
      throw new BadRequestException('Status must be APPROVED or REJECTED');
    }
    if (this.db.isConnected() && this.db.FarmerPriceReportModel) {
      const updated = await this.db.FarmerPriceReportModel.findByIdAndUpdate(
        id,
        { $set: { status, adminNoteBn: adminNoteBn || undefined, reviewedBy } },
        { new: true },
      ).lean();
      if (!updated) throw new NotFoundException('Farmer report not found');
      return { data: updated };
    }
    const found = this.memoryReports.find((r) => r._id === id);
    if (!found) throw new NotFoundException('Farmer report not found');
    found.status = status;
    found.adminNoteBn = adminNoteBn;
    found.reviewedBy = reviewedBy;
    return { data: found };
  }
}
