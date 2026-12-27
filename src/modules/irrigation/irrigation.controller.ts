import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IrrigationService } from './irrigation.service';

@ApiTags('Irrigation & Water Management')
@Controller('irrigation')
export class IrrigationController {
  constructor(private readonly irrigationService: IrrigationService) {}

  @Get('recommendation')
  @ApiOperation({ summary: 'Get weather & soil-moisture aware crop irrigation recommendation' })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiQuery({ name: 'cropSlug', required: false })
  @ApiQuery({ name: 'area', required: false })
  @ApiQuery({ name: 'unit', required: false })
  getRecommendation(
    @Query('upazilaId') upazilaId?: string,
    @Query('cropSlug') cropSlug?: string,
    @Query('area') area?: string,
    @Query('unit') unit?: string,
  ) {
    return this.irrigationService.getRecommendation({
      upazilaId,
      cropSlug,
      area: area ? Number(area) : 1,
      unit: unit || 'bigha',
    });
  }
}
