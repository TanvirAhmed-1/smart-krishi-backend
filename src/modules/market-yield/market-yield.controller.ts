import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { verifyOptionalBearer } from '../../common/security.utils';
import { AdminGuard } from '../admin/admin.guard';
import {
  CostTemplateUpsertInput,
  FarmerPriceReportInput,
  MarketYieldService,
  PriceHistoryUpsertInput,
  ProfitCalculationInput,
} from './market-yield.service';

@ApiTags('Market, Yield & Profit')
@Controller('market-yield')
export class MarketYieldController {
  constructor(private readonly service: MarketYieldService) {}

  @Get('yields')
  @ApiOperation({ summary: 'Get real FAOSTAT Bangladesh (Area Code 16) crop yields (2018-2024)' })
  @ApiQuery({ name: 'item', required: false })
  getYields(@Query('item') item?: string) {
    return this.service.getHistoricalYields(item);
  }

  @Get('market-prices')
  @ApiOperation({ summary: 'Get agricultural price baselines with explicit DAM data coverage notice' })
  getMarketPrices() {
    return this.service.getMarketBaselines();
  }

  @Get('crops/:slug/insights')
  @ApiOperation({
    summary: 'Get 3-year price history, probability forecast band, cost template & quick profit verdict for a crop',
  })
  getCropPriceInsights(@Param('slug') slug: string) {
    return this.service.getCropPriceInsights(slug);
  }

  @Post('crops/:slug/report-price')
  @ApiOperation({ summary: 'Submit a farmer selling price report (pending Admin approval)' })
  submitFarmerReport(
    @Param('slug') slug: string,
    @Body() body: FarmerPriceReportInput,
    @Headers('authorization') auth?: string,
  ) {
    return this.service.submitFarmerReport(slug, body, verifyOptionalBearer(auth)?.sub);
  }

  @Post('profit-calculator')
  @ApiOperation({ summary: 'Calculate break-even price, profit per Decimal/Bigha/Acre/Hectare & 3 scenarios' })
  calculateProfit(@Body() body: ProfitCalculationInput) {
    return this.service.calculateProfit(body);
  }

  // --- Admin-Protected Market & Cost Management ---
  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Get('admin/prices')
  @ApiOperation({ summary: 'Admin: List verified/baseline crop price history records' })
  @ApiQuery({ name: 'cropSlug', required: false })
  adminListPrices(@Query('cropSlug') cropSlug?: string) {
    return this.service.adminListPrices(cropSlug);
  }

  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Post('admin/prices')
  @ApiOperation({ summary: 'Admin: Create or update a yearly seasonal crop price record' })
  adminUpsertPrice(@Body() body: PriceHistoryUpsertInput, @Req() req: any) {
    return this.service.adminUpsertPrice(body, req?.user?.email || 'Admin');
  }

  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Delete('admin/prices/:id')
  @ApiOperation({ summary: 'Admin: Delete a crop price history record' })
  adminDeletePrice(@Param('id') id: string) {
    return this.service.adminDeletePrice(id);
  }

  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Post('admin/prices/bulk-import')
  @ApiOperation({ summary: 'Admin: Bulk import official DAM/BBS/DAE price history records (JSON array)' })
  adminBulkImportPrices(@Body() body: { records: PriceHistoryUpsertInput[] }, @Req() req: any) {
    return this.service.adminBulkImportPrices(body?.records || [], req?.user?.email || 'Admin');
  }

  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Post('admin/cost-templates')
  @ApiOperation({ summary: 'Admin: Save default hectare cost breakdown template for a crop' })
  adminUpsertCostTemplate(@Body() body: CostTemplateUpsertInput, @Req() req: any) {
    return this.service.adminUpsertCostTemplate(body, req?.user?.email || 'Admin');
  }

  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Get('admin/reports')
  @ApiOperation({ summary: 'Admin: List farmer-submitted market price reports' })
  @ApiQuery({ name: 'status', required: false })
  adminListReports(@Query('status') status?: string) {
    return this.service.adminListReports(status);
  }

  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @Patch('admin/reports/:id')
  @ApiOperation({ summary: 'Admin: Approve or reject a farmer-submitted price report' })
  adminModerateReport(
    @Param('id') id: string,
    @Body() body: { status: 'APPROVED' | 'REJECTED'; adminNoteBn?: string },
    @Req() req: any,
  ) {
    return this.service.adminModerateReport(id, body.status, body.adminNoteBn, req?.user?.email || 'Admin');
  }
}
