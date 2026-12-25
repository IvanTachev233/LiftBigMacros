import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FoodImportController } from './food-import.controller';
import { FoodImportService } from './food-import.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [AuthModule],
  controllers: [FoodImportController],
  providers: [FoodImportService],
})
export class HistoryImportModule {}
