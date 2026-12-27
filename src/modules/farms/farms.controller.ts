import { Body, Controller, Delete, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { verifyOptionalBearer } from '../../common/security.utils';
import { AddFarmCropDto, AddFarmExpenseDto, AddFarmHarvestDto, CreateFarmDto, FarmsService, StartCultivationDto } from './farms.service';

@ApiTags('Farms, Crops & Expenses (MongoDB)')
@ApiBearerAuth()
@Controller('farms')
export class FarmsController {
  constructor(private readonly farmsService: FarmsService) {}

  @Post()
  @ApiOperation({ summary: 'Create and save a farm in MongoDB' })
  createFarm(@Body() dto: CreateFarmDto, @Headers('authorization') auth?: string) {
    return this.farmsService.createFarm(dto, verifyOptionalBearer(auth));
  }

  @Get()
  @ApiOperation({ summary: 'List saved farms scoped to current user (or public demo farms)' })
  listFarms(@Headers('authorization') auth?: string) {
    return this.farmsService.listFarms(verifyOptionalBearer(auth));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a saved farm and its crops/expenses/tasks' })
  deleteFarm(@Param('id') id: string, @Headers('authorization') auth?: string) {
    return this.farmsService.deleteFarm(id, verifyOptionalBearer(auth));
  }

  @Post(':id/crops')
  @ApiOperation({ summary: 'Add an active crop to a farm & auto-create lifecycle tasks in MongoDB' })
  addCrop(
    @Param('id') id: string,
    @Body() dto: AddFarmCropDto,
    @Headers('authorization') auth?: string,
  ) {
    return this.farmsService.addCropToFarm(id, dto, verifyOptionalBearer(auth));
  }

  @Get('crops/all')
  @ApiOperation({ summary: 'List active crops (optionally filtered by farmId)' })
  @ApiQuery({ name: 'farmId', required: false })
  listCrops(@Query('farmId') farmId?: string, @Headers('authorization') auth?: string) {
    return this.farmsService.listFarmCrops(farmId, verifyOptionalBearer(auth));
  }

  @Post(':id/expenses')
  @ApiOperation({ summary: 'Record a farming expense (Seed, Fertilizer, Irrigation, Labor, etc.) in MongoDB' })
  addExpense(
    @Param('id') id: string,
    @Body() dto: AddFarmExpenseDto,
    @Headers('authorization') auth?: string,
  ) {
    return this.farmsService.addExpense(id, dto, verifyOptionalBearer(auth));
  }

  @Get('expenses/all')
  @ApiOperation({ summary: 'List all farm expenses (optionally filtered by farmId)' })
  @ApiQuery({ name: 'farmId', required: false })
  listExpenses(@Query('farmId') farmId?: string, @Headers('authorization') auth?: string) {
    return this.farmsService.listExpenses(farmId, verifyOptionalBearer(auth));
  }

  @Delete('expenses/:expenseId')
  @ApiOperation({ summary: 'Delete a farm expense record' })
  deleteExpense(@Param('expenseId') expenseId: string, @Headers('authorization') auth?: string) {
    return this.farmsService.deleteExpense(expenseId, verifyOptionalBearer(auth));
  }

  @Post(':id/harvests')
  @ApiOperation({ summary: 'Record actual harvest & compare Actual vs Estimated revenue/profit' })
  addHarvest(
    @Param('id') id: string,
    @Body() dto: AddFarmHarvestDto,
    @Headers('authorization') auth?: string,
  ) {
    return this.farmsService.addHarvest(id, dto, verifyOptionalBearer(auth));
  }

  @Get('harvests/all')
  @ApiOperation({ summary: 'List recorded farm harvests (Actual vs Estimated comparison)' })
  @ApiQuery({ name: 'farmId', required: false })
  listHarvests(@Query('farmId') farmId?: string, @Headers('authorization') auth?: string) {
    return this.farmsService.listHarvests(farmId, verifyOptionalBearer(auth));
  }

  @Post('start-cultivation')
  @ApiOperation({ summary: 'One-step Start Growing crop wizard: creates/uses farm, saves active crop, 8-step fertilizer/IPM schedule, and time-to-time notifications' })
  startCultivation(@Body() dto: StartCultivationDto, @Headers('authorization') auth?: string) {
    return this.farmsService.startCultivation(dto, verifyOptionalBearer(auth));
  }

  @Delete('harvests/:harvestId')
  @ApiOperation({ summary: 'Delete a farm harvest record' })
  deleteHarvest(@Param('harvestId') harvestId: string, @Headers('authorization') auth?: string) {
    return this.farmsService.deleteHarvest(harvestId, verifyOptionalBearer(auth));
  }
}
