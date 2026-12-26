import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ImportedDay } from '../food-log/imported-day.entity';
import { LogDay } from '../food-log/log-day.entity';
import { LogEntry } from '../food-log/log-entry.entity';
import { NutritionController } from './nutrition.controller';
import { NutritionService } from './nutrition.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [
    TypeOrmModule.forFeature([LogEntry, ImportedDay, LogDay]),
    AuthModule,
  ],
  controllers: [NutritionController],
  providers: [NutritionService],
})
export class NutritionModule {}
