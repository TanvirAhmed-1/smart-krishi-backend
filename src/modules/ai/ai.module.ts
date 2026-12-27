import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { SoilModule } from '../soil/soil.module';
import { UploadsModule } from '../uploads/uploads.module';
import { WeatherModule } from '../weather/weather.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [LocationsModule, WeatherModule, SoilModule, UploadsModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
