import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LAND_UNITS, LandUnitKey } from '../../common/provenance';
import { RecommendationQuery, RecommendationsService } from './recommendations.service';

@ApiTags('Smart Crop Recommendations')
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly recommendationsService: RecommendationsService) {}

  @Get('crops')
  @ApiOperation({ summary: 'Generate ranked, location-aware crop recommendations with 100% factor transparency' })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiQuery({ name: 'lat', required: false })
  @ApiQuery({ name: 'lon', required: false })
  @ApiQuery({ name: 'area', required: false, example: '1' })
  @ApiQuery({ name: 'unit', required: false, enum: Object.keys(LAND_UNITS), example: 'bigha' })
  @ApiQuery({ name: 'landType', required: false, enum: ['High', 'Medium High', 'Medium Low', 'Low'] })
  @ApiQuery({ name: 'irrigationAvailable', required: false, type: Boolean })
  @ApiQuery({ name: 'season', required: false, enum: ['Robi', 'Kharif-1', 'Kharif-2'] })
  @ApiQuery({ name: 'manualPh', required: false })
  getRecommendations(
    @Query('upazilaId') upazilaId?: string,
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
    @Query('area') area?: string,
    @Query('unit') unit?: LandUnitKey,
    @Query('landType') landType?: RecommendationQuery['landType'],
    @Query('irrigationAvailable') irrigationAvailable?: string,
    @Query('season') season?: RecommendationQuery['season'],
    @Query('manualPh') manualPh?: string,
  ) {
    return this.recommendationsService.recommend({
      upazilaId,
      lat: lat ? Number(lat) : undefined,
      lon: lon ? Number(lon) : undefined,
      area: area ? Number(area) : 1,
      unit,
      landType,
      irrigationAvailable: irrigationAvailable !== undefined ? irrigationAvailable === 'true' : true,
      season,
      manualPh: manualPh ? Number(manualPh) : undefined,
    });
  }

  @Post('crops')
  @ApiOperation({ summary: 'POST version of smart crop recommendation query' })
  postRecommendations(@Body() body: RecommendationQuery) {
    return this.recommendationsService.recommend(body);
  }

  @Get('rotation-plan')
  @ApiOperation({ summary: 'Generate 3-season Crop Rotation Plan (Robi → Kharif-1 → Kharif-2)' })
  @ApiQuery({ name: 'cropSlug', required: false, example: 'boro-rice' })
  @ApiQuery({ name: 'landType', required: false, enum: ['High', 'Medium High', 'Medium Low', 'Low'] })
  getRotationPlan(@Query('cropSlug') cropSlug?: string, @Query('landType') landType?: string) {
    return this.recommendationsService.getRotationPlan({ cropSlug, landType });
  }
}
