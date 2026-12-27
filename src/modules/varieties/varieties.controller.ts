import { Controller, Get, Headers, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { isAdminBearer } from '../../common/security.utils';
import { VarietiesService } from './varieties.service';

@ApiTags('Crop Varieties & Comparison')
@Controller('varieties')
export class VarietiesController {
  constructor(private readonly service: VarietiesService) {}

  @Get()
  @ApiOperation({ summary: 'List & compare crop varieties from MongoDB sorted by yield, resistance, or duration' })
  @ApiQuery({ name: 'cropSlug', required: false })
  @ApiQuery({ name: 'categorySlug', required: false })
  @ApiQuery({ name: 'sort', required: false, enum: ['yield', 'resistance', 'duration'] })
  @ApiQuery({ name: 'minResistance', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'includeDrafts', required: false })
  findAll(
    @Query('cropSlug') cropSlug?: string,
    @Query('categorySlug') categorySlug?: string,
    @Query('sort') sort?: 'yield' | 'resistance' | 'duration',
    @Query('minResistance') minResistance?: string,
    @Query('search') search?: string,
    @Query('includeDrafts') includeDrafts?: string,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.service.findAll({
      cropSlug,
      categorySlug,
      sort,
      minResistance: minResistance ? Number(minResistance) : undefined,
      search,
      includeDrafts: includeDrafts === 'true' && isAdminBearer(authHeader),
    });
  }

  @Get('insights')
  @ApiOperation({ summary: 'Get highest-yield, highest disease-resistance, and fastest varieties for a crop' })
  @ApiQuery({ name: 'cropSlug', required: false, example: 'potato' })
  getInsights(@Query('cropSlug') cropSlug?: string) {
    return this.service.getInsights(cropSlug);
  }
}
