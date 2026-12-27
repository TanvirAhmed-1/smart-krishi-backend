import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LocationsService } from './locations.service';

@ApiTags('Locations & AEZ')
@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Get('divisions')
  @ApiOperation({ summary: 'List all 8 divisions of Bangladesh (Bangla + English)' })
  getDivisions() {
    return this.locationsService.getDivisions();
  }

  @Get('districts')
  @ApiOperation({ summary: 'List all 64 districts, optionally filtered by divisionId' })
  @ApiQuery({ name: 'divisionId', required: false })
  getDistricts(@Query('divisionId') divisionId?: string) {
    return this.locationsService.getDistricts(divisionId);
  }

  @Get('upazilas')
  @ApiOperation({ summary: 'List all 495 upazilas with GPS coordinates, optionally filtered by districtId' })
  @ApiQuery({ name: 'districtId', required: false })
  getUpazilas(@Query('districtId') districtId?: string) {
    return this.locationsService.getUpazilas(districtId);
  }

  @Get('ae-zones')
  @ApiOperation({ summary: 'List Bangladesh Agro-Ecological Zones (AEZ) metadata' })
  getAezZones() {
    return this.locationsService.getAezZones();
  }

  @Get('resolve')
  @ApiOperation({ summary: 'Resolve upazilaId or GPS coordinates to Division, District, Upazila & AEZ' })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiQuery({ name: 'lat', required: false })
  @ApiQuery({ name: 'lon', required: false })
  resolve(
    @Query('upazilaId') upazilaId?: string,
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
  ) {
    return this.locationsService.resolveLocation({
      upazilaId,
      lat: lat ? Number(lat) : undefined,
      lon: lon ? Number(lon) : undefined,
    });
  }
}
