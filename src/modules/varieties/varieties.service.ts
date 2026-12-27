import { Injectable } from '@nestjs/common';
import cropVarietiesData from '../../data/crop-varieties.json';
import { ProvenanceEnvelope } from '../../common/provenance';
import { escapeRegex } from '../../common/security.utils';
import { DatabaseService } from '../database/database.service';

export interface VarietyQueryParams {
  cropSlug?: string;
  categorySlug?: string;
  sort?: 'yield' | 'resistance' | 'duration';
  minResistance?: number;
  search?: string;
  includeDrafts?: boolean;
}

@Injectable()
export class VarietiesService {
  constructor(private readonly db: DatabaseService) {}

  async findAll(params: VarietyQueryParams = {}): Promise<ProvenanceEnvelope<any[]>> {
    let items: any[];

    if (this.db.isConnected() && this.db.CropVarietyModel) {
      const filter: Record<string, any> = {};
      if (!params.includeDrafts) filter.status = 'Published';
      if (params.cropSlug) filter.cropSlug = params.cropSlug;
      if (params.categorySlug) filter.categorySlug = params.categorySlug;
      if (params.minResistance) {
        filter.diseaseResistanceScore = { $gte: Number(params.minResistance) };
      }
      if (params.search?.trim()) {
        const rx = new RegExp(escapeRegex(params.search.trim()), 'i');
        filter.$or = [
          { name: rx },
          { nameBn: rx },
          { cropNameBn: rx },
          { resistantDiseasesBn: rx },
          { climateToleranceBn: rx },
        ];
      }

      const sortObj: Record<string, 1 | -1> =
        params.sort === 'resistance'
          ? { diseaseResistanceScore: -1, yieldPotentialTonHa: -1 }
          : params.sort === 'duration'
            ? { durationDays: 1, yieldPotentialTonHa: -1 }
            : { yieldPotentialTonHa: -1, diseaseResistanceScore: -1 };

      items = await this.db.CropVarietyModel.find(filter).sort(sortObj).lean();
    } else {
      items = (cropVarietiesData as any[]).filter((v) => {
        if (!params.includeDrafts && v.status !== 'Published') return false;
        if (params.cropSlug && v.cropSlug !== params.cropSlug) return false;
        if (params.categorySlug && v.categorySlug !== params.categorySlug) return false;
        if (params.minResistance && v.diseaseResistanceScore < Number(params.minResistance)) return false;
        if (params.search?.trim()) {
          const q = params.search.trim().toLowerCase();
          const hit =
            v.name.toLowerCase().includes(q) ||
            v.nameBn.toLowerCase().includes(q) ||
            v.cropNameBn.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });
      items.sort((a, b) => {
        if (params.sort === 'resistance') return b.diseaseResistanceScore - a.diseaseResistanceScore;
        if (params.sort === 'duration') return a.durationDays - b.durationDays;
        return b.yieldPotentialTonHa - a.yieldPotentialTonHa;
      });
    }

    return {
      data: items,
      provenance: {
        sourceName: this.db.isConnected()
          ? 'MongoDB (cropVarieties) — BARI, BRRI, BINA, BJRI'
          : 'BARI, BRRI, BINA, BJRI Curated Variety Catalog',
        sourceUrl: 'https://barc.gov.bd/',
        geographicLevel: 'NATIONAL',
        measurementType: 'OFFICIAL_GUIDELINE',
        lastSyncedAt: new Date().toISOString(),
        coveragePercent: 100,
        limitations: [
          'Yield potential reflects research-station optimal trials; disease resistance scores (1-5) summarize official variety release notes.',
        ],
      },
    };
  }

  async getInsights(cropSlug?: string) {
    const res = await this.findAll({ cropSlug, sort: 'yield' });
    const list = res.data;

    const highestYieldVariety = list.length
      ? [...list].sort((a, b) => b.yieldPotentialTonHa - a.yieldPotentialTonHa)[0]
      : null;

    const highestResistanceVariety = list.length
      ? [...list].sort(
          (a, b) =>
            b.diseaseResistanceScore - a.diseaseResistanceScore ||
            b.yieldPotentialTonHa - a.yieldPotentialTonHa,
        )[0]
      : null;

    const fastestVariety = list.length
      ? [...list].sort((a, b) => a.durationDays - b.durationDays)[0]
      : null;

    return {
      data: {
        cropSlug: cropSlug || 'all',
        totalVarieties: list.length,
        highestYieldVariety,
        highestResistanceVariety,
        fastestVariety,
        varieties: list,
      },
      provenance: res.provenance,
    };
  }
}
