import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { LocationsModule } from './modules/locations/locations.module';
import { WeatherModule } from './modules/weather/weather.module';
import { SoilModule } from './modules/soil/soil.module';
import { CropsModule } from './modules/crops/crops.module';
import { RecommendationsModule } from './modules/recommendations/recommendations.module';
import { MarketYieldModule } from './modules/market-yield/market-yield.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { AiModule } from './modules/ai/ai.module';
import { DataSourcesModule } from './modules/data-sources/data-sources.module';
import { DatabaseModule } from './modules/database/database.module';
import { FarmsModule } from './modules/farms/farms.module';
import { AuthModule } from './modules/auth/auth.module';
import { VarietiesModule } from './modules/varieties/varieties.module';
import { AdminModule } from './modules/admin/admin.module';
import { UsersModule } from './modules/users/users.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { IrrigationModule } from './modules/irrigation/irrigation.module';
import { SeoModule } from './modules/seo/seo.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
    DatabaseModule,
    AuthModule,
    UsersModule,
    ReviewsModule,
    UploadsModule,
    LocationsModule,
    WeatherModule,
    SoilModule,
    CropsModule,
    VarietiesModule,
    AdminModule,
    RecommendationsModule,
    MarketYieldModule,
    TasksModule,
    AiModule,
    DataSourcesModule,
    FarmsModule,
    NotificationsModule,
    IrrigationModule,
    SeoModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
