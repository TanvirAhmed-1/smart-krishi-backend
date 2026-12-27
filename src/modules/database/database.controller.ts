import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '../admin/admin.guard';
import { DatabaseService } from './database.service';

@ApiTags('MongoDB Database Status')
@Controller('db')
export class DatabaseController {
  constructor(private readonly db: DatabaseService) {}

  @Get('status')
  @ApiOperation({ summary: 'Check live MongoDB Atlas/local connection status and collection document counts' })
  getStatus() {
    return this.db.getStatus();
  }

  @Post('seed')
  @ApiBearerAuth()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Trigger idempotent seeding of verified BD locations, crops, and FAOSTAT yields' })
  seed() {
    return this.db.seedReferenceData();
  }
}
