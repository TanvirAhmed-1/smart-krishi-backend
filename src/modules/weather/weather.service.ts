import { Injectable, Logger } from '@nestjs/common';
import { ProvenanceEnvelope } from '../../common/provenance';
import { DatabaseService } from '../database/database.service';

export interface WeatherAlertItem {
  code: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  titleBn: string;
  titleEn: string;
  reasonBn: string;
  recommendedActionBn: string;
  validWindow: string;
}

export interface FarmerActionStatus {
  status: 'GOOD' | 'CAUTION' | 'WAIT';
  labelBn: string;
  reasonBn: string;
}

export interface FarmerTodayGuide {
  conditionBn: string;
  canSpray: FarmerActionStatus;
  canIrrigate: FarmerActionStatus;
  canHarvest: FarmerActionStatus;
  summaryTipBn: string;
}

export interface WeatherBundle {
  location: { latitude: number; longitude: number; timezone: string; elevation: number };
  current: {
    time: string;
    temperatureC: number;
    apparentTemperatureC: number;
    humidityPercent: number;
    precipitationMm: number;
    rainMm: number;
    cloudCoverPercent: number;
    windSpeedKmh: number;
    windDirectionDeg: number;
    weatherCode: number;
    soilMoisture0to7cm: number | null;
    soilMoisture7to28cm: number | null;
    soilTemp0to7cm: number | null;
    et0HourlyMm: number | null;
    vapourPressureDeficitKpa: number | null;
    measurementType: 'CURRENT_MODEL';
  };
  forecastDaily: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationMm: number;
    rainProbabilityPercent: number | null;
    windMaxKmh: number;
    et0DailyMm: number | null;
    weatherCode: number;
    measurementType: 'FORECAST';
  }>;
  historicalDaily: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationMm: number;
    windMaxKmh: number | null;
    et0DailyMm: number | null;
    measurementType: 'REANALYSIS';
  }>;
  advisories: WeatherAlertItem[];
  farmerTodayGuide: FarmerTodayGuide;
}

@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);
  private readonly cache = new Map<string, { expiresAt: number; payload: ProvenanceEnvelope<WeatherBundle> }>();

  constructor(private readonly db: DatabaseService) {}

  async getWeather(lat: number, lon: number): Promise<ProvenanceEnvelope<WeatherBundle>> {
    const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m` +
      `&hourly=soil_moisture_0_to_7cm,soil_moisture_7_to_28cm,soil_temperature_0_to_7cm,et0_fao_evapotranspiration,vapour_pressure_deficit` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,et0_fao_evapotranspiration` +
      `&forecast_days=10&timezone=Asia%2FDhaka`;

    const end = new Date(Date.now() - 2 * 86400_000);
    const start = new Date(end.getTime() - 9 * 86400_000);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    const archiveUrl =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${fmt(start)}&end_date=${fmt(end)}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,et0_fao_evapotranspiration` +
      `&timezone=Asia%2FDhaka`;

    let forecastJson: any = null;
    let archiveJson: any = null;
    const limitations: string[] = [
      'Forecast is model-based (Open-Meteo ECMWF/GFS), not local rain-gauge station observation.',
      'Historical 10-day series uses ERA5-Land reanalysis (lag ~2-5 days from real-time).',
    ];

    try {
      const [fRes, aRes] = await Promise.all([
        fetch(forecastUrl, { signal: AbortSignal.timeout(8000) }),
        fetch(archiveUrl, { signal: AbortSignal.timeout(8000) }),
      ]);
      if (fRes.ok) forecastJson = await fRes.json();
      if (aRes.ok) archiveJson = await aRes.json();
    } catch (err) {
      this.logger.warn(`Open-Meteo fetch failed for ${key}: ${(err as Error).message}`);
      limitations.push('Live Open-Meteo connection failed or timed out; partial/unavailable data noted.');
    }

    const forecastDaily: WeatherBundle['forecastDaily'] = [];
    if (forecastJson?.daily?.time) {
      const d = forecastJson.daily;
      for (let i = 0; i < d.time.length; i++) {
        forecastDaily.push({
          date: d.time[i],
          tempMaxC: d.temperature_2m_max?.[i] ?? 0,
          tempMinC: d.temperature_2m_min?.[i] ?? 0,
          precipitationMm: d.precipitation_sum?.[i] ?? 0,
          rainProbabilityPercent: d.precipitation_probability_max?.[i] ?? null,
          windMaxKmh: d.wind_speed_10m_max?.[i] ?? 0,
          et0DailyMm: d.et0_fao_evapotranspiration?.[i] ?? null,
          weatherCode: d.weather_code?.[i] ?? 0,
          measurementType: 'FORECAST',
        });
      }
    }

    const historicalDaily: WeatherBundle['historicalDaily'] = [];
    if (archiveJson?.daily?.time) {
      const h = archiveJson.daily;
      for (let i = 0; i < h.time.length; i++) {
        historicalDaily.push({
          date: h.time[i],
          tempMaxC: h.temperature_2m_max?.[i] ?? 0,
          tempMinC: h.temperature_2m_min?.[i] ?? 0,
          precipitationMm: h.precipitation_sum?.[i] ?? 0,
          windMaxKmh: h.wind_speed_10m_max?.[i] ?? null,
          et0DailyMm: h.et0_fao_evapotranspiration?.[i] ?? null,
          measurementType: 'REANALYSIS',
        });
      }
    }

    // Match current hour index in hourly arrays
    const currentTime: string = forecastJson?.current?.time ?? new Date().toISOString();
    const hourPrefix = currentTime.slice(0, 13);
    const hourlyTimes: string[] = forecastJson?.hourly?.time ?? [];
    let hIdx = hourlyTimes.findIndex((t) => t.startsWith(hourPrefix));
    if (hIdx < 0) hIdx = 0;

    const current: WeatherBundle['current'] = {
      time: currentTime,
      temperatureC: forecastJson?.current?.temperature_2m ?? 0,
      apparentTemperatureC: forecastJson?.current?.apparent_temperature ?? 0,
      humidityPercent: forecastJson?.current?.relative_humidity_2m ?? 0,
      precipitationMm: forecastJson?.current?.precipitation ?? 0,
      rainMm: forecastJson?.current?.rain ?? 0,
      cloudCoverPercent: forecastJson?.current?.cloud_cover ?? 0,
      windSpeedKmh: forecastJson?.current?.wind_speed_10m ?? 0,
      windDirectionDeg: forecastJson?.current?.wind_direction_10m ?? 0,
      weatherCode: forecastJson?.current?.weather_code ?? 0,
      soilMoisture0to7cm: forecastJson?.hourly?.soil_moisture_0_to_7cm?.[hIdx] ?? null,
      soilMoisture7to28cm: forecastJson?.hourly?.soil_moisture_7_to_28cm?.[hIdx] ?? null,
      soilTemp0to7cm: forecastJson?.hourly?.soil_temperature_0_to_7cm?.[hIdx] ?? null,
      et0HourlyMm: forecastJson?.hourly?.et0_fao_evapotranspiration?.[hIdx] ?? null,
      vapourPressureDeficitKpa: forecastJson?.hourly?.vapour_pressure_deficit?.[hIdx] ?? null,
      measurementType: 'CURRENT_MODEL',
    };

    const advisories = this.computeAgriAdvisories(current, forecastDaily);
    const farmerTodayGuide = this.computeFarmerTodayGuide(current, forecastDaily);

    const payload: ProvenanceEnvelope<WeatherBundle> = {
      data: {
        location: {
          latitude: forecastJson?.latitude ?? lat,
          longitude: forecastJson?.longitude ?? lon,
          timezone: forecastJson?.timezone ?? 'Asia/Dhaka',
          elevation: forecastJson?.elevation ?? 0,
        },
        current,
        forecastDaily,
        historicalDaily,
        advisories,
        farmerTodayGuide,
      },
      provenance: {
        sourceName: 'Open-Meteo Weather Forecast & Historical ERA5-Land Archive',
        sourceUrl: 'https://open-meteo.com/',
        geographicLevel: 'FARM_EXACT',
        measurementType: forecastJson ? 'FORECAST' : 'ESTIMATE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: forecastJson && archiveJson ? 100 : forecastJson ? 60 : 0,
        limitations,
        attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      },
    };

    if (forecastJson) {
      this.cache.set(key, { expiresAt: Date.now() + 30 * 60_000, payload });
      if (this.db.isConnected() && this.db.WeatherRecordModel) {
        this.db.WeatherRecordModel.create({
          locationKey: key,
          latitude: payload.data.location.latitude,
          longitude: payload.data.location.longitude,
          temperatureC: current.temperatureC,
          humidityPercent: current.humidityPercent,
          rainMm: current.rainMm,
          soilMoisture0to7cm: current.soilMoisture0to7cm,
          et0HourlyMm: current.et0HourlyMm,
          sourceName: 'Open-Meteo Forecast API',
        }).catch(() => {});
      }
    }
    return payload;
  }

  private computeAgriAdvisories(
    current: WeatherBundle['current'],
    forecast: WeatherBundle['forecastDaily'],
  ): WeatherAlertItem[] {
    const alerts: WeatherAlertItem[] = [];
    const next3Days = forecast.slice(0, 3);
    const rain3d = next3Days.reduce((s, d) => s + (d.precipitationMm || 0), 0);
    const maxTemp10d = forecast.length ? Math.max(...forecast.map((d) => d.tempMaxC)) : current.temperatureC;
    const minTemp10d = forecast.length ? Math.min(...forecast.map((d) => d.tempMinC)) : current.temperatureC;
    const maxWind10d = forecast.length ? Math.max(...forecast.map((d) => d.windMaxKmh)) : current.windSpeedKmh;

    if (rain3d >= 40) {
      alerts.push({
        code: 'HEAVY_RAIN_WATERLOGGING',
        severity: 'HIGH',
        titleBn: 'ভারী বৃষ্টিপাত ও জলবদ্ধতার ঝুঁকি',
        titleEn: 'Heavy Rainfall & Waterlogging Risk',
        reasonBn: `আগামী ৩ দিনে আনুমানিক ${rain3d.toFixed(1)} মিমি বৃষ্টির পূর্বাভাস রয়েছে।`,
        recommendedActionBn: 'সবজি ও আলু ক্ষেতের নালা পরিষ্কার রাখুন, আপাতত সেচ ও সার/বালাইনাশক প্রয়োগ স্থগিত রাখুন।',
        validWindow: 'Next 72 hours',
      });
    }

    if (maxTemp10d >= 36) {
      alerts.push({
        code: 'HEAT_STRESS',
        severity: 'HIGH',
        titleBn: 'তাপদাহ সতর্কতা (Heat Stress)',
        titleEn: 'Heat Stress Warning',
        reasonBn: `আগামী ১০ দিনে সর্বোচ্চ তাপমাত্রা ${maxTemp10d.toFixed(1)}°C পর্যন্ত উঠতে পারে।`,
        recommendedActionBn: 'সকাল বা বিকেলে হালকা সেচ দিন এবং ধানের ফুল আসার সময় জমিতে ২-৩ সেমি পানি ধরে রাখুন।',
        validWindow: 'Next 10 days',
      });
    }

    if (minTemp10d <= 12 && current.humidityPercent >= 75) {
      alerts.push({
        code: 'LATE_BLIGHT_COLD_HUMID',
        severity: 'MEDIUM',
        titleBn: 'শীত ও কুয়াশায় আলু/টমেটোর নাবীধ্বসা ঝুঁকি',
        titleEn: 'Cold & High Humidity Late Blight Risk',
        reasonBn: `সর্বনিম্ন তাপমাত্রা ${minTemp10d.toFixed(1)}°C এবং আর্দ্রতা ${current.humidityPercent}%।`,
        recommendedActionBn: 'আলু ও টমেটোর পাতা নিয়মিত পরীক্ষা করুন; কুয়াশাচ্ছন্ন আবহাওয়ায় কৃষি কর্মকর্তার পরামর্শে প্রতিরোধমূলক ব্যবস্থা নিন।',
        validWindow: 'Next 10 days',
      });
    }

    if (rain3d < 2 && current.soilMoisture0to7cm !== null && current.soilMoisture0to7cm < 0.18) {
      alerts.push({
        code: 'LOW_SOIL_MOISTURE_IRRIGATION',
        severity: 'MEDIUM',
        titleBn: 'মাটির আর্দ্রতা কম — সেচ প্রয়োজন হতে পারে',
        titleEn: 'Low Topsoil Moisture — Irrigation Review',
        reasonBn: `উপরিভাগের মাটির আর্দ্রতা ${(current.soilMoisture0to7cm * 100).toFixed(0)}% এবং আগামী ৩ দিনে বৃষ্টির সম্ভাবনা কম।`,
        recommendedActionBn: 'ফসলের বৃদ্ধি পর্যায় অনুযায়ী জমির জো দেখে হালকা সেচের পরিকল্পনা করুন।',
        validWindow: 'Next 72 hours',
      });
    }

    if (maxWind10d >= 35) {
      alerts.push({
        code: 'STRONG_WIND',
        severity: 'MEDIUM',
        titleBn: 'দমকা বাতাসের সতর্কতা',
        titleEn: 'Strong Wind Advisory',
        reasonBn: `আগামী ১০ দিনে বাতাসের গতিবেগ ${maxWind10d.toFixed(0)} কিমি/ঘণ্টা পর্যন্ত হতে পারে।`,
        recommendedActionBn: 'টমেটো, কলা ও লতানো ফসলের খুঁটি/মাচা শক্ত করুন এবং বাতাসের সময় স্প্রে করা থেকে বিরত থাকুন।',
        validWindow: 'Next 10 days',
      });
    }

    if (alerts.length === 0) {
      alerts.push({
        code: 'FAVORABLE_WEATHER',
        severity: 'LOW',
        titleBn: 'কৃষিকাজের জন্য অনুকূল আবহাওয়া',
        titleEn: 'Favorable Agricultural Weather',
        reasonBn: 'আগামী কয়েকদিনে চরম তাপমাত্রা বা অতিবৃষ্টির বড় কোনো ঝুঁকি দেখা যাচ্ছে না।',
        recommendedActionBn: 'নির্ধারিত সময়সূচি অনুযায়ী সার, সেচ ও আগাছা দমন কার্যক্রম পরিচালনা করুন।',
        validWindow: 'Next 10 days',
      });
    }

    return alerts;
  }

  public weatherCodeToBangla(code: number): string {
    if (code === 0) return 'পরিষ্কার রোদ';
    if (code === 1 || code === 2) return 'আংশিক মেঘলা';
    if (code === 3) return 'মেঘলা আকাশ';
    if (code === 45 || code === 48) return 'কুয়াশাচ্ছন্ন';
    if (code >= 51 && code <= 57) return 'গুঁড়ি গুঁড়ি বৃষ্টি';
    if (code >= 61 && code <= 65) return 'বৃষ্টিপাত';
    if (code >= 80 && code <= 82) return 'হঠাৎ দমকা বৃষ্টি';
    if (code >= 95) return 'ঝড় ও বজ্রবৃষ্টি';
    return 'স্বাভাবিক আবহাওয়া';
  }

  public computeFarmerTodayGuide(
    current: WeatherBundle['current'],
    forecast: WeatherBundle['forecastDaily'],
  ): FarmerTodayGuide {
    const today = forecast[0];
    const next3DaysRain = forecast.slice(0, 3).reduce((s, d) => s + (d.precipitationMm || 0), 0);
    const rainProbToday = today?.rainProbabilityPercent ?? 0;
    const conditionBn = this.weatherCodeToBangla(current.weatherCode);

    // Spray decision
    let canSpray: FarmerActionStatus;
    if (current.rainMm >= 1 || rainProbToday >= 60) {
      canSpray = {
        status: 'WAIT',
        labelBn: 'স্প্রে স্থগিত রাখুন',
        reasonBn: `বৃষ্টির সম্ভাবনা বেশি (${rainProbToday}%) — ওষুধ ধুয়ে যাওয়ার ঝুঁকি আছে।`,
      };
    } else if (current.windSpeedKmh >= 18) {
      canSpray = {
        status: 'CAUTION',
        labelBn: 'সতর্ক হয়ে স্প্রে করুন',
        reasonBn: `বাতাসের গতি ${Math.round(current.windSpeedKmh)} কিমি/ঘ — সকাল/বিকালে বাতাস কমলে দিন।`,
      };
    } else {
      canSpray = {
        status: 'GOOD',
        labelBn: 'স্প্রে করার উপযুক্ত',
        reasonBn: 'বাতাস কম ও বৃষ্টির ঝুঁকি নেই — প্রয়োজনমতো স্প্রে করতে পারেন।',
      };
    }

    // Irrigation decision
    let canIrrigate: FarmerActionStatus;
    if (next3DaysRain >= 15 || current.rainMm >= 5) {
      canIrrigate = {
        status: 'WAIT',
        labelBn: 'সেচ আপাতত বন্ধ রাখুন',
        reasonBn: `আগামী ৩ দিনে আনুমানিক ${next3DaysRain.toFixed(1)} মিমি বৃষ্টির সম্ভাবনা আছে।`,
      };
    } else if (current.soilMoisture0to7cm !== null && current.soilMoisture0to7cm < 0.2) {
      canIrrigate = {
        status: 'CAUTION',
        labelBn: 'হালকা সেচ প্রয়োজন',
        reasonBn: `মাটির উপরিভাগের আর্দ্রতা কম (${(current.soilMoisture0to7cm * 100).toFixed(0)}%)।`,
      };
    } else {
      canIrrigate = {
        status: 'GOOD',
        labelBn: 'মাটির আর্দ্রতা ভালো',
        reasonBn: 'নিয়মিত জমির জো দেখে প্রয়োজন অনুযায়ী সেচ দিন।',
      };
    }

    // Harvest & drying decision
    let canHarvest: FarmerActionStatus;
    if (current.rainMm >= 1 || rainProbToday >= 55) {
      canHarvest = {
        status: 'WAIT',
        labelBn: 'ফসল কাটা/শুকানো পিছিয়ে দিন',
        reasonBn: `আজ বৃষ্টির সম্ভাবনা ${rainProbToday}% — কাটা ফসল ভিজে নষ্ট হতে পারে।`,
      };
    } else if (current.humidityPercent >= 85) {
      canHarvest = {
        status: 'CAUTION',
        labelBn: 'সতর্কভাবে শুকান',
        reasonBn: `বাতাসে আর্দ্রতা বেশি (${current.humidityPercent}%) — রোদ দেখে ছড়িয়ে দিন।`,
      };
    } else if (current.cloudCoverPercent >= 70) {
      canHarvest = {
        status: 'GOOD',
        labelBn: 'ফসল কাটার উপযুক্ত',
        reasonBn: 'বৃষ্টির ঝুঁকি কম, তবে আকাশ মেঘলা — কাটা ফসল শুকানোর জন্য রোদের অপেক্ষা করুন।',
      };
    } else {
      canHarvest = {
        status: 'GOOD',
        labelBn: 'ফসল কাটা ও শুকানোর উপযুক্ত',
        reasonBn: 'আবহাওয়া শুষ্ক ও রোদালো — সংগ্রহ ও শুকানোর ভালো সময়।',
      };
    }

    const summaryTipBn =
      canSpray.status === 'WAIT' || canHarvest.status === 'WAIT'
        ? `আজ ${conditionBn} ও বৃষ্টির সম্ভাবনা আছে — নালা পরিষ্কার রাখুন এবং স্প্রে/শুকানো স্থগিত রাখুন।`
        : canIrrigate.status === 'CAUTION'
          ? `আজ ${conditionBn}, কিন্তু মাটি কিছুটা শুষ্ক — সকাল বা বিকালে হালকা সেচ দেওয়া ভালো।`
          : `আজ ${conditionBn} — কৃষিকাজের জন্য আবহাওয়া অনুকূল আছে।`;

    return {
      conditionBn,
      canSpray,
      canIrrigate,
      canHarvest,
      summaryTipBn,
    };
  }
}
