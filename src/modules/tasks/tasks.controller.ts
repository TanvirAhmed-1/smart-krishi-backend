import { Body, Controller, Get, Headers, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LAND_UNITS, LandUnitKey } from '../../common/provenance';
import { verifyOptionalBearer } from '../../common/security.utils';
import { TasksService } from './tasks.service';

@ApiTags('Farming Tasks & Timeline')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List saved farming tasks scoped to current user (or public demo farms)' })
  @ApiQuery({ name: 'farmId', required: false })
  listSaved(@Query('farmId') farmId?: string, @Headers('authorization') auth?: string) {
    return this.tasksService.listSavedTasks(farmId, verifyOptionalBearer(auth));
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Mark a farming task Completed or Rescheduled in MongoDB' })
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: string; scheduledDate?: string },
    @Headers('authorization') auth?: string,
  ) {
    return this.tasksService.updateTaskStatus(id, body.status, body.scheduledDate, verifyOptionalBearer(auth));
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
