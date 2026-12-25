import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { FoodLogController } from './food-log.controller';
import { FoodLogService } from './food-log.service';
import { LogCopiesController } from './log-copies.controller';
import { LogCopiesService } from './log-copies.service';
import { LogDay } from './log-day.entity';
import { LogEntry } from './log-entry.entity';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [TypeOrmModule.forFeature([LogEntry, LogDay]), AuthModule],
  controllers: [FoodLogController, LogCopiesController],
  providers: [FoodLogService, LogCopiesService],
})
export class FoodLogModule {}
