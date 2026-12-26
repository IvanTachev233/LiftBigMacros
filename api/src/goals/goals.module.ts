import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ExpenditureSeriesModule } from '../expenditure-series/expenditure-series.module';
import { GoalsController } from './goals.controller';
import { GoalsService } from './goals.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [ExpenditureSeriesModule, AuthModule],
  controllers: [GoalsController],
  providers: [GoalsService],
  exports: [GoalsService],
})
export class GoalsModule {}
