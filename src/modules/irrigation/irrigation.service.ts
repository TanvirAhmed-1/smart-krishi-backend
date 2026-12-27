import { Injectable, NotFoundException } from '@nestjs/common';
import cropsCatalog from '../../data/crops-catalog.json';
import { ProvenanceEnvelope } from '../../common/provenance';
import { LocationsService } from '../locations/locations.service';
import { WeatherService } from '../weather/weather.service';

const UNIT_TO_HA: Record<string, number> = {
  decimal: 0.004047,
  bigha: 0.1335,
  acre: 0.4047,
  hectare: 1,
};

@Injectable()
export class IrrigationService {
  constructor(
    private readonly locationsService: LocationsService,
    private readonly weatherService: WeatherService,
  ) {}

  async getRecommendation(params: {
    upazilaId?: string;
    cropSlug?: string;
    area?: number;
    unit?: string;
    soilTypeBn?: string;
  }): Promise<ProvenanceEnvelope<any>> {
    const resolved = this.locationsService.resolveLocation({ upazilaId: params.upazilaId || '1' });
    const crop =
      (cropsCatalog as any[]).find((c) => c.slug === (params.cropSlug || 'potato')) ||
      (cropsCatalog as any[])[0];
    if (!crop) throw new NotFoundException('Crop not found');

    const weatherRes = await this.weatherService.getWeather(
      resolved.coordinates.lat,
      resolved.coordinates.lon,
    );
    const w = weatherRes.data;
    const soilMoisture = w.current.soilMoisture0to7cm ?? 0.25;
    const et0 = w.current.et0HourlyMm ?? 0.15;
    const rainNext3DaysMm = (w.forecastDaily || [])
      .slice(0, 3)
      .reduce((sum, d) => sum + (Number(d.precipitationMm) || 0), 0);

    const reqFactor = crop.waterRequirement === 'High' ? 1.35 : crop.waterRequirement === 'Low' ? 0.65 : 1.0;
    const areaHa = (Number(params.area) || 1) * (UNIT_TO_HA[params.unit || 'bigha'] || 0.1335);

    let irrigationNeededNow = false;
    let urgencyBn = 'স্বাভাবিক পর্যবেক্ষণ';
    let recommendationBn = '';
    let waterDepthMm = 0;

    if (rainNext3DaysMm >= 20) {
      urgencyBn = 'সেচ স্থগিত / নিষ্কাশন সতর্কতা';
      recommendationBn = `আগামী ৩ দিনে প্রায় ${rainNext3DaysMm.toFixed(1)} মি.মি. বৃষ্টির সম্ভাবনা রয়েছে। এখন সেচ দেবেন না; জমির অতিরিক্ত পানি বের করার নালা পরিষ্কার রাখুন।`;
    } else if (soilMoisture < 0.2 || (crop.waterRequirement === 'High' && soilMoisture < 0.3 && rainNext3DaysMm < 5)) {
      irrigationNeededNow = true;
      waterDepthMm = Math.round(25 * reqFactor);
      urgencyBn = 'তাৎক্ষণিক সেচ প্রয়োজন';
      recommendationBn = `মাটির উপরিভাগের আর্দ্রতা কম (${Math.round(soilMoisture * 100)}%) ও বৃষ্টির সম্ভাবনা কম। ${crop.nameBn}-এর জন্য হালকা থেকে মাঝারি (${waterDepthMm} মি.মি.) সেচ দিন।`;
    } else {
      waterDepthMm = Math.round(18 * reqFactor);
      urgencyBn = '৩–৫ দিন পর পুনরায় যাচাই';
      recommendationBn = `বর্তমানে মাটির আর্দ্রতা (${Math.round(soilMoisture * 100)}%) সন্তোষজনক। পরবর্তী সেচের জন্য ${waterDepthMm} মি.মি. পানি প্রয়োজন হতে পারে।`;
    }

    const estimatedLiters = Math.round(waterDepthMm * areaHa * 10_000);
    const reviewDate = new Date(Date.now() + (irrigationNeededNow ? 2 : 4) * 86400_000)
      .toISOString()
      .slice(0, 10);

    return {
      data: {
        upazilaBn: resolved.upazila.bn_name,
        cropSlug: crop.slug,
        cropNameBn: crop.nameBn,
        cropWaterRequirement: crop.waterRequirement,
        soilMoisturePercent: Math.round(soilMoisture * 100),
        rainNext3DaysMm: Number(rainNext3DaysMm.toFixed(1)),
        et0HourlyMm: et0,
        irrigationNeededNow,
        urgencyBn,
        recommendedDepthMm: waterDepthMm,
        estimatedLiters,
        recommendationBn,
        drainagePrecautionBn:
          rainNext3DaysMm >= 15
            ? 'জলাবদ্ধতা এড়াতে জমির আইল কেটে পানি নিষ্কাশনের ব্যবস্থা রাখুন।'
            : 'সেচের পর জমিতে পানি জমে থাকলে তা সরিয়ে দিন (বিশেষত আলু, মরিচ ও সবজিতে)।',
        methodBn:
          crop.irrigationGuideBn ||
          'ফসলের সারি ও নালা পদ্ধতিতে (Furrow/Drip) সকাল বা বিকেলে সেচ দিন।',
        nextReviewDate: reviewDate,
      },
      provenance: {
        sourceName: 'Open-Meteo Soil Moisture/Forecast + BARC/BARI Irrigation Rules',
        sourceUrl: 'https://open-meteo.com/en/docs',
        geographicLevel: 'UPAZILA',
        measurementType: 'FORECAST',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [
          'Soil moisture uses Open-Meteo 0–7cm model grid rather than in-field soil tensiometer sensors.',
        ],
      },
    };
  }
}
