export type GeographicLevel =
  | 'FARM_EXACT'
  | 'UPAZILA'
  | 'DISTRICT'
  | 'AEZ'
  | 'NATIONAL';

export type MeasurementType =
  | 'MEASURED_LAB'
  | 'SATELLITE_MODEL'
  | 'FORECAST'
  | 'REANALYSIS'
  | 'OFFICIAL_GUIDELINE'
  | 'HISTORICAL_STATISTICS'
  | 'ESTIMATE';

export interface DataProvenance {
  sourceName: string;
  sourceUrl: string;
  geographicLevel: GeographicLevel;
  measurementType: MeasurementType;
  lastSyncedAt: string;
  coveragePercent: number;
  limitations: string[];
  attribution?: string;
}

export interface ProvenanceEnvelope<T> {
  data: T;
  provenance: DataProvenance;
}

export const LAND_UNITS = {
  decimal: { labelBn: 'শতক (Decimal)', labelEn: 'Decimal', decimalsPerUnit: 1 },
  bigha: { labelBn: 'বিঘা (৩৩ শতক)', labelEn: 'Bigha (33 dec)', decimalsPerUnit: 33 },
  acre: { labelBn: 'একর (১০০ শতক)', labelEn: 'Acre (100 dec)', decimalsPerUnit: 100 },
  hectare: { labelBn: 'হেক্টর (২৪৭.১১ শতক)', labelEn: 'Hectare (247.11 dec)', decimalsPerUnit: 247.105 },
} as const;

export type LandUnitKey = keyof typeof LAND_UNITS;

export function toHectares(area: number, unit: LandUnitKey): number {
  const decimals = area * LAND_UNITS[unit].decimalsPerUnit;
  return Number((decimals / 247.105).toFixed(4));
}

export function toDecimals(area: number, unit: LandUnitKey): number {
  return Number((area * LAND_UNITS[unit].decimalsPerUnit).toFixed(2));
}
