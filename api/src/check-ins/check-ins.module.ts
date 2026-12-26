import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ExpenditureSeriesModule } from '../expenditure-series/expenditure-series.module';
import { GoalsModule } from '../goals/goals.module';
import { CheckInsController } from './check-ins.controller';
import { CheckInsService } from './check-ins.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [ExpenditureSeriesModule, GoalsModule, AuthModule],
  controllers: [CheckInsController],
  providers: [CheckInsService],
})
export class CheckInsModule {}
