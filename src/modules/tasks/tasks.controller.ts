import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LAND_UNITS, LandUnitKey } from '../../common/provenance';
import { TasksService } from './tasks.service';

@ApiTags('Farming Tasks & Timeline')
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List saved farming tasks from MongoDB' })
  @ApiQuery({ name: 'farmId', required: false })
  listSaved(@Query('farmId') farmId?: string) {
    return this.tasksService.listSavedTasks(farmId);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Mark a farming task Completed or Rescheduled in MongoDB' })
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: string; scheduledDate?: string },
  ) {
    return this.tasksService.updateTaskStatus(id, body.status, body.scheduledDate);
  }

  @Get('generate')
  @ApiOperation({ summary: 'Generate personalized lifecycle farming schedule for a crop and land area' })
  @ApiQuery({ name: 'cropSlug', required: true, example: 'boro-rice' })
  @ApiQuery({ name: 'plantingDate', required: false, example: '2026-12-21' })
  @ApiQuery({ name: 'area', required: false, example: '1' })
  @ApiQuery({ name: 'unit', required: false, enum: Object.keys(LAND_UNITS), example: 'bigha' })
  generate(
    @Query('cropSlug') cropSlug: string,
    @Query('plantingDate') plantingDate?: string,
    @Query('area') area?: string,
    @Query('unit') unit?: LandUnitKey,
  ) {
    return this.tasksService.generateSchedule({
      cropSlug,
      plantingDate,
      area: area ? Number(area) : 1,
      unit,
    });
  }
}
