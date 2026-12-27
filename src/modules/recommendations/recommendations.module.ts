import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { SoilModule } from '../soil/soil.module';
import { WeatherModule } from '../weather/weather.module';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [LocationsModule, WeatherModule, SoilModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService],
  exports: [RecommendationsService],
})
export class RecommendationsModule {}
