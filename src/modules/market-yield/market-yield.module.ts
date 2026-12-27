import { Module } from '@nestjs/common';
import { MarketYieldController } from './market-yield.controller';
import { MarketYieldService } from './market-yield.service';

@Module({
  controllers: [MarketYieldController],
  providers: [MarketYieldService],
  exports: [MarketYieldService],
})
export class MarketYieldModule {}
