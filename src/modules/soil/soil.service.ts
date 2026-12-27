import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LAND_UNITS, LandUnitKey, ProvenanceEnvelope, toHectares } from '../../common/provenance';
import { DatabaseService } from '../database/database.service';
import { AezZone, LocationsService } from '../locations/locations.service';
import cropsCatalog from '../../data/crops-catalog.json';

export interface SoilAnalysisResult {
  ph: number | null;
  organicCarbonGPerKg: number | null;
  nitrogenGPerKg: number | null;
  clayPercent: number | null;
  sandPercent: number | null;
  siltPercent: number | null;
  textureClass: string;
  textureClassBn: string;
  salinityRisk: string;
  sourceMode: 'SOILGRIDS_EXACT' | 'SOILGRIDS_NEARBY_AGRICULTURAL' | 'AEZ_SRDI_BASELINE';
  sampledCoordinates: { lat: number; lon: number };
  recommendationsBn: string[];
}

function classifyTexture(clay: number | null, sand: number | null): { en: string; bn: string } {
  if (clay === null || sand === null) return { en: 'Loam (Regional Estimate)', bn: 'দোআঁশ (আঞ্চলিক অনুমান)' };
  const silt = Math.max(0, 100 - clay - sand);
  if (clay >= 40) return { en: 'Clay', bn: 'এঁটেল মাটি' };
  if (clay >= 27 && sand <= 45) return { en: silt >= 40 ? 'Silty Clay Loam' : 'Clay Loam', bn: silt >= 40 ? 'পলি-এঁটেল দোআঁশ' : 'এঁটেল দোআঁশ' };
  if (sand >= 70) return { en: 'Sandy Loam', bn: 'বেলে দোআঁশ' };
  if (silt >= 50) return { en: 'Silt Loam', bn: 'পলি দোআঁশ' };
  return { en: 'Loam', bn: 'দোআঁশ মাটি' };
}

@Injectable()
export class SoilService {
  private readonly logger = new Logger(SoilService.name);
  private readonly cache = new Map<string, { expiresAt: number; payload: ProvenanceEnvelope<SoilAnalysisResult> }>();

  constructor(
    private readonly locationsService: LocationsService,
    private readonly db: DatabaseService,
  ) {}

  private async fetchSoilGridsPoint(lat: number, lon: number) {
    const url =
      `https://rest.isric.org/soilgrids/v2.0/properties/query?lat=${lat}&lon=${lon}` +
      `&property=phh2o&property=soc&property=nitrogen&property=clay&property=sand&depth=0-5cm&value=mean`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const json: any = await res.json();
    const layers: any[] = json?.properties?.layers ?? [];
    const extract = (name: string) => {
      const layer = layers.find((l) => l.name === name);
      const mean = layer?.depths?.[0]?.values?.mean;
      const factor = layer?.unit_measure?.d_factor || 1;
      return typeof mean === 'number' ? Number((mean / factor).toFixed(2)) : null;
    };
    const ph = extract('phh2o');
    const soc = extract('soc');
    const nitrogen = extract('nitrogen');
    const clay = extract('clay');
    const sand = extract('sand');
    if (ph === null && clay === null && soc === null) return null;
    return { ph, soc, nitrogen, clay, sand };
  }

  async getSoilProfile(params: {
    upazilaId?: string;
    lat?: number;
    lon?: number;
    manualPh?: number;
  }): Promise<ProvenanceEnvelope<SoilAnalysisResult> & { resolvedLocation: ReturnType<LocationsService['resolveLocation']> }> {
    const resolved = this.locationsService.resolveLocation({
      upazilaId: params.upazilaId,
      lat: params.lat,
      lon: params.lon,
    });
    const { lat, lon } = resolved.coordinates;
    const key = `${lat.toFixed(3)},${lon.toFixed(3)},${params.manualPh ?? ''}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.payload, resolvedLocation: resolved };
    }

    let sgData: Awaited<ReturnType<SoilService['fetchSoilGridsPoint']>> = null;
    let sourceMode: SoilAnalysisResult['sourceMode'] = 'AEZ_SRDI_BASELINE';
    let sampled = { lat, lon };

    try {
      sgData = await this.fetchSoilGridsPoint(lat, lon);
      if (sgData) {
        sourceMode = 'SOILGRIDS_EXACT';
      } else {
        // Retry nearby agricultural offsets (~2.5 km) if point fell inside urban/river mask
        const offsets = [
          [0.025, 0.025],
          [-0.025, 0.025],
        ];
        for (const [dLat, dLon] of offsets) {
          sgData = await this.fetchSoilGridsPoint(lat + dLat, lon + dLon);
          if (sgData) {
            sourceMode = 'SOILGRIDS_NEARBY_AGRICULTURAL';
            sampled = { lat: Number((lat + dLat).toFixed(4)), lon: Number((lon + dLon).toFixed(4)) };
            break;
          }
        }
      }
    } catch (err) {
      this.logger.warn(`SoilGrids query failed for ${lat},${lon}: ${(err as Error).message}`);
    }

    const aez: AezZone = resolved.aez;
    const midAezPh = Number(((aez.soilPhRange[0] + aez.soilPhRange[1]) / 2).toFixed(2));
    const effectivePh = params.manualPh ?? sgData?.ph ?? midAezPh;
    const clay = sgData?.clay ?? null;
    const sand = sgData?.sand ?? null;
    const silt = clay !== null && sand !== null ? Number(Math.max(0, 100 - clay - sand).toFixed(2)) : null;
    const tex = sgData
      ? classifyTexture(clay, sand)
      : { en: aez.soilTexture, bn: `${aez.soilTexture} (${aez.nameBn})` };

    const recsBn: string[] = [];
    if (effectivePh < 5.5) {
      recsBn.push(`মাটি কিছুটা অম্লীয় (pH ${effectivePh}): জমি তৈরির সময় শতাংশ প্রতি ১-১.৫ কেজি ডলোচুন প্রয়োগ উপকারী হতে পারে (মাটি পরীক্ষা সাপেক্ষে)।`);
    } else if (effectivePh > 7.5) {
      recsBn.push(`মাটি কিছুটা ক্ষারীয় (pH ${effectivePh}): জৈব সার (গোবর/কম্পোস্ট) এবং জিংক/বোরন ব্যবস্থাপনায় গুরুত্ব দিন।`);
    } else {
      recsBn.push(`মাটির pH (${effectivePh}) অধিকাংশ প্রধান ফসলের জন্য অনুকূল পরিসরে রয়েছে।`);
    }
    if (sgData?.soc !== null && sgData?.soc !== undefined && sgData.soc < 12) {
      recsBn.push('মাটিতে জৈব পদার্থের পরিমাণ কম হতে পারে — প্রতি বিঘায় ৩০০-৫০০ কেজি পচা গোবর বা কম্পোস্ট ব্যবহার করুন।');
    }
    if (aez.salinityRisk !== 'none') {
      recsBn.push(`সতর্কতা (${aez.code}): এই অঞ্চলে শুষ্ক মৌসুমে ${aez.salinityRisk} লবণাক্ততার ঝুঁকি থাকে — লবণাক্ততা সহিষ্ণু জাত বেছে নিন।`);
    }

    const limitations: string[] = [
      'True farm-level NPK & micronutrient doses require an SRDI laboratory soil test.',
    ];
    if (sourceMode === 'SOILGRIDS_NEARBY_AGRICULTURAL') {
      limitations.push(
        `Exact coordinate (${lat.toFixed(4)}, ${lon.toFixed(4)}) is masked in SoilGrids (urban/water); sampled nearby farmland (${sampled.lat}, ${sampled.lon}).`,
      );
    } else if (sourceMode === 'AEZ_SRDI_BASELINE') {
      limitations.push(
        `SoilGrids pixel masked or unreachable; showing BARC/SRDI ${aez.code} (${aez.nameEn}) regional baseline.`,
      );
    }

    const payload: ProvenanceEnvelope<SoilAnalysisResult> = {
      data: {
        ph: effectivePh,
        organicCarbonGPerKg: sgData?.soc ?? null,
        nitrogenGPerKg: sgData?.nitrogen ?? null,
        clayPercent: clay,
        sandPercent: sand,
        siltPercent: silt,
        textureClass: tex.en,
        textureClassBn: tex.bn,
        salinityRisk: aez.salinityRisk,
        sourceMode,
        sampledCoordinates: sampled,
        recommendationsBn: recsBn,
      },
      provenance: {
        sourceName:
          params.manualPh !== undefined
            ? 'Farmer Input + ISRIC SoilGrids v2.0 / BARC AEZ'
            : sourceMode === 'AEZ_SRDI_BASELINE'
              ? `BARC/SRDI ${aez.code} Baseline`
              : 'ISRIC SoilGrids v2.0 (250m Satellite-Modeled Soil)',
        sourceUrl: sourceMode === 'AEZ_SRDI_BASELINE' ? 'https://srdi.gov.bd/' : 'https://rest.isric.org/',
        geographicLevel: params.manualPh !== undefined ? 'FARM_EXACT' : sourceMode === 'AEZ_SRDI_BASELINE' ? 'AEZ' : 'FARM_EXACT',
        measurementType: params.manualPh !== undefined ? 'MEASURED_LAB' : 'SATELLITE_MODEL',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: sgData ? 100 : 55,
        limitations,
      },
    };

    this.cache.set(key, { expiresAt: Date.now() + 6 * 3600_000, payload });
    if (this.db.isConnected() && this.db.SoilProfileModel) {
      this.db.SoilProfileModel.create({
        locationKey: key,
        upazilaId: resolved.upazila.id,
        ph: effectivePh,
        organicCarbonGPerKg: sgData?.soc ?? null,
        nitrogenGPerKg: sgData?.nitrogen ?? null,
        clayPercent: clay,
        sandPercent: sand,
        siltPercent: silt,
        textureClassBn: tex.bn,
        sourceMode,
      }).catch(() => {});
    }
    return { ...payload, resolvedLocation: resolved };
  }

  calculateFertilizer(params: { cropSlug: string; area: number; unit: LandUnitKey }) {
    const crop = (cropsCatalog as any[]).find((c) => c.slug === params.cropSlug);
    if (!crop) {
      throw new NotFoundException(`Crop '${params.cropSlug}' not found`);
    }
    const hectares = toHectares(params.area, params.unit);
    const calc = (kgPerHa: number) => Number((kgPerHa * hectares).toFixed(2));
    const f = crop.fertilizerKgPerHa;

    return {
      data: {
        cropSlug: crop.slug,
        cropNameBn: crop.nameBn,
        cropNameEn: crop.nameEn,
        inputArea: params.area,
        inputUnit: params.unit,
        unitLabelBn: LAND_UNITS[params.unit].labelBn,
        equivalentHectares: hectares,
        fertilizers: [
          { nameBn: 'ইউরিয়া (Urea - N)', nameEn: 'Urea', totalKg: calc(f.urea), perHaKg: f.urea, timingBn: 'জমি তৈরি ও ২-৩ কিস্তিতে উপরিপ্রয়োগ' },
          { nameBn: 'টিএসপি / ডিএপি (TSP - P)', nameEn: 'TSP', totalKg: calc(f.tsp), perHaKg: f.tsp, timingBn: 'শেষ চাষের সময় সম্পূর্ণ সার' },
          { nameBn: 'এমওপি / পটাশ (MoP - K)', nameEn: 'MoP', totalKg: calc(f.mop), perHaKg: f.mop, timingBn: 'শেষ চাষ ও আংশিক উপরিপ্রয়োগ (ফসলভেদে)' },
          { nameBn: 'জিপসাম (Gypsum - S)', nameEn: 'Gypsum', totalKg: calc(f.gypsum), perHaKg: f.gypsum, timingBn: 'জমি তৈরির সময়' },
          { nameBn: 'জিংক সালফেট (Zinc Sulphate)', nameEn: 'Zinc Sulphate', totalKg: calc(f.zincSulphate), perHaKg: f.zincSulphate, timingBn: 'জমি তৈরির সময় (ইউরিয়া/টিএসপির সাথে একত্রে নয়)' },
        ],
      },
      provenance: {
        sourceName: `${crop.sourceAttribution} (BARC FRG-2024 Aligned Baseline)`,
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'OFFICIAL_GUIDELINE',
        lastSyncedAt: '2026-12-21T00:00:00.000Z',
        coveragePercent: 100,
        limitations: [
          'Medium soil fertility baseline assumed; adjust using SRDI Upazila soil test card (Sar Suparish Card) when available.',
        ],
      },
    };
  }
}
