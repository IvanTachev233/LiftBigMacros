import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { BodyDataModule } from './body-data/body-data.module';
import { CheckInsModule } from './check-ins/check-ins.module';
import { ClientModule } from './client/client.module';
import { databaseConfig } from './config/database.config';
import { DashboardModule } from './dashboard/dashboard.module';
import { ExpenditureSeriesModule } from './expenditure-series/expenditure-series.module';
import { FoodLogModule } from './food-log/food-log.module';
import { FoodsModule } from './foods/foods.module';
import { GoalsModule } from './goals/goals.module';
import { HealthModule } from './health/health.module';
import { HistoryImportModule } from './history-import/history-import.module';
import { NutrientTargetsModule } from './nutrient-targets/nutrient-targets.module';
import { NutritionModule } from './nutrition/nutrition.module';
import { ProductsModule } from './products/products.module';
import { RecipesModule } from './recipes/recipes.module';
import { UsersModule } from './users/users.module';
import { WeighInsModule } from './weigh-ins/weigh-ins.module';

@Module({
  imports: [
    // database.config.ts has already loaded .env into the environment
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
    TypeOrmModule.forRoot(databaseConfig),
    ClientModule,
    HealthModule,
    AuthModule,
    UsersModule,
    BodyDataModule,
    WeighInsModule,
    FoodsModule,
    ProductsModule,
    RecipesModule,
    FoodLogModule,
    ExpenditureSeriesModule,
    GoalsModule,
    CheckInsModule,
    NutritionModule,
    NutrientTargetsModule,
    DashboardModule,
    HistoryImportModule,
  ],
})
export class AppModule {}
