import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LocationsService } from '../locations/locations.service';
import { WeatherService } from './weather.service';

@ApiTags('Weather Intelligence')
@Controller('weather')
export class WeatherController {
  constructor(
    private readonly weatherService: WeatherService,
    private readonly locationsService: LocationsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get live Open-Meteo current conditions, 10-day forecast, 10-day ERA5 historical archive & agri advisories',
  })
  @ApiQuery({ name: 'upazilaId', required: false })
  @ApiQuery({ name: 'lat', required: false })
  @ApiQuery({ name: 'lon', required: false })
  async getWeather(
    @Query('upazilaId') upazilaId?: string,
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
  ) {
    const resolved = this.locationsService.resolveLocation({
      upazilaId,
      lat: lat ? Number(lat) : undefined,
      lon: lon ? Number(lon) : undefined,
    });
    const weather = await this.weatherService.getWeather(
      resolved.coordinates.lat,
      resolved.coordinates.lon,
    );
    return {
      ...weather,
      resolvedLocation: resolved,
    };
  }
}
