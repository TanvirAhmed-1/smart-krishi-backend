import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSourcesService } from './data-sources.service';

@ApiTags('Data Source Registry & Transparency')
@Controller('data-sources')
export class DataSourcesController {
  constructor(private readonly service: DataSourcesService) {}

  @Get()
  @ApiOperation({ summary: 'Inspect 100% live verification status, coverage, licenses & limitations of all data sources' })
  getRegistry() {
    return this.service.getRegistry();
  }
}
