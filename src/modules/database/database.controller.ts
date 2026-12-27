import { Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'Trigger idempotent seeding of verified BD locations, crops, and FAOSTAT yields' })
  seed() {
    return this.db.seedReferenceData();
  }
}
