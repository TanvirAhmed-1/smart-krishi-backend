import { Injectable } from '@nestjs/common';
import cropsCatalog from '../../data/crops-catalog.json';
import faostatYields from '../../data/faostat-bangladesh-yields.json';
import { LAND_UNITS, LandUnitKey, toHectares } from '../../common/provenance';
import { LocationsService } from '../locations/locations.service';
import { SoilService } from '../soil/soil.service';
import { WeatherService } from '../weather/weather.service';

export interface RecommendationQuery {
  upazilaId?: string;
  lat?: number;
  lon?: number;
  area?: number;
  unit?: LandUnitKey;
  landType?: 'High' | 'Medium High' | 'Medium Low' | 'Low';
  irrigationAvailable?: boolean;
  season?: 'Robi' | 'Kharif-1' | 'Kharif-2';
  manualPh?: number;
}

export function detectBangladeshSeason(month = new Date().getMonth() + 1): 'Robi' | 'Kharif-1' | 'Kharif-2' {
  // Mid-Oct to Mid-Mar -> Robi (months 10, 11, 12, 1, 2)
  if (month >= 10 || month <= 2) return 'Robi';
  // Mid-Mar to Mid-Jul -> Kharif-1 (months 3, 4, 5, 6)
  if (month >= 3 && month <= 6) return 'Kharif-1';
  return 'Kharif-2';
}

@Injectable()
export class RecommendationsService {
  constructor(
    private readonly locationsService: LocationsService,
    private readonly weatherService: WeatherService,
    private readonly soilService: SoilService,
  ) {}

  async recommend(query: RecommendationQuery) {
    const area = Math.max(0.01, Number(query.area) || 1);
    const unit: LandUnitKey = query.unit && query.unit in LAND_UNITS ? query.unit : 'bigha';
    const hectares = toHectares(area, unit);
    const landType = query.landType || 'Medium High';
    const irrigationAvailable = query.irrigationAvailable ?? true;
    const activeSeason = query.season || detectBangladeshSeason();

    const resolved = this.locationsService.resolveLocation({
      upazilaId: query.upazilaId,
      lat: query.lat,
      lon: query.lon,
    });

    const [weatherEnv, soilEnv] = await Promise.all([
      this.weatherService.getWeather(resolved.coordinates.lat, resolved.coordinates.lon),
      this.soilService.getSoilProfile({
        upazilaId: resolved.upazila.id,
        lat: resolved.coordinates.lat,
        lon: resolved.coordinates.lon,
        manualPh: query.manualPh,
      }),
    ]);

    const avgForecastTemp = weatherEnv.data.forecastDaily.length
      ? weatherEnv.data.forecastDaily.reduce((s, d) => s + (d.tempMaxC + d.tempMinC) / 2, 0) /
        weatherEnv.data.forecastDaily.length
      : weatherEnv.data.current.temperatureC || 22;

    const totalForecastRain10d = weatherEnv.data.forecastDaily.reduce(
      (s, d) => s + (d.precipitationMm || 0),
      0,
    );

    const ph = soilEnv.data.ph ?? 6.2;

    const ranked = (cropsCatalog as any[]).map((crop) => {
      // 1. Hard Agronomic Gates (before economic ranking!)
      const seasonMatch = crop.seasons.includes(activeSeason);
      const landMatch = crop.suitableLandTypes.includes(landType);
      const aezMatch = crop.suitableAez.includes(resolved.aez.code);
      const phInRange = ph >= crop.soilPh.min && ph <= crop.soilPh.max;
      const phNearRange = ph >= crop.soilPh.min - 0.5 && ph <= crop.soilPh.max + 0.5;

      // Soil & Location (30 pts)
      let soilLocScore = 0;
      if (aezMatch) soilLocScore += 14;
      else soilLocScore += 5;
      if (landMatch) soilLocScore += 8;
      if (phInRange) soilLocScore += 8;
      else if (phNearRange) soilLocScore += 4;

      // Seasonal Compatibility (20 pts)
      const seasonScore = seasonMatch ? 20 : 3;

      // Weather Compatibility (20 pts)
      let weatherScore = 10;
      if (avgForecastTemp >= crop.tempRangeC.min && avgForecastTemp <= crop.tempRangeC.max) {
        weatherScore = 18;
      } else if (
        avgForecastTemp >= crop.tempRangeC.min - 3 &&
        avgForecastTemp <= crop.tempRangeC.max + 3
      ) {
        weatherScore = 12;
      } else {
        weatherScore = 5;
      }
      if (totalForecastRain10d > 100 && crop.waterRequirement === 'Low') {
        weatherScore = Math.max(4, weatherScore - 6);
      }

      // Water Availability (10 pts)
      let waterScore = 10;
      if (!irrigationAvailable && crop.waterRequirement === 'High') {
        waterScore = 2;
      } else if (!irrigationAvailable && crop.waterRequirement === 'Medium') {
        waterScore = 6;
      }

      // Historical Yield Stability from FAOSTAT (10 pts)
      const faoRows = (faostatYields as any[]).filter((r) => r.item === crop.faostatItem && r.yieldTonnesPerHa);
      const latestFao = faoRows[faoRows.length - 1];
      const yieldScore = faoRows.length >= 3 ? 9 : 6;

      // Economic / Market Potential (10 pts)
      const midYield = (crop.expectedYieldTonPerHa.min + crop.expectedYieldTonPerHa.max) / 2;
      const midPrice = (crop.referenceMarketPriceBdtPerKg.min + crop.referenceMarketPriceBdtPerKg.max) / 2;
      const expectedRevenuePerHa = midYield * 1000 * midPrice;
      const expectedProfitPerHa = expectedRevenuePerHa - crop.estimatedCostBdtPerHa;
      const roi = expectedProfitPerHa / Math.max(1, crop.estimatedCostBdtPerHa);
      const marketScore = roi >= 0.8 ? 10 : roi >= 0.4 ? 8 : roi >= 0.15 ? 6 : 4;

      let totalScore = Math.round(
        soilLocScore + seasonScore + weatherScore + waterScore + yieldScore + marketScore,
      );

      // Enforce hard agronomic gate: an out-of-season or flooded crop CANNOT rank high!
      let gateBlockedReasonBn: string | null = null;
      if (!seasonMatch) {
        totalScore = Math.min(totalScore, 34);
        gateBlockedReasonBn = `বর্তমান মৌসুম (${activeSeason}) এই ফসলের অনুকূল মৌসুম (${crop.seasons.join(', ')}) নয়।`;
      } else if (!landMatch) {
        totalScore = Math.min(totalScore, 42);
        gateBlockedReasonBn = `নির্বাচিত জমির ধরন (${landType}) এই ফসলের জন্য উপযুক্ত নয় (জলবদ্ধতা/উচ্চতা ঝুঁকি)।`;
      } else if (!irrigationAvailable && crop.waterRequirement === 'High') {
        totalScore = Math.min(totalScore, 48);
        gateBlockedReasonBn = 'এই ফসলের জন্য পর্যাপ্ত সেচ ব্যবস্থা জরুরি।';
      }

      let category:
        | 'Highly Suitable'
        | 'Suitable'
        | 'Moderately Suitable'
        | 'Low Suitability'
        | 'Not Recommended' = 'Suitable';
      let categoryBn = 'উপযুক্ত';
      if (totalScore >= 82) {
        category = 'Highly Suitable';
        categoryBn = 'অত্যন্ত উপযুক্ত';
      } else if (totalScore >= 68) {
        category = 'Suitable';
        categoryBn = 'উপযুক্ত';
      } else if (totalScore >= 52) {
        category = 'Moderately Suitable';
        categoryBn = 'মাঝারি উপযুক্ত';
      } else if (totalScore >= 38) {
        category = 'Low Suitability';
        categoryBn = 'কম উপযুক্ত';
      } else {
        category = 'Not Recommended';
        categoryBn = 'সুপারিশকৃত নয়';
      }

      const estimatedCostBdt = Math.round(crop.estimatedCostBdtPerHa * hectares);
      const minProductionTon = Number((crop.expectedYieldTonPerHa.min * hectares).toFixed(2));
      const maxProductionTon = Number((crop.expectedYieldTonPerHa.max * hectares).toFixed(2));
      const expectedProductionTon = Number((midYield * hectares).toFixed(2));
      const expectedRevenueBdt = Math.round(expectedRevenuePerHa * hectares);
      const expectedProfitBdt = expectedRevenueBdt - estimatedCostBdt;
      const seedRequirementKg = Number((crop.seedRateKgPerHa * hectares).toFixed(2));

      const risksBn: string[] = [];
      if (gateBlockedReasonBn) risksBn.push(gateBlockedReasonBn);
      if (!phInRange) risksBn.push(`মাটির pH (${ph}) আদর্শ পরিসর (${crop.soilPh.min}-${crop.soilPh.max}) থেকে কিছুটা ভিন্ন।`);
      if (resolved.aez.salinityRisk !== 'none' && crop.salinityTolerance.startsWith('Low')) {
        risksBn.push(`উপকূলীয়/লবণাক্ততা ঝুঁকি (${resolved.aez.salinityRisk}): লবণাক্ততা সহিষ্ণু জাত ব্যবহার করুন।`);
      }

      return {
        slug: crop.slug,
        nameBn: crop.nameBn,
        nameEn: crop.nameEn,
        scientificName: crop.scientificName,
        categoryBn: crop.categoryBn,
        seasons: crop.seasons,
        suitabilityScore: totalScore,
        suitabilityCategory: category,
        suitabilityCategoryBn: categoryBn,
        agronomicGatePassed: !gateBlockedReasonBn,
        gateBlockedReasonBn,
        scoreBreakdown: {
          soilAndAez: { score: soilLocScore, max: 30, labelBn: 'মাটি ও AEZ উপযোগিতা' },
          season: { score: seasonScore, max: 20, labelBn: 'মৌসুম সামঞ্জস্যতা' },
          weather: { score: weatherScore, max: 20, labelBn: 'লাইভ আবহাওয়া উপযোগিতা' },
          water: { score: waterScore, max: 10, labelBn: 'সেচ ও পানির প্রাপ্যতা' },
          historicalYield: { score: yieldScore, max: 10, labelBn: 'ঐতিহাসিক ফলন স্থিতিশীলতা' },
          marketPotential: { score: marketScore, max: 10, labelBn: 'বাজার ও লাভের সম্ভাবনা' },
        },
        economics: {
          area,
          unit,
          hectares,
          seedRequirementKg,
          estimatedCostBdt,
          expectedProductionTon,
          productionRangeTon: [minProductionTon, maxProductionTon],
          expectedRevenueBdt,
          expectedProfitBdt,
          referencePriceRangeBdtPerKg: crop.referenceMarketPriceBdtPerKg,
          durationDays: crop.durationDays,
        },
        faostatNationalBenchmark: latestFao || null,
        topVariety: crop.varieties[0] || null,
        reasonsBn: [
          seasonMatch ? `বর্তমান ${activeSeason} মৌসুমের সাথে সামঞ্জস্যপূর্ণ।` : `এই ফসল মূলত ${crop.seasons.join(', ')} মৌসুমের।`,
          aezMatch ? `${resolved.aez.nameBn} (${resolved.aez.code}) অঞ্চলে চাষের উপযোগী।` : `AEZ অঞ্চলের সাথে আংশিক সামঞ্জস্যপূর্ণ।`,
          `১০ দিনের গড় পূর্বাভাস তাপমাত্রা ${avgForecastTemp.toFixed(1)}°C (আদর্শ: ${crop.tempRangeC.min}-${crop.tempRangeC.max}°C)।`,
        ],
        risksBn,
        sourceAttribution: crop.sourceAttribution,
      };
    });

    ranked.sort((a, b) => b.suitabilityScore - a.suitabilityScore);

    return {
      data: {
        activeSeason,
        resolvedLocation: resolved,
        weatherSnapshot: {
          currentTempC: weatherEnv.data.current.temperatureC,
          avgForecast10dTempC: Number(avgForecastTemp.toFixed(1)),
          totalForecast10dRainMm: Number(totalForecastRain10d.toFixed(1)),
          advisories: weatherEnv.data.advisories,
        },
        soilSnapshot: soilEnv.data,
        recommendations: ranked,
      },
      provenance: {
        sourceName: 'Smart Krishi Multi-Source Engine (Open-Meteo + SoilGrids + BARC AEZ + BRRI/BARI + FAOSTAT)',
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: soilEnv.provenance.geographicLevel,
        measurementType: 'ESTIMATE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: Math.round((weatherEnv.provenance.coveragePercent + soilEnv.provenance.coveragePercent) / 2),
        limitations: [
          'Scoring weights (30/20/20/10/10/10) are configurable initial guidelines, not a universal agronomic formula.',
          'Economic profit uses DAM historical baseline reference prices; verify current local haat price before planting.',
          ...soilEnv.provenance.limitations,
        ],
      },
    };
  }

  getRotationPlan(input: { cropSlug?: string; landType?: string }) {
    const catalog = cropsCatalog as any[];
    const currentCrop =
      catalog.find((c) => c.slug === input.cropSlug) ||
      catalog.find((c) => c.slug === 'boro-rice') ||
      catalog[0];

    const landType = input.landType || 'Medium High';
    const isPulseOrLegume = (c: any) =>
      String(c.categorySlug || c.category || '').toLowerCase().includes('pulse') ||
      ['lentil', 'mungbean', 'blackgram', 'chickpea', 'soybean', 'pea'].some((k) =>
        String(c.slug).includes(k),
      );

    const pickForSeason = (seasonKey: 'Robi' | 'Kharif-1' | 'Kharif-2', excludeSlugs: Set<string>) => {
      const candidates = catalog
        .filter((c) => !excludeSlugs.has(c.slug))
        .filter((c) => {
          const seasons: string[] = Array.isArray(c.seasons) ? c.seasons : [];
          return seasons.includes(seasonKey) || (seasonKey === 'Robi' && seasons.includes('Rabi'));
        });

      const scored = candidates.map((c) => {
        let score = 50;
        const reasonsBn: string[] = [];

        // Break pest/disease cycle: reward different category
        if (c.category !== currentCrop.category) {
          score += 20;
          reasonsBn.push('ভিন্ন ফসল পরিবার — রোগ ও পোকার চক্র ভাঙে।');
        } else {
          score -= 10;
          reasonsBn.push('একই পরিবার — পরপর চাষ করলে রোগের ঝুঁকি কিছুটা বাড়তে পারে।');
        }

        // Reward nitrogen-fixing pulses/legumes for soil health
        if (isPulseOrLegume(c)) {
          score += 22;
          reasonsBn.push('ডাল/শিম জাতীয় ফসল — মাটিতে প্রাকৃতিক নাইট্রোজেন বাড়ায়।');
        }

        // Land type match
        const lands: string[] = Array.isArray(c.suitableLandTypes) ? c.suitableLandTypes : [];
        if (lands.length === 0 || lands.includes(landType)) {
          score += 12;
          reasonsBn.push(`${landType} জমির সাথে মানানসই।`);
        }

        const minP = Number(c.referenceMarketPriceBdtPerKg?.min) || 20;
        const maxP = Number(c.referenceMarketPriceBdtPerKg?.max) || 35;
        const midYield =
          ((Number(c.expectedYieldTonPerHa?.min) || 2) + (Number(c.expectedYieldTonPerHa?.max) || 4)) / 2;
        const estProfitPerBigha = Math.round(
          (midYield * 1000 * ((minP + maxP) / 2) - (Number(c.estimatedCostBdtPerHa) || 60000)) *
            0.133546,
        );

        return {
          slug: c.slug,
          nameBn: c.nameBn,
          nameEn: c.nameEn,
          categoryBn: c.categoryBn,
          imageUrl: c.imageUrl,
          durationDays: c.durationDays,
          isNitrogenFixer: isPulseOrLegume(c),
          estProfitPerBighaBdt: estProfitPerBigha,
          score,
          reasonsBn,
        };
      });

      scored.sort((a, b) => b.score - a.score);
      return scored.slice(0, 3);
    };

    const used = new Set<string>([currentCrop.slug]);
    const robiOptions = pickForSeason('Robi', used);
    if (robiOptions[0]) used.add(robiOptions[0].slug);
    const kharif1Options = pickForSeason('Kharif-1', used);
    if (kharif1Options[0]) used.add(kharif1Options[0].slug);
    const kharif2Options = pickForSeason('Kharif-2', used);

    return {
      data: {
        baseCrop: {
          slug: currentCrop.slug,
          nameBn: currentCrop.nameBn,
          categoryBn: currentCrop.categoryBn,
        },
        landType,
        seasons: [
          {
            seasonKey: 'Robi',
            labelBn: 'রবি মৌসুম (নভেম্বর – মার্চ)',
            recommended: robiOptions,
          },
          {
            seasonKey: 'Kharif-1',
            labelBn: 'খরিফ-১ মৌসুম (মার্চ – জুন)',
            recommended: kharif1Options,
          },
          {
            seasonKey: 'Kharif-2',
            labelBn: 'খরিফ-২ মৌসুম (জুলাই – অক্টোবর)',
            recommended: kharif2Options,
          },
        ],
        soilBenefitTipBn:
          'একই জমিতে বছরে অন্তত একবার ডাল/শিম জাতীয় ফসল রাখলে মাটির উর্বরতা ও জৈব কার্বন বাড়ে এবং সারের খরচ কমে।',
      },
      provenance: {
        sourceName: 'BARC Cropping Pattern Guideline (Rule-Based Rotation Engine)',
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'ESTIMATE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [
          'Rotation pairs prioritize different crop families and nitrogen-fixing pulses; verify local irrigation/drainage before final planting.',
        ],
      },
    };
  }
}
