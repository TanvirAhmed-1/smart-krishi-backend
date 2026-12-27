import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { isAdminBearer } from '../../common/security.utils';
import { CropsService } from './crops.service';

@ApiTags('Crops & Categories (MongoDB)')
@Controller('crops')
export class CropsController {
  constructor(private readonly cropsService: CropsService) {}

  @Get('categories')
  @ApiOperation({ summary: 'List crop categories from MongoDB with crop counts' })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  getCategories(
    @Query('includeInactive') includeInactive?: string,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.cropsService.getCategories({
      includeInactive: includeInactive === 'true' && isAdminBearer(authHeader),
    });
  }

  @Get()
  @ApiOperation({ summary: 'List all crops from MongoDB filtered by category, season, or search query' })
  @ApiQuery({ name: 'season', required: false, enum: ['Robi', 'Kharif-1', 'Kharif-2'] })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  findAll(
    @Query('season') season?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
    @Headers('authorization') authHeader?: string,
  ) {
    return this.cropsService.findAll({
      season,
      category,
      search,
      includeInactive: includeInactive === 'true' && isAdminBearer(authHeader),
    });
  }

  @Get(':slug/planting-check')
  @ApiOperation({ summary: 'Check if crop can be planted now & inspect 5-day live weather planting safety + best start date' })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiQuery({ name: 'lat', required: false })
  @ApiQuery({ name: 'lon', required: false })
  checkPlantingWindow(
    @Param('slug') slug: string,
    @Query('upazilaId') upazilaId?: string,
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
  ) {
    return this.cropsService.checkPlantingWindow(slug, {
      upazilaId,
      lat: lat ? Number(lat) : undefined,
      lon: lon ? Number(lon) : undefined,
    });
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get complete A-Z crop cultivation guide + FAOSTAT historical yields from MongoDB' })
  findOne(@Param('slug') slug: string) {
    return this.cropsService.findBySlug(slug);
  }
}
