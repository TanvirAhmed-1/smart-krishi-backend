import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { SoilController } from './soil.controller';
import { SoilService } from './soil.service';

@Module({
  imports: [LocationsModule],
  controllers: [SoilController],
  providers: [SoilService],
  exports: [SoilService],
})
export class SoilModule {}
