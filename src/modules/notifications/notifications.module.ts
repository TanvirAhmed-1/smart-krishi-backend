import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { WeatherModule } from '../weather/weather.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [LocationsModule, WeatherModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
