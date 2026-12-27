import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { WeatherModule } from '../weather/weather.module';
import { IrrigationController } from './irrigation.controller';
import { IrrigationService } from './irrigation.service';

@Module({
  imports: [LocationsModule, WeatherModule],
  controllers: [IrrigationController],
  providers: [IrrigationService],
  exports: [IrrigationService],
})
export class IrrigationModule {}
