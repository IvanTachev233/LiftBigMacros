import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { BodyData } from '../body-data/body-data.entity';
import { LogEntry } from '../food-log/log-entry.entity';
import { WeighIn } from '../weigh-ins/weigh-in.entity';
import { ExpenditureController } from './expenditure.controller';
import { ExpenditureService } from './expenditure.service';

@Module({
  // AuthModule holds the token check JwtAuthGuard runs
  imports: [
    TypeOrmModule.forFeature([BodyData, WeighIn, LogEntry]),
    AuthModule,
  ],
  controllers: [ExpenditureController],
  providers: [ExpenditureService],
})
export class ExpenditureSeriesModule {}
