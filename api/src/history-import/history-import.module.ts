import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FoodImportController } from './food-import.controller';
import { FoodImportService } from './food-import.service';
import { HistoryImportController } from './history-import.controller';
import { HistoryImportService } from './history-import.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [AuthModule],
  controllers: [FoodImportController, HistoryImportController],
  providers: [FoodImportService, HistoryImportService],
})
export class HistoryImportModule {}
