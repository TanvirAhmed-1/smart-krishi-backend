import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { TasksModule } from '../tasks/tasks.module';
import { FarmsController } from './farms.controller';
import { FarmsService } from './farms.service';

@Module({
  imports: [LocationsModule, TasksModule],
  controllers: [FarmsController],
  providers: [FarmsService],
})
export class FarmsModule {}
