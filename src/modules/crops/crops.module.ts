import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { WeatherModule } from '../weather/weather.module';
import { CropsController } from './crops.controller';
import { CropsService } from './crops.service';

@Module({
  imports: [LocationsModule, WeatherModule],
  controllers: [CropsController],
  providers: [CropsService],
  exports: [CropsService],
})
export class CropsModule {}
