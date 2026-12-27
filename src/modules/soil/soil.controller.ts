import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LAND_UNITS, LandUnitKey } from '../../common/provenance';
import { SoilService } from './soil.service';

@ApiTags('Soil & Fertilizer')
@Controller('soil')
export class SoilController {
  constructor(private readonly soilService: SoilService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Analyze soil via ISRIC SoilGrids v2.0 with automatic BARC/SRDI AEZ fallback' })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiQuery({ name: 'lat', required: false })
  @ApiQuery({ name: 'lon', required: false })
  @ApiQuery({ name: 'manualPh', required: false })
  getSoilProfile(
    @Query('upazilaId') upazilaId?: string,
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
    @Query('manualPh') manualPh?: string,
  ) {
    return this.soilService.getSoilProfile({
      upazilaId,
      lat: lat ? Number(lat) : undefined,
      lon: lon ? Number(lon) : undefined,
      manualPh: manualPh ? Number(manualPh) : undefined,
    });
  }

  @Get('fertilizer-calculator')
  @ApiOperation({ summary: 'Calculate BARC-aligned fertilizer doses for Decimal, Bigha, Acre, or Hectare' })
  @ApiQuery({ name: 'cropSlug', required: true, example: 'boro-rice' })
  @ApiQuery({ name: 'area', required: true, example: '1' })
  @ApiQuery({ name: 'unit', required: false, enum: Object.keys(LAND_UNITS), example: 'bigha' })
  calculateFertilizer(
    @Query('cropSlug') cropSlug: string,
    @Query('area') area: string,
    @Query('unit') unit: LandUnitKey = 'bigha',
  ) {
    const safeUnit: LandUnitKey = unit in LAND_UNITS ? unit : 'bigha';
    const numericArea = Math.max(0.01, Number(area) || 1);
    return this.soilService.calculateFertilizer({
      cropSlug,
      area: numericArea,
      unit: safeUnit,
    });
  }
}
